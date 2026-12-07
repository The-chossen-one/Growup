export interface DisciplineInputs {
  tasksPlanned: number;
  tasksCompleted: number;
  habitsTotal: number;
  habitsCompleted: number;
}

export function computeDisciplineScore(input: DisciplineInputs): number {
  const hasTasks = input.tasksPlanned > 0;
  const hasHabits = input.habitsTotal > 0;

  if (!hasTasks && !hasHabits) return 0;

  const taskPct = hasTasks
    ? Math.min(100, (Math.max(0, input.tasksCompleted) / input.tasksPlanned) * 100)
    : 0;
  const habitPct = hasHabits
    ? Math.min(100, (Math.max(0, input.habitsCompleted) / input.habitsTotal) * 100)
    : 0;

  if (hasTasks && hasHabits) {
    return Math.round((taskPct * 0.6 + habitPct * 0.4) * 100) / 100;
  }
  return Math.round((hasTasks ? taskPct : habitPct) * 100) / 100;
}

export function formatSignedDelta(value: number, suffix: string = ''): string {
  if (!Number.isFinite(value) || value === 0) {
    return `0${suffix}`;
  }
  const sign = value > 0 ? '+' : '';
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.00$/, '');
  return `${sign}${rounded}${suffix}`;
}
