import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleCors, jsonResponse } from '../_shared/cors.ts';
import { callGemini } from '../_shared/gemini.ts';

const FALLBACK_QUOTES = [
  {
    quote_text: 'Bạn không vươn tới tầm mức mục tiêu của mình; bạn rơi xuống tầm mức hệ thống của mình.',
    author: 'James Clear',
    book_or_source: 'Atomic Habits (Thói quen nguyên tử)',
    source_url: null,
    practical_takeaway: 'Thiết kế lịch trình cố định và bắt đầu 5 phút đầu tiên thay vì chờ cảm hứng.',
  },
  {
    quote_text: 'Kỷ luật chính là tự do.',
    author: 'Jocko Willink',
    book_or_source: 'Discipline Equals Freedom: Field Manual',
    source_url: null,
    practical_takeaway: 'Hoàn thành việc khó nhất trong ngày trước khi chạm vào giải trí.',
  },
  {
    quote_text: 'Trở ngại trên con đường trở thành chính con đường.',
    author: 'Marcus Aurelius',
    book_or_source: 'Meditations (Suy tưởng)',
    source_url: null,
    practical_takeaway: 'Khi gặp việc ngại làm, tách nhỏ thành một phiên Focus 25 phút và bắt đầu ngay.',
  },
];

const QUOTE_PROMPT = [
  'Chọn 1 câu trích dẫn ngắn gọn, thực dụng, chống trì hoãn từ một cuốn sách có thật (về kỷ luật, khắc kỷ, năng suất, tâm lý hành vi hoặc tài chính cá nhân).',
  'Không chọn câu sáo rỗng hay bịa tác giả. Trả về đúng 1 khối JSON duy nhất (không kèm văn bản thừa):',
  '{"quote_text":"...","author":"...","book_or_source":"...","practical_takeaway":"1 câu hành động thực tế hôm nay"}',
].join('\n');

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Thiếu token xác thực.' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) return jsonResponse({ error: 'Phiên không hợp lệ.' }, 401);

    const body = (await req.json()) as { local_date?: string };
    const localDate = (body.local_date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
      return jsonResponse({ error: 'Định dạng local_date phải là YYYY-MM-DD.' }, 400);
    }

    const { data: existing } = await supabase
      .from('daily_quotes')
      .select('*')
      .eq('user_id', userData.user.id)
      .eq('quote_date', localDate)
      .maybeSingle();

    if (existing) {
      return jsonResponse({ quote: existing, cached: true });
    }

    let selected = FALLBACK_QUOTES[Number(localDate.slice(-2)) % FALLBACK_QUOTES.length];

    try {
      const res = await callGemini({
        prompt: `Ngày ${localDate}: ${QUOTE_PROMPT}`,
        systemInstruction: 'Chỉ trả về JSON hợp lệ bằng tiếng Việt kèm đúng tác giả và tên sách gốc.',
        useWebSearch: true,
      });
      const jsonMatch = /\{[\s\S]*\}/.exec(res.text);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        if (
          typeof parsed.quote_text === 'string' &&
          typeof parsed.author === 'string' &&
          typeof parsed.book_or_source === 'string'
        ) {
          selected = {
            quote_text: parsed.quote_text.trim(),
            author: parsed.author.trim(),
            book_or_source: parsed.book_or_source.trim(),
            source_url: res.citations[0]?.url ?? null,
            practical_takeaway:
              typeof parsed.practical_takeaway === 'string'
                ? parsed.practical_takeaway.trim()
                : '',
          };
        }
      }
    } catch {
      // Fall back safely to curated verified book quotes if API quota/key is unavailable
    }

    const { data: saved, error: insertErr } = await supabase
      .from('daily_quotes')
      .upsert(
        {
          user_id: userData.user.id,
          quote_date: localDate,
          ...selected,
        },
        { onConflict: 'user_id,quote_date' },
      )
      .select('*')
      .single();

    if (insertErr) {
      return jsonResponse({ error: 'Không lưu được trích dẫn ngày.' }, 500);
    }

    return jsonResponse({ quote: saved, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi tải trích dẫn ngày.';
    return jsonResponse({ error: message }, 500);
  }
});
