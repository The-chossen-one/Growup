import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudOff, Globe, Plus, Send, Sparkles } from 'lucide-react';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import type { ProposedTaskItem } from '../../lib/domainTypes';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { ProposedTasksCard } from './ProposedTasksCard';
import {
  DEFAULT_AI_MODEL,
  createConversation,
  getDefaultAiModel,
  listConversations,
  listMessages,
  normalizeAiModelId,
  pushProposedTasksToSchedule,
  renameConversation,
  sendAiPrompt,
} from './aiService';

const QUICK_PROMPTS = [
  'Cho tôi một buổi lịch tập phần thân trên theo lịch Upper/Lower PPL, dạng tập theo trường phái Calisthenics',
  'Lập kế hoạch học tập và làm việc 3 khối tập trung cho hôm nay để hết trì hoãn',
  'Gợi ý quy tắc phân bổ ngân sách cá nhân thực dụng theo thu nhập tháng',
];

export function AiPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const isOnline = useOnlineStatus();

  const [activeConvId, setActiveConvId] = useState<string>('');
  const [modelId, setModelId] = useState(DEFAULT_AI_MODEL);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    void getDefaultAiModel(user.id)
      .then((saved) => {
        if (mounted && saved) setModelId(normalizeAiModelId(saved));
      })
      .catch((err) => {
        if (mounted) {
          setErrorMsg(err instanceof Error ? err.message : 'Không tải được cấu hình model AI.');
        }
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  const convsQuery = useQuery({
    queryKey: ['ai', 'conversations', user?.id],
    queryFn: () => (user ? listConversations(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const currentConvId = activeConvId || convsQuery.data?.[0]?.id || '';

  const messagesQuery = useQuery({
    queryKey: ['ai', 'messages', currentConvId],
    queryFn: () => (currentConvId ? listMessages(currentConvId) : Promise.resolve([])),
    enabled: Boolean(currentConvId),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messagesQuery.data?.length, pendingPrompt, busy]);

  const handleNewChat = async () => {
    if (!user) return;
    setErrorMsg(null);
    try {
      const created = await createConversation(user.id, 'Phiên trợ lý mới', modelId);
      setActiveConvId(created.id);
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không tạo được phiên hội thoại mới.');
    }
  };

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!user || !trimmed || busy) return;

    setErrorMsg(null);
    setFeedback(null);
    setPrompt('');
    setPendingPrompt(trimmed);
    setBusy(true);
    try {
      let convId = currentConvId;
      if (!convId) {
        const created = await createConversation(user.id, trimmed.slice(0, 60), modelId);
        convId = created.id;
        setActiveConvId(convId);
        await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
      } else {
        const activeConv = (convsQuery.data ?? []).find((c) => c.id === convId);
        if (activeConv && activeConv.title === 'Phiên trợ lý mới') {
          await renameConversation(convId, trimmed.slice(0, 60));
          await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
        }
      }

      await sendAiPrompt({
        conversationId: convId,
        prompt: trimmed,
        modelId,
        useWebSearch,
      });

      await queryClient.invalidateQueries({ queryKey: ['ai', 'messages', convId] });
      setPendingPrompt(null);
    } catch (err) {
      setPrompt(trimmed);
      setPendingPrompt(null);
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi gọi trợ lý Gemini Pro.');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async (items: ProposedTaskItem[], asToday: boolean): Promise<boolean> => {
    if (!user || !isOnline) return false;
    setErrorMsg(null);
    setPushBusy(true);
    try {
      const count = await pushProposedTasksToSchedule(user.id, items, asToday ? todayKey : null);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setFeedback(`Đã đẩy ${count} đầu việc vào ${asToday ? 'Lịch hôm nay' : 'Backlog'}.`);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không đưa được vào Lịch.');
      return false;
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
      {/* Left conversation list */}
      <aside className="glass-panel rounded-2xl p-4">
        <button
          type="button"
          disabled={busy || !isOnline}
          onClick={() => void handleNewChat()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Phiên mới</span>
        </button>

        <ul className="mt-3 space-y-1">
          {(convsQuery.data ?? []).map((conv) => (
            <li key={conv.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setActiveConvId(conv.id)}
                className={`w-full truncate rounded-lg px-2.5 py-2 text-left text-xs disabled:opacity-60 ${
                  conv.id === currentConvId
                    ? 'bg-slate-100 font-semibold text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                }`}
              >
                {conv.title}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Main chat workspace */}
      <section className="glass-panel flex flex-col rounded-2xl p-5 lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <label htmlFor="ai-model" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Model:
            </label>
            <select
              id="ai-model"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="gemini-2.5-flash">Gemini Flash (Khuyên dùng - Tiết kiệm quota)</option>
              <option value="gemini-2.5-pro">Gemini Pro (Chuyên sâu)</option>
              <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Preview)</option>
              {modelId !== 'gemini-2.5-pro' &&
                modelId !== 'gemini-2.5-flash' &&
                modelId !== 'gemini-3.1-pro-preview' && (
                  <option value={modelId}>{modelId} (Cài đặt)</option>
                )}
            </select>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={useWebSearch}
              onChange={(e) => setUseWebSearch(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tra cứu Web trực tiếp (Google Search)</span>
          </label>
        </div>

        {!isOnline && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Trợ lý Gemini Pro cần Internet để trả lời. Bạn vẫn xem lại lịch sử đã tải và dùng bình thường các mục khác khi ngoại tuyến.</span>
          </p>
        )}
        {errorMsg && (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            {errorMsg}
          </p>
        )}
        {feedback && (
          <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            {feedback}
          </p>
        )}

        {/* Messages */}
        <div className="my-4 max-h-[60vh] min-h-[280px] flex-1 space-y-3 overflow-y-auto pr-1">
          {messagesQuery.isLoading && !pendingPrompt ? (
            <p className="text-xs text-slate-500">Đang tải lịch sử hội thoại...</p>
          ) : !messagesQuery.data?.length && !pendingPrompt ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Chọn nhanh một mẫu câu lệnh thực dụng hoặc gõ yêu cầu của bạn bên dưới:
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setPrompt(sample)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            (messagesQuery.data ?? []).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-3.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'max-w-[95%] border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
                {msg.role === 'assistant' && (
                  <ProposedTasksCard
                    tasks={msg.proposed_tasks}
                    citations={msg.citations}
                    busy={pushBusy || !isOnline}
                    onPushToday={(items) => handlePush(items, true)}
                    onPushBacklog={(items) => handlePush(items, false)}
                  />
                )}
              </div>
            ))
          )}
          {pendingPrompt && (
            <div className="ml-auto max-w-[85%] rounded-xl bg-slate-900/85 p-3.5 text-xs leading-relaxed text-white dark:bg-slate-100/85 dark:text-slate-900">
              <p className="whitespace-pre-wrap">{pendingPrompt}</p>
            </div>
          )}
          {busy && (
            <div
              role="status"
              className="max-w-[75%] animate-pulse rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              Gemini đang phân tích yêu cầu và xây dựng kế hoạch...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input box */}
        <form onSubmit={handleSend} className="flex items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <label htmlFor="ai-prompt" className="sr-only">
            Nhập yêu cầu cho Gemini Pro
          </label>
          <textarea
            id="ai-prompt"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Nhập yêu cầu (Enter để gửi, Shift+Enter xuống dòng)..."
            className="max-h-32 flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy || !prompt.trim() || !isOnline}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? 'Đang gửi...' : 'Gửi'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
