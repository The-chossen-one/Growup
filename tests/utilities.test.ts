import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  DEFAULT_AI_MODEL,
  extractEdgeFunctionError,
  normalizeAiModelId,
} from '../src/features/ai/aiService';
import {
  correlateEnergyWithDiscipline,
  parseBackupJson,
  restoreBackupData,
} from '../src/lib/energyAndBackup';
import { computeJarPace, summarizeDebts } from '../src/lib/financeExtras';
import {
  createPinRecord,
  formatMaskedCurrency,
  isValidPinFormat,
  verifyPinRecord,
} from '../src/lib/privacyLock';
import {
  computeDayCapacity,
  computeDaysRemaining,
  findLightestFutureDateInWeek,
} from '../src/lib/productivityUtils';
import type { TaskRecord } from '../src/lib/types';

function makeTask(overrides: Partial<TaskRecord>): TaskRecord {
  return {
    id: 't-1',
    user_id: 'u-1',
    goal_id: null,
    source_note_id: null,
    title: 'Việc mẫu',
    description: '',
    category: 'work',
    priority: 2,
    estimated_minutes: 60,
    actual_focus_minutes: 0,
    scheduled_date: '2026-12-14',
    scheduled_start: null,
    scheduled_end: null,
    status: 'scheduled',
    missed_count: 0,
    ai_generated: false,
    completed_at: null,
    created_at: '2026-12-13T00:00:00Z',
    updated_at: '2026-12-13T00:00:00Z',
    ...overrides,
  };
}

describe('Group 1: capacity guard, lightest day, and milestone countdown', () => {
  it('flags overloaded day >= 85% and identifies deferrable P3-P4 tasks', () => {
    // 08:00 -> 16:00 = 480m raw => sustainable 360m
    const tasks = [
      makeTask({ id: 'p1', priority: 1, estimated_minutes: 180 }),
      makeTask({ id: 'p2', priority: 2, estimated_minutes: 120 }),
      makeTask({ id: 'p3', priority: 3, estimated_minutes: 60 }),
      makeTask({ id: 'p4', priority: 4, estimated_minutes: 45 }),
      makeTask({ id: 'done-p4', priority: 4, estimated_minutes: 90, status: 'done' }),
    ];
    const report = computeDayCapacity(tasks, '08:00', '16:00');
    expect(report.plannedMinutes).toBe(405);
    expect(report.availableMinutes).toBe(360);
    expect(report.isOverloaded).toBe(true);
    expect(report.excessMinutes).toBe(45);
    expect(report.deferrableTasks.map((t) => t.id)).toEqual(['p4', 'p3']);
  });

  it('finds the lightest future date in the same week', () => {
    const weekDates = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
    const weekTasks = [
      makeTask({ scheduled_date: '2026-12-15', estimated_minutes: 180 }),
      makeTask({ scheduled_date: '2026-12-16', estimated_minutes: 30 }),
      makeTask({ scheduled_date: '2026-12-17', estimated_minutes: 90 }),
    ];
    expect(findLightestFutureDateInWeek(weekTasks, '2026-12-14', weekDates)).toBe('2026-12-16');
    expect(findLightestFutureDateInWeek(weekTasks, '2026-12-17', weekDates)).toBeNull();
  });

  it('computes accurate countdown days remaining', () => {
    expect(computeDaysRemaining('2026-12-20', '2026-12-13')).toBe(7);
    expect(computeDaysRemaining('2026-12-13', '2026-12-13')).toBe(0);
    expect(computeDaysRemaining('2026-12-10', '2026-12-13')).toBe(-3);
  });
});

describe('Group 2: finance extras and salted SHA-256 PIN privacy lock', () => {
  it('calculates savings jar daily and weekly pace and summarizes open debts', () => {
    const pace = computeJarPace(
      { id: 'j1', name: 'Quỹ khẩn cấp', targetAmount: 10_000_000, savedAmount: 3_000_000, targetDate: '2026-12-27' },
      '2026-12-13',
    );
    expect(pace.remainingAmount).toBe(7_000_000);
    expect(pace.progressPct).toBe(30);
    expect(pace.daysLeft).toBe(14);
    expect(pace.dailyRequired).toBe(500_000);
    expect(pace.weeklyRequired).toBe(3_500_000);

    const debtSummary = summarizeDebts([
      { id: '1', person: 'An', direction: 'lent', amount: 200_000, dueDate: '2026-12-20', note: '', settled: false, createdAt: '' },
      { id: '2', person: 'Bình', direction: 'lent', amount: 500_000, dueDate: '2026-12-18', note: '', settled: true, createdAt: '' },
      { id: '3', person: 'Chi', direction: 'borrowed', amount: 150_000, dueDate: '2026-12-22', note: '', settled: false, createdAt: '' },
    ]);
    expect(debtSummary).toEqual({ totalLent: 200_000, totalBorrowed: 150_000 });
  });

  it('hashes PIN with random CSPRNG salt + SHA-256 and verifies accurately', async () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('123456')).toBe(true);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('12ab')).toBe(false);

    const recA = await createPinRecord('2580');
    const recB = await createPinRecord('2580');
    expect(recA.saltHex).not.toBe(recB.saltHex);
    expect(recA.hashHex).not.toBe('2580');
    expect(await verifyPinRecord('2580', recA)).toBe(true);
    expect(await verifyPinRecord('9999', recA)).toBe(false);

    expect(formatMaskedCurrency(650_821, true)).toBe('*** đ');
    expect(formatMaskedCurrency(650_821, false)).toContain('650.821');
  });
});

describe('Group 3: energy correlation and secure JSON backup restore', () => {
  it('correlates energy levels with daily discipline scores', () => {
    const summary = correlateEnergyWithDiscipline(
      [
        { dateKey: '2026-12-10', level: 'high', updatedAt: '' },
        { dateKey: '2026-12-11', level: 'high', updatedAt: '' },
        { dateKey: '2026-12-12', level: 'low', updatedAt: '' },
      ],
      [
        { review_date: '2026-12-10', discipline_pct: 90 },
        { review_date: '2026-12-11', discipline_pct: 80 },
        { review_date: '2026-12-12', discipline_pct: 45 },
      ],
    );
    expect(summary.byLevel.high).toEqual({ count: 2, avgDisciplinePct: 85 });
    expect(summary.byLevel.low).toEqual({ count: 1, avgDisciplinePct: 45 });
    expect(summary.insight).toContain('cao hơn 40%');
  });

  it('validates JSON backup, strips prototype pollution keys, and restores into QueryClient', () => {
    const raw = JSON.stringify({
      version: 2,
      exportedAt: '2026-12-13T10:00:00Z',
      accountEmail: 'demo@example.com',
      datasets: {
        '["tasks","backlog","u-1"]': [{ id: 't-1', title: 'Việc khôi phục' }],
        '__proto__': { polluted: true },
      },
      localExtras: {
        milestones: [{ id: 'm1', title: 'Thi cuối kỳ', targetDate: '2026-12-30', note: '' }],
        debts: [],
        savingsJars: [],
        scheduleTemplates: [],
        fixedExpenses: [],
        energyLogs: [],
      },
    });

    const preview = parseBackupJson(raw);
    expect(preview.datasetCount).toBe(1);
    expect(preview.milestonesCount).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(preview.payload.datasets, '__proto__')).toBe(false);

    const qc = new QueryClient();
    const restored = restoreBackupData(qc, 'u-1', preview);
    expect(restored).toBe(1);
    expect(qc.getQueryData(['tasks', 'backlog', 'u-1'])).toEqual([
      { id: 't-1', title: 'Việc khôi phục' },
    ]);

    expect(() => parseBackupJson('{invalid json')).toThrow();
  });

  it('normalizes legacy Gemini model IDs and surfaces real Edge Function error details', async () => {
    expect(normalizeAiModelId('gemini-3.1-pro')).toBe(DEFAULT_AI_MODEL);
    expect(normalizeAiModelId('')).toBe(DEFAULT_AI_MODEL);
    expect(normalizeAiModelId('gemini-2.5-flash')).toBe('gemini-2.5-flash');

    const jsonErr = {
      context: new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY chưa được cấu hình trong Supabase Secrets.' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      ),
    };
    expect(await extractEdgeFunctionError(jsonErr, 'ai-chat-plan')).toContain(
      'GEMINI_API_KEY chưa được cấu hình',
    );

    const notFoundErr = { context: new Response('Not found', { status: 404 }) };
    expect(await extractEdgeFunctionError(notFoundErr, 'ai-chat-plan')).toContain('HTTP 404');

    const authErr = { context: new Response('Unauthorized', { status: 401 }) };
    expect(await extractEdgeFunctionError(authErr, 'ai-chat-plan')).toContain('--no-verify-jwt');
  });
});
