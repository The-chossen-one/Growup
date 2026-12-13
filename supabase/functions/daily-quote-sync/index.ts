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
  {
    quote_text: 'Khả năng làm việc sâu đang trở nên hiếm hoi và ngày càng có giá trị.',
    author: 'Cal Newport',
    book_or_source: 'Deep Work',
    source_url: null,
    practical_takeaway: 'Tắt mọi thông báo trong 45 phút cho nhiệm vụ ưu tiên cao nhất.',
  },
  {
    quote_text: 'Nếu bạn không tự ưu tiên cuộc đời mình, người khác sẽ làm điều đó thay bạn.',
    author: 'Greg McKeown',
    book_or_source: 'Essentialism',
    source_url: null,
    practical_takeaway: 'Loại bỏ 1 việc không thật sự quan trọng khỏi lịch hôm nay.',
  },
  {
    quote_text: 'Nghiệp dư ngồi chờ cảm hứng; người chuyên nghiệp cứ đứng dậy và làm việc.',
    author: 'Steven Pressfield',
    book_or_source: 'The War of Art',
    source_url: null,
    practical_takeaway: 'Bấm đồng hồ Focus ngay lập tức mà không chờ tâm trạng hoàn hảo.',
  },
  {
    quote_text: 'Sự giàu có là những gì bạn không nhìn thấy: phần thu nhập chưa bị tiêu đi.',
    author: 'Morgan Housel',
    book_or_source: 'The Psychology of Money',
    source_url: null,
    practical_takeaway: 'Rà soát các khoản chi hôm nay và giữ vững hạn mức ngân sách.',
  },
  {
    quote_text: 'Chúng ta chịu khổ trong tưởng tượng nhiều hơn trong thực tế.',
    author: 'Seneca',
    book_or_source: 'Letters from a Stoic',
    source_url: null,
    practical_takeaway: 'Ngừng lo lắng vòng vo và hoàn thành bước đầu tiên trong 10 phút.',
  },
  {
    quote_text: 'Những lựa chọn nhỏ, thông minh và lặp lại đều đặn tạo ra kết quả khổng lồ.',
    author: 'Darren Hardy',
    book_or_source: 'The Compound Effect',
    source_url: null,
    practical_takeaway: 'Giữ trọn chuỗi thói quen hôm nay không bỏ lỡ ngày nào.',
  },
  {
    quote_text: 'Thay đổi bền vững bắt đầu từ những hành vi nhỏ đến mức không thể từ chối.',
    author: 'BJ Fogg',
    book_or_source: 'Tiny Habits',
    source_url: null,
    practical_takeaway: 'Nếu hôm nay quá bận, làm phiên bản tối thiểu 5 phút để giữ nhịp.',
  },
  {
    quote_text: 'Bạn không thể gọi một thứ là xao nhãng trừ khi bạn biết rõ nó kéo bạn khỏi điều gì.',
    author: 'Nir Eyal',
    book_or_source: 'Indistractable',
    source_url: null,
    practical_takeaway: 'Gắn giờ cụ thể cho từng nhiệm vụ thay vì để lịch bỏ ngỏ.',
  },
  {
    quote_text: 'Chấp nhận thời gian hữu hạn là cách duy nhất để sống trọn vẹn với việc đáng làm.',
    author: 'Oliver Burkeman',
    book_or_source: 'Four Thousand Weeks',
    source_url: null,
    practical_takeaway: 'Hoàn tất trọn vẹn 1 việc giá trị cao thay vì ôm đồm quá nhiều.',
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
        { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' },
        401,
      );
    }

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

    const { data: recentRows } = await supabase
      .from('daily_quotes')
      .select('quote_text, author, book_or_source')
      .eq('user_id', userData.user.id)
      .order('quote_date', { ascending: false })
      .limit(30);

    const recentAuthors = new Set(
      (recentRows ?? []).map((r) => String(r.author ?? '').trim().toLowerCase()),
    );
    const recentTexts = new Set(
      (recentRows ?? []).map((r) => String(r.quote_text ?? '').trim().toLowerCase()),
    );

    const [y, m, d] = localDate.split('-').map(Number);
    const utcDay = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
    const orderedFallbacks = FALLBACK_QUOTES.map(
      (_, i) => FALLBACK_QUOTES[(utcDay + i) % FALLBACK_QUOTES.length],
    );
    let selected =
      orderedFallbacks.find(
        (q) =>
          !recentTexts.has(q.quote_text.trim().toLowerCase()) &&
          !recentAuthors.has(q.author.trim().toLowerCase()),
      ) ?? orderedFallbacks[0];

    const avoidList = (recentRows ?? [])
      .slice(0, 15)
      .map((r) => `${r.author} (${r.book_or_source})`)
      .filter(Boolean)
      .join(', ');

    try {
      const res = await callGemini({
        prompt: [
          `Ngày ${localDate}: ${QUOTE_PROMPT}`,
          avoidList
            ? `QUAN TRỌNG: KHÔNG ĐƯỢC lặp lại các tác giả/sách đã dùng gần đây: ${avoidList}.`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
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
          const nextText = parsed.quote_text.trim();
          const nextAuthor = parsed.author.trim();
          if (
            nextText &&
            nextAuthor &&
            !recentTexts.has(nextText.toLowerCase()) &&
            !recentAuthors.has(nextAuthor.toLowerCase())
          ) {
            selected = {
              quote_text: nextText,
              author: nextAuthor,
              book_or_source: parsed.book_or_source.trim(),
              source_url: res.citations[0]?.url ?? null,
              practical_takeaway:
                typeof parsed.practical_takeaway === 'string'
                  ? parsed.practical_takeaway.trim()
                  : '',
            };
          }
        }
      }
    } catch {
      // Fall back safely to non-repeating curated verified book quotes if API quota/key is unavailable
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
