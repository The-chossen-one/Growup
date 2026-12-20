import type {
  AiCitation,
  AiConversationRecord,
  AiMessageRecord,
  DailyQuoteRecord,
  ProposedTaskItem,
} from '../../lib/domainTypes';
import { getCachedOfflineQuery, loadLocalSettings } from '../../lib/offlineCache';
import { isLikelyOfflineError, isNavigatorOnline } from '../../lib/offlineSync';
import type { UserSettings } from '../../lib/types';
import { supabase } from '../../lib/supabase';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listConversations(userId: string): Promise<AiConversationRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<AiConversationRecord[]>(['ai', 'conversations', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('ai_conversations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(20);
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<AiConversationRecord[]>(['ai', 'conversations', userId], []);
    }
    throw new Error('Không tải được lịch sử hội thoại AI.');
  }
  return (data ?? []) as AiConversationRecord[];
}

export async function createConversation(
  userId: string,
  title: string,
  modelId: string,
): Promise<AiConversationRecord> {
  const client = requireClient();
  const { data, error } = await client
    .from('ai_conversations')
    .insert({
      user_id: userId,
      title: title.trim().slice(0, 80) || 'Phiên trợ lý mới',
      model_id: modelId,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error('Không tạo được phiên hội thoại mới.');
  return data as AiConversationRecord;
}

export async function renameConversation(conversationId: string, title: string): Promise<void> {
  const client = requireClient();
  const clean = title.trim().slice(0, 80);
  if (!clean) return;
  const { error } = await client
    .from('ai_conversations')
    .update({ title: clean })
    .eq('id', conversationId);
  if (error) throw new Error('Không cập nhật được tiêu đề phiên hội thoại.');
}

export async function getDefaultAiModel(userId: string): Promise<string | null> {
  const localModel = loadLocalSettings<UserSettings>(userId)?.default_ai_model?.trim() || null;
  if (!isNavigatorOnline()) return localModel;
  const client = requireClient();
  const { data, error } = await client
    .from('user_settings')
    .select('default_ai_model')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return localModel;
  const model = typeof data?.default_ai_model === 'string' ? data.default_ai_model.trim() : '';
  return model || localModel;
}

export async function listMessages(conversationId: string): Promise<AiMessageRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<AiMessageRecord[]>(['ai', 'messages', conversationId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('ai_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<AiMessageRecord[]>(['ai', 'messages', conversationId], []);
    }
    throw new Error('Không tải được tin nhắn hội thoại.');
  }
  return (data ?? []).map((m) => ({
    ...m,
    citations: Array.isArray(m.citations) ? (m.citations as AiCitation[]) : [],
    proposed_tasks: Array.isArray(m.proposed_tasks)
      ? (m.proposed_tasks as ProposedTaskItem[])
      : [],
  })) as AiMessageRecord[];
}

export interface ChatPlanResponse {
  reply_markdown: string;
  citations: AiCitation[];
  proposed_tasks: ProposedTaskItem[];
  model_used: string;
  used_web_search: boolean;
}

export const DEFAULT_AI_MODEL = 'gemini-2.5-flash';

export function normalizeAiModelId(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === 'gemini-3.1-pro') return DEFAULT_AI_MODEL;
  return trimmed;
}

export async function extractEdgeFunctionError(error: unknown, fnName: string): Promise<string> {
  const fallback = 'Không thể kết nối tới trợ lý AI lúc này. Vui lòng thử lại sau ít phút.';
  if (!error || typeof error !== 'object') return fallback;

  const maybeContext = (error as { context?: unknown }).context;
  if (maybeContext instanceof Response) {
    const status = maybeContext.status;
    try {
      const parsed = (await maybeContext.clone().json()) as { error?: unknown; message?: unknown };
      const detail =
        typeof parsed.error === 'string'
          ? parsed.error.trim()
          : typeof parsed.message === 'string'
            ? parsed.message.trim()
            : '';
      if (detail) return detail;
    } catch {
      // Non-JSON response body
    }
    if (status === 404) {
      return `Tính năng ${fnName} hiện chưa sẵn sàng trên máy chủ (HTTP 404).`;
    }
    if (status === 401) {
      return `Phiên đăng nhập đã hết hạn. Vui lòng đăng xuất rồi đăng nhập lại (nếu vẫn lỗi, quản trị viên cần deploy ${fnName} với --no-verify-jwt).`;
    }
    return `${fallback} (HTTP ${status})`;
  }

  return fallback;
}

export async function getFreshAccessToken(): Promise<string> {
  const client = requireClient();
  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session?.access_token) {
    throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng xuất rồi đăng nhập lại.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - nowSec < 60) {
    const refreshed = await client.auth.refreshSession();
    const nextToken = refreshed.data.session?.access_token;
    if (nextToken) return nextToken;
    if (session.expires_at <= nowSec) {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng xuất rồi đăng nhập lại.');
    }
  }
  return session.access_token;
}

export async function sendAiPrompt(params: {
  conversationId?: string;
  prompt: string;
  modelId: string;
  useWebSearch: boolean;
}): Promise<ChatPlanResponse> {
  const client = requireClient();
  const accessToken = await getFreshAccessToken();
  const { data, error } = await client.functions.invoke('ai-chat-plan', {
    headers: { Authorization: `Bearer ${accessToken}` },
    body: {
      conversation_id: params.conversationId,
      prompt: params.prompt,
      model_id: normalizeAiModelId(params.modelId),
      use_web_search: params.useWebSearch,
    },
  });

  if (error || !data) {
    throw new Error(await extractEdgeFunctionError(error, 'ai-chat-plan'));
  }

  return data as ChatPlanResponse;
}

export async function pushProposedTasksToSchedule(
  userId: string,
  items: ProposedTaskItem[],
  scheduledDate: string | null,
): Promise<number> {
  const client = requireClient();
  if (!items.length) return 0;

  const rows = items
    .filter((item) => typeof item?.title === 'string' && item.title.trim().length > 0)
    .map((item) => {
      const rawPrio = Math.round(Number(item.priority ?? 2));
      const safePriority = Math.min(4, Math.max(1, Number.isFinite(rawPrio) ? rawPrio : 2)) as 1 | 2 | 3 | 4;
      return {
        user_id: userId,
        title: item.title.trim().slice(0, 160),
        description: (typeof item.notes === 'string' ? item.notes : '').trim(),
        category: item.category ?? 'personal',
        priority: safePriority,
        estimated_minutes: Math.max(5, Math.min(360, Math.round(Number(item.estimated_minutes) || 30))),
        scheduled_date: scheduledDate,
        status: scheduledDate ? 'scheduled' : 'backlog',
        ai_generated: true,
      };
    });
  if (!rows.length) return 0;

  const { error } = await client.from('tasks').insert(rows);
  if (error) throw new Error('Không đưa được lịch trình AI vào danh sách công việc.');
  return rows.length;
}

type FallbackQuoteSeed = [quote: string, author: string, book: string, takeaway: string];

const CURATED_DAILY_QUOTES: readonly FallbackQuoteSeed[] = [
  ['Bạn không vươn tới tầm mức mục tiêu của mình; bạn rơi xuống tầm mức hệ thống của mình.', 'James Clear', 'Atomic Habits', 'Chốt đúng 1 khung giờ cố định hôm nay và làm 5 phút đầu tiên.'],
  ['Kỷ luật chính là tự do.', 'Jocko Willink', 'Discipline Equals Freedom', 'Làm xong việc khó nhất trong ngày trước khi mở giải trí.'],
  ['Trở ngại trên con đường trở thành chính con đường.', 'Marcus Aurelius', 'Meditations', 'Tách việc bạn đang ngại nhất thành 1 phiên Focus 25 phút.'],
  ['Khả năng làm việc sâu đang trở nên hiếm hoi và ngày càng có giá trị.', 'Cal Newport', 'Deep Work', 'Tắt toàn bộ thông báo trong 45 phút cho nhiệm vụ P1.'],
  ['Nếu bạn không tự ưu tiên cuộc đời mình, người khác sẽ làm điều đó thay bạn.', 'Greg McKeown', 'Essentialism', 'Gạch bỏ 1 việc không thực sự quan trọng khỏi lịch hôm nay.'],
  ['Nghiệp dư ngồi chờ cảm hứng; người chuyên nghiệp cứ đứng dậy và làm việc.', 'Steven Pressfield', 'The War of Art', 'Bắt đầu bấm đồng hồ Focus ngay cả khi chưa thấy hứng.'],
  ['Sự giàu có là những gì bạn không nhìn thấy: phần thu nhập chưa bị tiêu đi.', 'Morgan Housel', 'The Psychology of Money', 'Kiểm tra lại chi tiêu hôm nay và giữ vững hạn mức ngân sách.'],
  ['Đừng cố tối ưu mọi thứ; hãy chọn đúng một điểm nhấn đáng nhớ cho hôm nay.', 'Jake Knapp & John Zeratsky', 'Make Time', 'Khoanh tròn đúng 1 nhiệm vụ bắt buộc hoàn thành trước tối.'],
  ['Nhiệt huyết thì phổ biến, nhưng bền bỉ mới là thứ hiếm gặp.', 'Angela Duckworth', 'Grit', 'Giữ chuỗi Streak hôm nay dù chỉ hoàn thành phiên bản tối thiểu.'],
  ['Luyện tập có chủ đích luôn diễn ra ngay ngoài vùng an toàn của bạn.', 'Anders Ericsson', 'Peak', 'Đẩy độ khó của buổi học hoặc buổi tập hôm nay thêm 5%.'],
  ['Không có đội ngũ yếu, chỉ có người dẫn dắt chưa nhận trách nhiệm trọn vẹn.', 'Jocko Willink & Leif Babin', 'Extreme Ownership', 'Khi đối soát cuối ngày, ghi thẳng lỗi ở mình thay vì đổ hoàn cảnh.'],
  ['Chúng ta chịu khổ trong tưởng tượng nhiều hơn trong thực tế.', 'Seneca', 'Letters from a Stoic', 'Ngừng suy nghĩ vòng vo và hoàn thành bước đầu tiên trong 10 phút.'],
  ['Khi tâm trí bảo bạn đã cạn sức, bạn thực ra mới dùng khoảng 40% năng lực.', 'David Goggins', "Can't Hurt Me", 'Đừng hủy phiên Focus giữa chừng khi chỉ còn dưới 10 phút.'],
  ['Điều quan trọng nhất là giữ cho những việc quan trọng nhất luôn ở vị trí quan trọng nhất.', 'Stephen R. Covey', 'The 7 Habits of Highly Effective People', 'Hoàn thành nhóm việc P1 trước khi đụng tới việc vặt P3-P4.'],
  ['Nỗ lực chính là thứ biến khả năng thành thành tựu thực sự.', 'Carol S. Dweck', 'Mindset', 'Ghi lại 1 bài học rút ra từ sai sót hôm nay vào mục Ghi chú.'],
  ['Làm ít việc hơn, làm theo nhịp tự nhiên và đặt chất lượng lên hàng đầu.', 'Cal Newport', 'Slow Productivity', 'Giới hạn tối đa 3 đầu việc trọng tâm trong lịch hôm nay.'],
  ['Công nghệ nên là công cụ phục vụ mục tiêu, không phải thứ chiếm quyền chú ý của bạn.', 'Cal Newport', 'Digital Minimalism', 'Để điện thoại ra xa tầm tay trong suốt phiên tập trung.'],
  ['Một việc duy nhất nào nếu làm xong sẽ khiến mọi việc khác dễ dàng hoặc không cần thiết?', 'Gary Keller', 'The ONE Thing', 'Xác định đúng 1 việc đòn bẩy cao nhất và xếp lên đầu ngày.'],
  ['Những lựa chọn nhỏ, thông minh và lặp lại đều đặn tạo ra kết quả khổng lồ.', 'Darren Hardy', 'The Compound Effect', 'Hoàn thành trọn bộ thói quen nhỏ hôm nay không bỏ sót.'],
  ['Nếu việc đầu tiên buổi sáng là nuốt một con ếch sống, cả ngày còn lại sẽ nhẹ nhàng.', 'Brian Tracy', 'Eat That Frog!', 'Bắt tay vào đầu việc bạn trì hoãn lâu nhất ngay bây giờ.'],
  ['Thay đổi bền vững bắt đầu từ những hành vi nhỏ đến mức không thể từ chối.', 'BJ Fogg', 'Tiny Habits', 'Nếu hôm nay quá bận, làm phiên bản rút gọn 5 phút để giữ nhịp.'],
  ['Trí tuệ không chỉ là khả năng suy nghĩ và học hỏi, mà còn là khả năng suy xét lại.', 'Adam Grant', 'Think Again', 'Rà soát 1 giả định cũ trong kế hoạch tuần này và điều chỉnh.'],
  ['Bạn không thể gọi một thứ là xao nhãng trừ khi bạn biết rõ nó kéo bạn khỏi điều gì.', 'Nir Eyal', 'Indistractable', 'Gắn khung giờ rõ ràng cho từng việc thay vì để lịch trống.'],
  ['Kỷ luật thực thi nằm ở bảng điểm trung thực bạn tự nhìn vào mỗi cuối ngày.', 'Chris McChesney', 'The 4 Disciplines of Execution', 'Dành 3 phút tối nay chốt bảng Tổng kết cuối ngày.'],
  ['Hãy giỏi đến mức không ai có thể phớt lờ năng lực của bạn.', 'Cal Newport', "So Good They Can't Ignore You", 'Tập trung rèn 1 kỹ năng lõi thay vì chạy theo tin tức ngắn hạn.'],
  ['Mỗi ngày ghi lại một bước tiến nhỏ giúp bạn thấy rõ quãng đường đã đi.', 'Austin Kleon', 'Show Your Work!', 'Viết 3 dòng nhật ký tiến độ vào mục Ghi chú trước khi nghỉ.'],
  ['Gió dập tắt ngọn nến nhưng lại thổi bùng ngọn lửa lớn.', 'Nassim Nicholas Taleb', 'Antifragile', 'Biến sự cố phát sinh hôm nay thành quy tắc phòng ngừa cho ngày mai.'],
  ['Chấp nhận rằng thời gian hữu hạn là cách duy nhất để sống trọn vẹn với việc đáng làm.', 'Oliver Burkeman', 'Four Thousand Weeks', 'Chọn làm xong 1 việc có ý nghĩa thay vì cố ôm đồm cả danh sách.'],
  ['Chất lượng sự chú ý quyết định chất lượng kết quả bạn tạo ra.', 'Chris Bailey', 'Hyperfocus', 'Đóng mọi tab thừa trên trình duyệt trước khi bấm nút Focus.'],
  ['Bảo vệ sự tập trung là bảo vệ quyền làm chủ tương lai của chính bạn.', 'Johann Hari', 'Stolen Focus', 'Tạo một khoảng lặng 30 phút không mạng xã hội trong ngày.'],
  ['Chơi những trò chơi dài hạn với những người đáng tin cậy và lặp lại mỗi ngày.', 'Eric Jorgenson', 'The Almanack of Naval Ravikant', 'Kiểm tra tiến độ mục tiêu dài hạn và nối thêm 1 nhiệm vụ cụ thể.'],
];

export function pickDailyFallbackQuote(localDate: string, userId = ''): DailyQuoteRecord {
  const [y, m, d] = localDate.split('-').map(Number);
  const utcDay =
    Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)
      ? Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
      : Math.floor(Date.now() / 86_400_000);
  const idx = ((utcDay % CURATED_DAILY_QUOTES.length) + CURATED_DAILY_QUOTES.length) % CURATED_DAILY_QUOTES.length;
  const [quoteText, author, book, takeaway] = CURATED_DAILY_QUOTES[idx];
  return {
    id: `local-${localDate}`,
    user_id: userId,
    quote_date: localDate,
    quote_text: quoteText,
    author,
    book_or_source: book,
    source_url: null,
    practical_takeaway: takeaway,
    created_at: `${localDate}T00:00:00+07:00`,
  };
}

export async function getOrSyncDailyQuote(
  userId: string,
  localDate: string,
): Promise<DailyQuoteRecord> {
  if (!isNavigatorOnline()) {
    return pickDailyFallbackQuote(localDate, userId);
  }
  const client = requireClient();
  try {
    const { data: existing } = await client
      .from('daily_quotes')
      .select('*')
      .eq('user_id', userId)
      .eq('quote_date', localDate)
      .maybeSingle();

    if (existing) {
      return existing as DailyQuoteRecord;
    }

    const accessToken = await getFreshAccessToken();
    const { data } = await client.functions.invoke('daily-quote-sync', {
      headers: { Authorization: `Bearer ${accessToken}` },
      body: { local_date: localDate },
    });

    const quote = (data as { quote?: DailyQuoteRecord } | null)?.quote;
    return quote ?? pickDailyFallbackQuote(localDate, userId);
  } catch {
    return pickDailyFallbackQuote(localDate, userId);
  }
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
