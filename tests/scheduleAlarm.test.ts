import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ALARM_TONES,
  DEFAULT_ALARM_PREFS,
  buildIcsForDayTasks,
  findDueStartReminders,
  findOverdueUnfinishedTasks,
  getTaskDeadlineMs,
  sanitizeAlarmPreferences,
  validateAlarmAudioFile,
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

  it('provides 9 distinct built-in alarm tones and strictly validates external audio files', () => {
    expect(BUILTIN_ALARM_TONES.map((t) => t.id)).toEqual([
      'soft',
      'standard',
      'urgent',
      'zen-bell',
      'crystal',
      'marimba',
      'digital',
      'sunrise',
      'radar',
    ]);

    expect(validateAlarmAudioFile({ name: 'ring.mp3', type: 'audio/mpeg', size: 1_500_000 }).ok).toBe(true);
    expect(validateAlarmAudioFile({ name: 'bell.wav', type: 'audio/wav', size: 800_000 }).ok).toBe(true);
    expect(validateAlarmAudioFile({ name: 'voice.m4a', type: '', size: 400_000 }).ok).toBe(true);

    expect(validateAlarmAudioFile({ name: 'evil.svg', type: 'image/svg+xml', size: 1000 }).ok).toBe(false);
    expect(validateAlarmAudioFile({ name: 'evil.html', type: 'text/html', size: 500 }).ok).toBe(false);
    expect(validateAlarmAudioFile({ name: 'huge.mp3', type: 'audio/mpeg', size: 12 * 1024 * 1024 }).ok).toBe(false);
  });

  it('sanitizes alarm preferences including custom sound IDs and volume bounds', () => {
    expect(sanitizeAlarmPreferences(null)).toEqual(DEFAULT_ALARM_PREFS);

    const customValid = sanitizeAlarmPreferences({
      tone: 'custom',
      customSoundId: 'snd_abc12345',
      volumePct: 120,
      remindBeforeMinutes: 10,
    });
    expect(customValid.tone).toBe('custom');
    expect(customValid.customSoundId).toBe('snd_abc12345');
    expect(customValid.volumePct).toBe(100);
    expect(customValid.remindBeforeMinutes).toBe(10);

    // Rejects malicious customSoundId and falls back cleanly to standard
    const customInvalid = sanitizeAlarmPreferences({
      tone: 'custom',
      customSoundId: '../etc/passwd',
      volumePct: 2,
    });
    expect(customInvalid.tone).toBe('standard');
    expect(customInvalid.customSoundId).toBeNull();
    expect(customInvalid.volumePct).toBe(10);

    // Accepts new built-in tones
    expect(sanitizeAlarmPreferences({ tone: 'zen-bell' }).tone).toBe('zen-bell');
    expect(sanitizeAlarmPreferences({ tone: 'marimba' }).tone).toBe('marimba');
  });
});
