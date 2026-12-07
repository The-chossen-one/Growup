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
}

export interface GeminiCallResult {
  text: string;
  citations: CitationItem[];
  modelUsed: string;
}

const VALID_CATEGORIES = new Set(['work', 'health', 'study', 'finance', 'personal']);
const SAFE_MODEL_PATTERN = /^[a-zA-Z0-9._-]{3,64}$/;

export function sanitizeModelId(input?: string): string {
  const envDefault = Deno.env.get('GEMINI_DEFAULT_MODEL') ?? 'gemini-3.1-pro';
  const candidate = (input ?? '').trim();
  if (candidate && SAFE_MODEL_PATTERN.test(candidate)) {
    return candidate;
  }
  return SAFE_MODEL_PATTERN.test(envDefault) ? envDefault : 'gemini-3.1-pro';
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trong Supabase Secrets.');
  }

  const modelUsed = sanitizeModelId(options.modelId);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelUsed)}:generateContent`;

  const payload: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: options.systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: options.prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.4,
    },
  };

  if (options.useWebSearch) {
    payload.tools = [{ google_search: {} }];
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Gemini API phản hồi lỗi HTTP ${response.status}.`);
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
