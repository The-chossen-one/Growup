import { describe, expect, it } from 'vitest';
import {
  buildTagsWithPin,
  collectUniqueNoteTags,
  filterAndSortNotes,
  getVisibleNoteTags,
  isLongOrMultilineNote,
  isNotePinned,
  PIN_TAG,
} from '../src/features/notes/noteUtils';
import type { NoteRecord } from '../src/lib/domainTypes';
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
    // Quantity "2" before explicit currency token "60k" must NOT steal the amount
    expect(parseQuickCaptureCommand('c: mua 2 ly cafe 60k')).toEqual({
      kind: 'expense',
      amount: 60_000,
      note: 'mua 2 ly cafe',
    });
    expect(parseQuickCaptureCommand('chi: mua 3 cuốn sách 150.000')).toEqual({
      kind: 'expense',
      amount: 150_000,
      note: 'mua 3 cuốn sách',
    });
    // Plain "d" suffix (without diacritic) and comma-grouped thousands must parse accurately
    expect(parseQuickCaptureCommand('c: mua 2 ly cafe 60000d')).toEqual({
      kind: 'expense',
      amount: 60_000,
      note: 'mua 2 ly cafe',
    });
    expect(parseQuickCaptureCommand('c: 50000d ăn sáng')).toEqual({
      kind: 'expense',
      amount: 50_000,
      note: 'ăn sáng',
    });
    expect(parseQuickCaptureCommand('c: 150,000 ăn tối')).toEqual({
      kind: 'expense',
      amount: 150_000,
      note: 'ăn tối',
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

describe('Quick notes multiline detection, pin/tag helpers, and search sorting', () => {
  it('detects overflowing multiline and long single-paragraph notes accurately', () => {
    expect(isLongOrMultilineNote('Ghi chú ngắn gọn 1 dòng')).toMatchObject({
      isOverflowing: false,
      lineCount: 1,
      hiddenLineCount: 0,
    });

    const fiveLines = 'Dòng 1\nDòng 2\nDòng 3\nDòng 4\nDòng 5';
    expect(isLongOrMultilineNote(fiveLines)).toMatchObject({
      isOverflowing: true,
      lineCount: 5,
      hiddenLineCount: 2,
    });

    const longParagraph = 'Đây là một đoạn nhật ký rất dài viết liền không xuống dòng '.repeat(4);
    expect(isLongOrMultilineNote(longParagraph).isOverflowing).toBe(true);
  });

  it('manages pin metadata without leaking internal tags and filters/sorts pinned notes first', () => {
    const pinnedTags = buildTagsWithPin('#học, Sách, học, __pinned__', true);
    expect(pinnedTags).toEqual([PIN_TAG, 'học', 'Sách']);

    const notes: NoteRecord[] = [
      {
        id: 'n1',
        user_id: 'u1',
        title: 'Nhật ký sáng',
        content: 'Hoàn thành bài tập thể lực',
        note_type: 'journal',
        tags: ['sức khỏe'],
        created_at: '2026-12-18T08:00:00Z',
        updated_at: '2026-12-19T08:00:00Z',
      },
      {
        id: 'n2',
        user_id: 'u1',
        title: 'Kế hoạch quý 1',
        content: 'Mục tiêu tiết kiệm và học ngoại ngữ',
        note_type: 'note',
        tags: pinnedTags,
        created_at: '2026-12-10T08:00:00Z',
        updated_at: '2026-12-10T08:00:00Z',
      },
    ];

    expect(isNotePinned(notes[1])).toBe(true);
    expect(isNotePinned(notes[0])).toBe(false);
    expect(getVisibleNoteTags(notes[1])).toEqual(['học', 'Sách']);
    expect(collectUniqueNoteTags(notes)).toContain('học');

    const sortedAll = filterAndSortNotes(notes, { filter: 'all', search: '', activeTag: null });
    expect(sortedAll.map((n) => n.id)).toEqual(['n2', 'n1']);

    const bySearch = filterAndSortNotes(notes, { filter: 'all', search: 'ngoại ngữ', activeTag: null });
    expect(bySearch.map((n) => n.id)).toEqual(['n2']);

    const byTag = filterAndSortNotes(notes, { filter: 'all', search: '', activeTag: 'sức khỏe' });
    expect(byTag.map((n) => n.id)).toEqual(['n1']);
  });
});
