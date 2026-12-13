import { describe, expect, it } from 'vitest';
import {
  buildIcsForDayTasks,
  findDueStartReminders,
  findOverdueUnfinishedTasks,
  getTaskDeadlineMs,
} from '../src/lib/scheduleAlarm';
import type { TaskRecord } from '../src/lib/types';

function makeTask(overrides: Partial<TaskRecord>): TaskRecord {
  return {
    id: 't-1',
    user_id: 'u-1',
    goal_id: null,
    source_note_id: null,
    title: 'Đọc sách',
    description: '',
    category: 'study',
    priority: 1,
    estimated_minutes: 30,
    actual_focus_minutes: 0,
    scheduled_date: '2026-12-13',
    scheduled_start: '2026-12-13T09:00:00+07:00',
    scheduled_end: '2026-12-13T09:30:00+07:00',
    status: 'scheduled',
    missed_count: 0,
    ai_generated: false,
    completed_at: null,
    created_at: '2026-12-13T00:00:00Z',
    updated_at: '2026-12-13T00:00:00Z',
    ...overrides,
  };
}

describe('scheduleAlarm deadline, overdue auto-miss, reminders, and ICS export', () => {
  it('computes deadline from scheduled_end or falls back to scheduled_start + estimated_minutes', () => {
    const explicit = makeTask({});
    expect(getTaskDeadlineMs(explicit)).toBe(Date.parse('2026-12-13T09:30:00+07:00'));

    const fallback = makeTask({ scheduled_end: null, estimated_minutes: 45 });
    expect(getTaskDeadlineMs(fallback)).toBe(Date.parse('2026-12-13T09:45:00+07:00'));

    const untimed = makeTask({ scheduled_start: null, scheduled_end: null });
    expect(getTaskDeadlineMs(untimed)).toBeNull();
  });

  it('identifies only overdue unfinished tasks and ignores done, already missed, and untimed tasks', () => {
    const nowMs = Date.parse('2026-12-13T09:30:00+07:00');
    const tasks = [
      makeTask({ id: 'overdue-1', status: 'scheduled' }),
      makeTask({ id: 'overdue-2', status: 'in_progress', scheduled_end: '2026-12-13T09:15:00+07:00' }),
      makeTask({ id: 'future-1', scheduled_end: '2026-12-13T09:30:01+07:00' }),
      makeTask({ id: 'done-1', status: 'done' }),
      makeTask({ id: 'missed-1', status: 'missed' }),
      makeTask({ id: 'untimed-1', scheduled_start: null, scheduled_end: null }),
    ];

    const overdue = findOverdueUnfinishedTasks(tasks, nowMs);
    expect(overdue.map((t) => t.id)).toEqual(['overdue-1', 'overdue-2']);
  });

  it('triggers start reminders cleanly within the lead window', () => {
    const task = makeTask({ id: 'rem-1', scheduled_start: '2026-12-13T10:00:00+07:00' });
    const atLead = Date.parse('2026-12-13T09:55:00+07:00');
    const tooEarly = Date.parse('2026-12-13T09:54:59+07:00');
    const expired = Date.parse('2026-12-13T09:57:00+07:00');

    expect(findDueStartReminders([task], atLead, 5)).toHaveLength(1);
    expect(findDueStartReminders([task], tooEarly, 5)).toHaveLength(0);
    expect(findDueStartReminders([task], expired, 5, 90_000)).toHaveLength(0);
  });

  it('exports RFC 5545 ICS calendar with escaped special characters and dual VALARM triggers', () => {
    const tasks = [
      makeTask({
        id: 'ics-1',
        title: 'Họp nhóm, chốt KPI; quý 4',
        description: 'Dòng 1\nDòng 2',
      }),
      makeTask({ id: 'ics-untimed', scheduled_start: null, scheduled_end: null }),
    ];

    const ics = buildIcsForDayTasks(tasks, '2026-12-13');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:[P1] Họp nhóm\\, chốt KPI\\; quý 4');
    expect(ics).toContain('DESCRIPTION:Dòng 1\\nDòng 2');
    expect(ics).toContain('TRIGGER:-PT5M');
    expect(ics).toContain('TRIGGER;RELATED=END:PT0M');
    expect(ics).not.toContain('ics-untimed');
  });
});
