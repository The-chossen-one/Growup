// Shared server-side Gemini Pro client for Supabase Edge Functions (Deno)
// Reads GEMINI_API_KEY exclusively from Supabase Secrets (never exposed to client).

export interface CitationItem {
  title: string;
  url: string;
}

export interface StructuredTask {
  title: string;
  category: 'work' | 'health' | 'study' | 'finance' | 'personal';
  priority: 1 | 2 | 3 | 4;
  estimated_minutes: number;
  notes?: string;
}

export interface GeminiCallOptions {
  prompt: string;
  systemInstruction: string;
  modelId?: string;
  useWebSearch?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface GeminiCallResult {
  text: string;
  citations: CitationItem[];
  modelUsed: string;
}

const VALID_CATEGORIES = new Set(['work', 'health', 'study', 'finance', 'personal']);
const SAFE_MODEL_PATTERN = /^[a-zA-Z0-9._-]{3,64}$/;
const DEFAULT_STABLE_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.0-flash',
];

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  'gemini-3.1-pro': 'gemini-3.1-pro-preview',
};

export function sanitizeModelId(input?: string): string {
  const envDefault = (Deno.env.get('GEMINI_DEFAULT_MODEL') ?? DEFAULT_STABLE_MODEL).trim();
  const rawCandidate = (input ?? '').trim();
  const candidate = LEGACY_MODEL_ALIASES[rawCandidate] ?? rawCandidate;
  if (candidate && SAFE_MODEL_PATTERN.test(candidate)) {
    return candidate;
  }
  const normalizedEnv = LEGACY_MODEL_ALIASES[envDefault] ?? envDefault;
  return SAFE_MODEL_PATTERN.test(normalizedEnv) ? normalizedEnv : DEFAULT_STABLE_MODEL;
}

async function requestGeminiModel(
  apiKey: string,
  modelId: string,
  payload: Record<string, unknown>,
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trong Supabase Secrets.');
  }

  const primaryModel = sanitizeModelId(options.modelId);
  const candidates = Array.from(new Set([primaryModel, DEFAULT_STABLE_MODEL, ...FALLBACK_MODELS]));

  const userParts: Record<string, unknown>[] = [{ text: options.prompt }];
  if (
    options.imageBase64 &&
    options.imageMimeType &&
    /^image\/(jpeg|png|webp)$/.test(options.imageMimeType) &&
    options.imageBase64.length <= 4_500_000
  ) {
    userParts.push({
      inlineData: {
        mimeType: options.imageMimeType,
        data: options.imageBase64,
      },
    });
  }

  const basePayload: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: options.systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: userParts,
      },
    ],
    generationConfig: {
      temperature: 0.4,
    },
  };

  let response: Response | null = null;
  let modelUsed = primaryModel;
  let lastStatus = 500;
  let lastDetail = '';

  for (const candidate of candidates) {
    const payload: Record<string, unknown> = options.useWebSearch
      ? { ...basePayload, tools: [{ google_search: {} }] }
      : { ...basePayload };

    let res = await requestGeminiModel(apiKey, candidate, payload);
    if (!res.ok && (res.status === 400 || res.status === 429) && options.useWebSearch) {
      res = await requestGeminiModel(apiKey, candidate, basePayload);
    }

    if (res.ok) {
      response = res;
      modelUsed = candidate;
      break;
    }

    lastStatus = res.status;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      lastDetail = (errBody.error?.message ?? '').slice(0, 180);
    } catch {
      lastDetail = '';
    }

    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `GEMINI_API_KEY bị từ chối (HTTP ${res.status}). Kiểm tra lại khóa API trên Google AI Studio.`,
      );
    }
    if (res.status !== 404 && res.status !== 429 && res.status !== 503) {
      break;
    }
  }

  if (!response) {
    if (lastStatus === 429) {
      throw new Error(
        'Khóa GEMINI_API_KEY đã vượt hạn mức miễn phí (HTTP 429). Hãy chuyển sang model Gemini Flash, tắt "Tra cứu Web trực tiếp", đợi 1 phút hoặc kiểm tra quota tại https://aistudio.google.com/usage.',
      );
    }
    const suffix = lastDetail ? ` (${lastDetail})` : '';
    throw new Error(`Gemini API phản hồi lỗi HTTP ${lastStatus}${suffix}.`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { title?: string; uri?: string } }>;
      };
    }>;
  };

  const firstCandidate = data.candidates?.[0];
  const text = (firstCandidate?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();

  const rawChunks = firstCandidate?.groundingMetadata?.groundingChunks ?? [];
  const seenUrls = new Set<string>();
  const citations: CitationItem[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || !uri.startsWith('http') || seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    citations.push({
      title: chunk.web?.title?.trim() || uri,
      url: uri,
    });
  }

  return { text, citations, modelUsed };
}

export function extractProposedTasksFromText(rawText: string): {
  cleanedMarkdown: string;
  proposedTasks: StructuredTask[];
} {
  const blockRegex = /```json-tasks\s*([\s\S]*?)```/i;
  const match = blockRegex.exec(rawText);
  if (!match) {
    return { cleanedMarkdown: rawText.trim(), proposedTasks: [] };
  }

  let parsed: unknown = [];
  try {
    parsed = JSON.parse(match[1].trim());
  } catch {
    return { cleanedMarkdown: rawText.trim(), proposedTasks: [] };
  }

  const list = Array.isArray(parsed) ? parsed : [];
  const proposedTasks: StructuredTask[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!title) continue;
    const cat =
      typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category)
        ? (obj.category as StructuredTask['category'])
        : 'personal';
    const rawPrio = Number(obj.priority);
    const priority = (rawPrio >= 1 && rawPrio <= 4 ? Math.round(rawPrio) : 2) as 1 | 2 | 3 | 4;
    const rawMin = Number(obj.estimated_minutes);
    const estimated_minutes = Number.isFinite(rawMin)
      ? Math.max(5, Math.min(360, Math.round(rawMin)))
      : 30;
    const notes = typeof obj.notes === 'string' ? obj.notes.trim() : undefined;

    proposedTasks.push({ title, category: cat, priority, estimated_minutes, notes });
  }

  const cleanedMarkdown = rawText.replace(blockRegex, '').trim();
  return { cleanedMarkdown, proposedTasks };
}
