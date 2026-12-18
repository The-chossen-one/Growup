import { SYSTEM_SYNC_TAG } from '../../lib/cloudSyncStore';
import type { NoteRecord, NoteType } from '../../lib/domainTypes';

export const PIN_TAG = '__pinned__';
const INTERNAL_TAGS = new Set<string>([PIN_TAG, 'day-note', SYSTEM_SYNC_TAG]);

export const JOURNAL_TEMPLATE = [
  '1. Hôm nay đã làm được:',
  '- ',
  '2. Bài học / Cảm nhận:',
  '- ',
  '3. Ưu tiên ngày mai:',
  '- ',
].join('\n');

export interface NoteContentMetrics {
  isOverflowing: boolean;
  lineCount: number;
  hiddenLineCount: number;
  charCount: number;
}

export function isNotePinned(note: Pick<NoteRecord, 'tags'>): boolean {
  return Array.isArray(note.tags) && note.tags.includes(PIN_TAG);
}

export function getVisibleNoteTags(note: Pick<NoteRecord, 'tags'>): string[] {
  if (!Array.isArray(note.tags)) return [];
  return note.tags.filter((tag) => !INTERNAL_TAGS.has(tag));
}

export function parseRawTagsInput(rawTags: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawTags.split(',')) {
    const clean = part.trim().replace(/^#+/, '').trim();
    if (!clean || INTERNAL_TAGS.has(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function buildTagsWithPin(rawTags: string, pinned: boolean): string[] {
  const tags = parseRawTagsInput(rawTags);
  return pinned ? [PIN_TAG, ...tags] : tags;
}

export function formatTagsForInput(note: Pick<NoteRecord, 'tags'>): string {
  return getVisibleNoteTags(note).join(', ');
}

export function isLongOrMultilineNote(
  content: string,
  maxPreviewLines = 3,
  maxPreviewChars = 140,
): NoteContentMetrics {
  const trimmed = (content ?? '').trim();
  if (!trimmed) {
    return { isOverflowing: false, lineCount: 0, hiddenLineCount: 0, charCount: 0 };
  }
  const lines = trimmed.split(/\r?\n/);
  const lineCount = lines.length;
  const charCount = trimmed.length;
  const estimatedLines = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 52)), 0);
  const effectiveLines = Math.max(lineCount, estimatedLines);
  const isOverflowing =
    lineCount > maxPreviewLines || charCount > maxPreviewChars || estimatedLines > maxPreviewLines;
  const hiddenLineCount = isOverflowing ? Math.max(1, effectiveLines - maxPreviewLines) : 0;
  return { isOverflowing, lineCount, hiddenLineCount, charCount };
}

export function collectUniqueNoteTags(notes: NoteRecord[], limit = 10): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const note of notes) {
    for (const tag of getVisibleNoteTags(note)) {
      const key = tag.toLowerCase();
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { label: tag, count: 1 });
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'))
    .slice(0, limit)
    .map((entry) => entry.label);
}

export function filterAndSortNotes(
  notes: NoteRecord[],
  opts: { filter: 'all' | NoteType; search: string; activeTag: string | null },
): NoteRecord[] {
  const query = opts.search.trim().toLowerCase();
  const tagFilter = opts.activeTag?.trim().toLowerCase() ?? '';

  return notes
    .filter((note) => {
      if (opts.filter !== 'all' && note.note_type !== opts.filter) return false;
      const visibleTags = getVisibleNoteTags(note);
      if (tagFilter && !visibleTags.some((t) => t.toLowerCase() === tagFilter)) return false;
      if (!query) return true;
      const haystack = `${note.title}\n${note.content}\n${visibleTags.join(' ')}`.toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => {
      const pinDiff = Number(isNotePinned(b)) - Number(isNotePinned(a));
      if (pinDiff !== 0) return pinDiff;
      return b.updated_at.localeCompare(a.updated_at);
    });
}
