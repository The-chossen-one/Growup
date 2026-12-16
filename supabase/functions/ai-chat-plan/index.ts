import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleCors, jsonResponse } from '../_shared/cors.ts';
import { callGemini, extractProposedTasksFromText } from '../_shared/gemini.ts';

const SYSTEM_PROMPT = [
  'Bạn là NovaLife — trợ lý kỷ luật cá nhân và điều hành cuộc sống thực dụng dành riêng cho người dùng.',
  'Trả lời bằng tiếng Việt rõ ràng, ngắn gọn, có cấu trúc bảng/danh sách dễ thực thi, không sáo rỗng.',
  'Khi người dùng yêu cầu lên lịch tập luyện (ví dụ Calisthenics Upper/Lower PPL), lịch học tập, hoặc kế hoạch hành động:',
  '1) Trình bày biểu lịch chi tiết (bài tập/hạng mục, hiệp/rep hoặc mục tiêu cụ thể, thời gian nghỉ, lưu ý kỹ thuật).',
  '2) Cuối câu trả lời, đính kèm đúng 1 khối ```json-tasks ... ``` chứa mảng JSON các đầu việc có thể đưa thẳng vào Lịch với cấu trúc:',
  '[{"title":"...","category":"health|work|study|finance|personal","priority":1,"estimated_minutes":45,"notes":"..."}]',
].join('\n');

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Thiếu token xác thực.' }, 401);
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Token xác thực không hợp lệ.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return jsonResponse(
        { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng xuất rồi đăng nhập lại.' },
        401,
      );
    }

    const body = (await req.json()) as {
      prompt?: string;
      model_id?: string;
      use_web_search?: boolean;
      conversation_id?: string;
      image_base64?: string;
      image_mime_type?: string;
    };

    const prompt = (body.prompt ?? '').trim();
    if (!prompt || prompt.length > 4000) {
      return jsonResponse({ error: 'Nội dung câu lệnh không hợp lệ.' }, 400);
    }

    const imageBase64 = typeof body.image_base64 === 'string' ? body.image_base64.trim() : undefined;
    const imageMimeType = typeof body.image_mime_type === 'string' ? body.image_mime_type.trim().toLowerCase() : undefined;
    if (imageBase64 && imageBase64.length > 4_500_000) {
      return jsonResponse({ error: 'Ảnh đính kèm vượt quá dung lượng cho phép.' }, 400);
    }

    const result = await callGemini({
      prompt,
      systemInstruction: SYSTEM_PROMPT,
      modelId: body.model_id,
      useWebSearch: Boolean(body.use_web_search),
      imageBase64,
      imageMimeType,
    });

    const { cleanedMarkdown, proposedTasks } = extractProposedTasksFromText(result.text);

    if (body.conversation_id) {
      await supabase.from('ai_messages').insert([
        {
          user_id: userData.user.id,
          conversation_id: body.conversation_id,
          role: 'user',
          content: prompt,
          used_web_search: Boolean(body.use_web_search),
        },
        {
          user_id: userData.user.id,
          conversation_id: body.conversation_id,
          role: 'assistant',
          content: cleanedMarkdown,
          used_web_search: Boolean(body.use_web_search),
          citations: result.citations,
          proposed_tasks: proposedTasks,
        },
      ]);
    }

    return jsonResponse({
      reply_markdown: cleanedMarkdown,
      citations: result.citations,
      proposed_tasks: proposedTasks,
      model_used: result.modelUsed,
      used_web_search: Boolean(body.use_web_search),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi xử lý trợ lý AI.';
    return jsonResponse({ error: message }, 500);
  }
});
