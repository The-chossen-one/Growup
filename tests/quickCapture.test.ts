import { describe, expect, it } from 'vitest';
import {
  parseQuickCaptureCommand,
  parseVietnameseShortAmount,
} from '../src/lib/quickCapture';

describe('quickCapture Vietnamese parser', () => {
  it('parses Vietnamese shorthand currency amounts accurately', () => {
    expect(parseVietnameseShortAmount('45k')).toBe(45_000);
    expect(parseVietnameseShortAmount('1.5tr')).toBe(1_500_000);
    expect(parseVietnameseShortAmount('1,5 triệu')).toBe(1_500_000);
    expect(parseVietnameseShortAmount('650.821')).toBe(650_821);
    expect(parseVietnameseShortAmount('350000đ')).toBe(350_000);
    expect(parseVietnameseShortAmount('0k')).toBeNull();
    expect(parseVietnameseShortAmount('abc')).toBeNull();
  });

  it('parses task commands with priority, minutes, and optional start time', () => {
    const res = parseQuickCaptureCommand('v: Tập Calisthenics 45p p1 17:30');
    expect(res).toEqual({
      kind: 'task',
      title: 'Tập Calisthenics',
      priority: 1,
      estimatedMinutes: 45,
      startTimeHm: '17:30',
      category: 'work',
    });

    const bare = parseQuickCaptureCommand('Đọc 20 trang sách 25phút p3');
    expect(bare).toEqual({
      kind: 'task',
      title: 'Đọc 20 trang sách',
      priority: 3,
      estimatedMinutes: 25,
      startTimeHm: undefined,
      category: 'work',
    });
  });

  it('parses expense and income commands regardless of amount position', () => {
    expect(parseQuickCaptureCommand('c: 45k ăn trưa văn phòng')).toEqual({
      kind: 'expense',
      amount: 45_000,
      note: 'ăn trưa văn phòng',
    });
    expect(parseQuickCaptureCommand('chi: đổ xăng 80k')).toEqual({
      kind: 'expense',
      amount: 80_000,
      note: 'đổ xăng',
    });
    expect(parseQuickCaptureCommand('thu: 2.5tr dự án freelance')).toEqual({
      kind: 'income',
      amount: 2_500_000,
      note: 'dự án freelance',
    });
  });

  it('parses notes with Unicode hashtags and rejects empty inputs', () => {
    expect(parseQuickCaptureCommand('n: Ý tưởng tối ưu lịch #kỷluật #app')).toEqual({
      kind: 'note',
      title: 'Ý tưởng tối ưu lịch',
      content: 'Ý tưởng tối ưu lịch',
      rawTags: 'kỷluật, app',
    });
    expect(parseQuickCaptureCommand('   ')).toBeNull();
    expect(parseQuickCaptureCommand('c: không có số tiền')).toBeNull();
  });
});
