import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleCors, jsonResponse } from '../_shared/cors.ts';
import { callGemini, extractProposedTasksFromText } from '../_shared/gemini.ts';

const EXTRACT_SYSTEM_PROMPT = [
  'Bạn là công cụ bóc tách đầu việc hành động từ ghi chú/nhật ký cá nhân.',
  'Chỉ trích xuất những hành động cụ thể người viết cần làm; bỏ qua tâm sự thuần túy.',
  'Nếu không có đầu việc nào, trả về mảng rỗng [].',
  'Luôn bọc kết quả trong khối ```json-tasks ... ``` với định dạng:',
  '[{"title":"...","category":"work|health|study|finance|personal","priority":2,"estimated_minutes":30,"notes":"..."}]',
].join('\n');

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Thiếu token xác thực.' }, 401);

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return jsonResponse({ error: 'Token xác thực không hợp lệ.' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return jsonResponse(
        { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng xuất rồi đăng nhập lại.' },
        401,
      );
    }

    const body = (await req.json()) as { raw_text?: string; model_id?: string };
    const rawText = (body.raw_text ?? '').trim();
    if (!rawText || rawText.length > 8000) {
      return jsonResponse({ error: 'Nội dung ghi chú không hợp lệ.' }, 400);
    }

    const result = await callGemini({
      prompt: `Hãy bóc tách các đầu việc cần làm từ đoạn ghi chú sau:\n\n${rawText}`,
      systemInstruction: EXTRACT_SYSTEM_PROMPT,
      modelId: body.model_id,
      useWebSearch: false,
    });

    const { proposedTasks } = extractProposedTasksFromText(result.text);
    return jsonResponse({ proposed_tasks: proposedTasks });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi bóc tách công việc.';
    return jsonResponse({ error: message }, 500);
  }
});
