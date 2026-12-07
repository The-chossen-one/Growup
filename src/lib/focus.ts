export function computeRemainingSeconds(
  startedAtIso: string,
  plannedMinutes: number,
  nowMs: number = Date.now(),
): number {
  const startMs = Date.parse(startedAtIso);
  if (Number.isNaN(startMs) || !Number.isFinite(plannedMinutes) || plannedMinutes <= 0) {
    return 0;
  }
  const endMs = startMs + plannedMinutes * 60_000;
  return Math.max(0, Math.floor((endMs - nowMs) / 1000));
}

export function computeElapsedMinutes(
  startedAtIso: string,
  endedAtIso: string | null,
  nowMs: number = Date.now(),
): number {
  const startMs = Date.parse(startedAtIso);
  if (Number.isNaN(startMs)) {
    return 0;
  }
  const endMs = endedAtIso ? Date.parse(endedAtIso) : nowMs;
  if (Number.isNaN(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 60_000);
}

export function formatClock(totalSeconds: number): string {
  const safeSeconds = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
