import { computeDaysRemaining } from './productivityUtils';

export type DebtDirection = 'lent' | 'borrowed';

export interface DebtEntry {
  id: string;
  person: string;
  direction: DebtDirection;
  amount: number;
  dueDate: string;
  note: string;
  settled: boolean;
  createdAt: string;
}

export interface SavingsJar {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  targetDate: string;
}

export interface JarPaceInfo {
  remainingAmount: number;
  progressPct: number;
  daysLeft: number;
  dailyRequired: number;
  weeklyRequired: number;
}

const DEBTS_PREFIX = 'novalife-debts:v1:';
const JARS_PREFIX = 'novalife-savings-jars:v1:';

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDebts(userId: string): DebtEntry[] {
  return readJson<DebtEntry[]>(`${DEBTS_PREFIX}${userId}`, []);
}

export function saveDebts(userId: string, items: DebtEntry[]): void {
  writeJson(`${DEBTS_PREFIX}${userId}`, items);
}

export function loadSavingsJars(userId: string): SavingsJar[] {
  return readJson<SavingsJar[]>(`${JARS_PREFIX}${userId}`, []);
}

export function saveSavingsJars(userId: string, items: SavingsJar[]): void {
  writeJson(`${JARS_PREFIX}${userId}`, items);
}

export function computeJarPace(jar: SavingsJar, todayKey: string): JarPaceInfo {
  const target = Math.max(1, Math.round(jar.targetAmount));
  const saved = Math.max(0, Math.round(jar.savedAmount));
  const remainingAmount = Math.max(0, target - saved);
  const progressPct = Math.min(100, Math.round((saved / target) * 100));
  const daysLeft = Math.max(1, computeDaysRemaining(jar.targetDate, todayKey));
  const dailyRequired = remainingAmount === 0 ? 0 : Math.ceil(remainingAmount / daysLeft);
  const weeklyRequired = remainingAmount === 0 ? 0 : Math.min(remainingAmount, dailyRequired * 7);
  return { remainingAmount, progressPct, daysLeft, dailyRequired, weeklyRequired };
}

export function summarizeDebts(items: DebtEntry[]): { totalLent: number; totalBorrowed: number } {
  let totalLent = 0;
  let totalBorrowed = 0;
  for (const item of items) {
    if (item.settled) continue;
    if (item.direction === 'lent') totalLent += item.amount;
    else totalBorrowed += item.amount;
  }
  return { totalLent, totalBorrowed };
}
