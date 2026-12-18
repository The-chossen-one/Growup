import { encodeGoalTier } from './calendar';
import { computeHabitStreak } from './habits';
import { executeExtraOfflineAction } from './offlineExecutorExtra';
import type { OfflineQueueItem } from './offlineSync';
import { buildIsoWithOffset, parseTimeToMinutes } from './schedule';
import { supabase } from './supabase';

const DAY_NOTE_TAG = 'day-note';

function requireOnlineClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function executeOfflineQueueItem(item: OfflineQueueItem): Promise<void> {
  const client = requireOnlineClient();
  const { action } = item;

  if (await executeExtraOfflineAction(client, action)) {
    return;
  }

  switch (action.type) {
    case 'create_task': {
      const { userId, input } = action.payload;
      const estimated = Math.max(5, Math.min(360, Math.round(input.estimated_minutes)));
      let scheduledStart: string | null = null;
      let scheduledEnd: string | null = null;
      if (input.scheduled_date && input.start_time_hm?.trim()) {
        const startMin = parseTimeToMinutes(input.start_time_hm, 8 * 60);
        const endMin = Math.min(23 * 60 + 55, startMin + estimated);
        scheduledStart = buildIsoWithOffset(input.scheduled_date, startMin);
        scheduledEnd = buildIsoWithOffset(input.scheduled_date, endMin);
      }
      const { error } = await client.from('tasks').insert({
        user_id: userId,
        goal_id: input.goal_id ?? null,
        title: input.title.trim(),
        description: (input.description ?? '').trim(),
        category: input.category,
        priority: input.priority,
        estimated_minutes: estimated,
        scheduled_date: input.scheduled_date,
        scheduled_start: scheduledStart,
        scheduled_end: scheduledEnd,
        status: input.scheduled_date ? 'scheduled' : 'backlog',
      });
      if (error) throw error;
      return;
    }

    case 'toggle_task_done': {
      const { task } = action.payload;
      if (task.id.startsWith('offline-')) return;
      const markingDone = task.status !== 'done';
      const nextStatus = markingDone ? 'done' : task.scheduled_date ? 'scheduled' : 'backlog';
      const { error } = await client
        .from('tasks')
        .update({ status: nextStatus, completed_at: markingDone ? item.createdAt : null })
        .eq('id', task.id);
      if (error) throw error;
      return;
    }

    case 'carry_over_task': {
      const { task, nextDateKey } = action.payload;
      if (task.id.startsWith('offline-')) return;
      const { error } = await client
        .from('tasks')
        .update({
          scheduled_date: nextDateKey,
          scheduled_start: null,
          scheduled_end: null,
          status: 'carried_over',
          missed_count: task.missed_count + 1,
        })
        .eq('id', task.id);
      if (error) throw error;
      return;
    }

    case 'delete_task': {
      if (action.payload.taskId.startsWith('offline-')) return;
      const { error } = await client.from('tasks').delete().eq('id', action.payload.taskId);
      if (error) throw error;
      return;
    }

    case 'create_dated_goal': {
      const { userId, title, tier, targetDate, description } = action.payload;
      const { error } = await client.from('goals').insert({
        user_id: userId,
        title: title.trim(),
        description: encodeGoalTier(tier, description),
        target_date: targetDate,
        status: 'active',
      });
      if (error) throw error;
      return;
    }

    case 'toggle_dated_goal': {
      const { goal } = action.payload;
      if (goal.id.startsWith('offline-')) return;
      const nextStatus = goal.status === 'completed' ? 'active' : 'completed';
      const { error } = await client.from('goals').update({ status: nextStatus }).eq('id', goal.id);
      if (error) throw error;
      return;
    }

    case 'update_goal_title': {
      if (action.payload.goalId.startsWith('offline-')) return;
      const { error } = await client
        .from('goals')
        .update({ title: action.payload.title.trim() })
        .eq('id', action.payload.goalId);
      if (error) throw error;
      return;
    }

    case 'delete_goal': {
      if (action.payload.goalId.startsWith('offline-')) return;
      const { error } = await client.from('goals').delete().eq('id', action.payload.goalId);
      if (error) throw error;
      return;
    }

    case 'upsert_day_note': {
      const { userId, dateKey, rawText, existingId } = action.payload;
      const cleanText = rawText.trim().slice(0, 180);
      if (!cleanText) {
        if (existingId && !existingId.startsWith('offline-')) {
          const { error } = await client.from('notes').delete().eq('id', existingId);
          if (error) throw error;
        }
        return;
      }
      if (existingId && !existingId.startsWith('offline-')) {
        const { error } = await client
          .from('notes')
          .update({ content: cleanText, title: `Lưu ý ${dateKey}` })
          .eq('id', existingId);
        if (error) throw error;
        return;
      }
      const { error } = await client.from('notes').insert({
        user_id: userId,
        title: `Lưu ý ${dateKey}`,
        content: cleanText,
        note_type: 'note',
        tags: [DAY_NOTE_TAG, `date:${dateKey}`],
      });
      if (error) throw error;
      return;
    }

    case 'create_habit': {
      const { error } = await client.from('habits').insert({
        user_id: action.payload.userId,
        title: action.payload.title.trim(),
      });
      if (error) throw error;
      return;
    }

    case 'checkin_habit': {
      const { userId, habit, todayKey } = action.payload;
      if (habit.id.startsWith('offline-')) return;
      const { error } = await client.from('habit_logs').upsert(
        { user_id: userId, habit_id: habit.id, log_date: todayKey, completed: true },
        { onConflict: 'habit_id,log_date' },
      );
      if (error) throw error;
      const { data: logs } = await client
        .from('habit_logs')
        .select('log_date')
        .eq('habit_id', habit.id)
        .eq('completed', true);
      const completedDates = (logs ?? []).map((l) => String(l.log_date));
      const { currentStreak, bestStreak } = computeHabitStreak(completedDates, todayKey);
      const { error: updateErr } = await client
        .from('habits')
        .update({ current_streak: currentStreak, best_streak: bestStreak })
        .eq('id', habit.id);
      if (updateErr) throw updateErr;
      return;
    }

    case 'create_transaction': {
      const { userId, input } = action.payload;
      if (input.wallet_id.startsWith('offline-')) return;
      const safeCategoryId =
        input.category_id && !input.category_id.startsWith('offline-') ? input.category_id : null;
      const { error } = await client.from('transactions').insert({
        user_id: userId,
        wallet_id: input.wallet_id,
        category_id: safeCategoryId,
        kind: input.kind,
        amount: input.amount,
        note: input.note.trim(),
        occurred_at: input.occurred_at,
      });
      if (error) throw error;
      return;
    }

    case 'update_transaction': {
      const { transactionId, patch } = action.payload;
      if (transactionId.startsWith('offline-') || patch.wallet_id.startsWith('offline-')) return;
      const safeCategoryId =
        patch.category_id && !patch.category_id.startsWith('offline-') ? patch.category_id : null;
      const { error } = await client
        .from('transactions')
        .update({
          wallet_id: patch.wallet_id,
          category_id: safeCategoryId,
          kind: patch.kind,
          amount: patch.amount,
          note: patch.note.trim(),
        })
        .eq('id', transactionId);
      if (error) throw error;
      return;
    }

    case 'transfer_wallets': {
      const { userId, fromWalletId, toWalletId, amount, note, occurredAt } = action.payload;
      if (fromWalletId.startsWith('offline-') || toWalletId.startsWith('offline-')) return;
      const { error } = await client.from('transactions').insert([
        {
          user_id: userId,
          wallet_id: fromWalletId,
          category_id: null,
          kind: 'expense',
          amount,
          note,
          occurred_at: occurredAt,
        },
        {
          user_id: userId,
          wallet_id: toWalletId,
          category_id: null,
          kind: 'income',
          amount,
          note,
          occurred_at: occurredAt,
        },
      ]);
      if (error) throw error;
      return;
    }

    case 'delete_transaction': {
      if (action.payload.transactionId.startsWith('offline-')) return;
      const { error } = await client
        .from('transactions')
        .delete()
        .eq('id', action.payload.transactionId);
      if (error) throw error;
      return;
    }

    case 'update_wallet': {
      if (action.payload.walletId.startsWith('offline-')) return;
      const patch: Record<string, unknown> = {
        name: action.payload.name.trim(),
        balance: action.payload.balance,
      };
      if (action.payload.walletType) patch.wallet_type = action.payload.walletType;
      const { error } = await client
        .from('wallets')
        .update(patch)
        .eq('id', action.payload.walletId);
      if (error) throw error;
      return;
    }

    case 'create_note': {
      const { userId, title, content, noteType, rawTags } = action.payload;
      const tags = rawTags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter((t) => t.length > 0);
      const { error } = await client.from('notes').insert({
        user_id: userId,
        title: title.trim(),
        content: content.trim(),
        note_type: noteType,
        tags,
      });
      if (error) throw error;
      return;
    }

    case 'update_note': {
      const { userId, noteId, title, content, noteType, tags } = action.payload;
      if (noteId.startsWith('offline-')) return;
      const { error } = await client
        .from('notes')
        .update({
          title: title.trim(),
          content: content.trim(),
          note_type: noteType,
          tags,
          updated_at: new Date().toISOString(),
        })
        .eq('id', noteId)
        .eq('user_id', userId);
      if (error) throw error;
      return;
    }

    case 'delete_note': {
      if (action.payload.noteId.startsWith('offline-')) return;
      const { error } = await client.from('notes').delete().eq('id', action.payload.noteId);
      if (error) throw error;
      return;
    }

    case 'save_offline_focus': {
      const p = action.payload;
      if (p.taskId.startsWith('offline-')) return;
      const { error } = await client.from('focus_sessions').insert({
        user_id: p.userId,
        task_id: p.taskId,
        mode: p.mode,
        planned_minutes: p.plannedMinutes,
        actual_minutes: p.actualMinutes,
        started_at: p.startedAt,
        ended_at: p.endedAt,
        status: p.status,
        abort_reason: p.abortReason ?? null,
      });
      if (error) throw error;
      if (p.status === 'completed' && p.markTaskDone) {
        await client
          .from('tasks')
          .update({ status: 'done', completed_at: p.endedAt })
          .eq('id', p.taskId);
      }
      return;
    }
  }
}
