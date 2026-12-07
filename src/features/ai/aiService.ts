import type {
  AiCitation,
  AiConversationRecord,
  AiMessageRecord,
  DailyQuoteRecord,
  ProposedTaskItem,
} from '../../lib/domainTypes';
import { supabase } from '../../lib/supabase';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listConversations(userId: string): Promise<AiConversationRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('ai_conversations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(20);
  if (error) throw new Error('Không tải được lịch sử hội thoại AI.');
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
  const client = requireClient();
  const { data, error } = await client
    .from('user_settings')
    .select('default_ai_model')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  const model = typeof data?.default_ai_model === 'string' ? data.default_ai_model.trim() : '';
  return model || null;
}

export async function listMessages(conversationId: string): Promise<AiMessageRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('ai_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw new Error('Không tải được tin nhắn hội thoại.');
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

export async function sendAiPrompt(params: {
  conversationId: string;
  prompt: string;
  modelId: string;
  useWebSearch: boolean;
}): Promise<ChatPlanResponse> {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('ai-chat-plan', {
    body: {
      conversation_id: params.conversationId,
      prompt: params.prompt,
      model_id: params.modelId,
      use_web_search: params.useWebSearch,
    },
  });

  if (error || !data) {
    throw new Error(
      'Chưa gọi được Edge Function ai-chat-plan. Kiểm tra bạn đã deploy Edge Functions và cài GEMINI_API_KEY trong Supabase Secrets.',
    );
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

  const rows = items.map((item) => ({
    user_id: userId,
    title: item.title.trim(),
    description: (item.notes ?? '').trim(),
    category: item.category ?? 'personal',
    priority: item.priority ?? 2,
    estimated_minutes: Math.max(5, Math.min(360, Math.round(item.estimated_minutes || 30))),
    scheduled_date: scheduledDate,
    status: scheduledDate ? 'scheduled' : 'backlog',
    ai_generated: true,
  }));

  const { error } = await client.from('tasks').insert(rows);
  if (error) throw new Error('Không đưa được lịch trình AI vào danh sách công việc.');
  return rows.length;
}

export async function getOrSyncDailyQuote(
  userId: string,
  localDate: string,
): Promise<DailyQuoteRecord | null> {
  const client = requireClient();
  const { data: existing } = await client
    .from('daily_quotes')
    .select('*')
    .eq('user_id', userId)
    .eq('quote_date', localDate)
    .maybeSingle();

  if (existing) {
    return existing as DailyQuoteRecord;
  }

  const { data } = await client.functions.invoke('daily-quote-sync', {
    body: { local_date: localDate },
  });

  const quote = (data as { quote?: DailyQuoteRecord } | null)?.quote;
  return quote ?? null;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
