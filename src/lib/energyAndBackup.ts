import type { QueryClient } from '@tanstack/react-query';
import { markCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';
import type { DailyReviewRecord } from './domainTypes';
import {
  loadDebts,
  loadSavingsJars,
  saveDebts,
  saveSavingsJars,
  type DebtEntry,
  type SavingsJar,
} from './financeExtras';
import { persistQueryCache } from './offlineCache';
import {
  loadFixedExpenseTemplates,
  loadMilestones,
  loadScheduleTemplates,
  saveFixedExpenseTemplates,
  saveMilestones,
  saveScheduleTemplates,
  type FixedExpenseTemplate,
  type MilestoneItem,
  type ScheduleTemplate,
} from './productivityUtils';

export type EnergyLevel = 'low' | 'ok' | 'high';

export interface EnergyLogEntry {
  dateKey: string;
  level: EnergyLevel;
  sleepHours?: number;
  sleepQuality?: 1 | 2 | 3 | 4 | 5;
  updatedAt: string;
}

export interface EnergyCorrelationSummary {
  byLevel: Record<EnergyLevel, { count: number; avgDisciplinePct: number }>;
  avgSleepHours: number | null;
  sleepInsight: string;
  insight: string;
}

export interface FullBackupPayload {
  version: 2;
  exportedAt: string;
  accountEmail: string;
  datasets: Record<string, unknown>;
  localExtras: {
    milestones: MilestoneItem[];
    scheduleTemplates: ScheduleTemplate[];
    fixedExpenses: FixedExpenseTemplate[];
    debts: DebtEntry[];
    savingsJars: SavingsJar[];
    energyLogs: EnergyLogEntry[];
  };
}

export interface ParsedBackupPreview {
  payload: FullBackupPayload;
  datasetCount: number;
  milestonesCount: number;
  debtsCount: number;
  jarsCount: number;
  templatesCount: number;
  energyCount: number;
}

const ENERGY_PREFIX = 'novalife-energy-logs:v1:';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function loadEnergyLogs(userId: string): EnergyLogEntry[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${ENERGY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EnergyLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveEnergyLog(
  userId: string,
  dateKey: string,
  level: EnergyLevel,
  sleepHours?: number,
  sleepQuality?: 1 | 2 | 3 | 4 | 5,
): EnergyLogEntry[] {
  const current = loadEnergyLogs(userId);
  const existing = current.find((e) => e.dateKey === dateKey);
  const safeSleep =
    sleepHours !== undefined && Number.isFinite(sleepHours)
      ? Math.min(16, Math.max(0, Math.round(sleepHours * 2) / 2))
      : existing?.sleepHours;
  const safeQuality =
    sleepQuality !== undefined && sleepQuality >= 1 && sleepQuality <= 5
      ? sleepQuality
      : existing?.sleepQuality;

  const next = [
    ...current.filter((e) => e.dateKey !== dateKey),
    {
      dateKey,
      level,
      sleepHours: safeSleep,
      sleepQuality: safeQuality,
      updatedAt: new Date().toISOString(),
    },
  ].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${ENERGY_PREFIX}${userId}`, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  void pushCloudSyncBlob(userId, 'energy-sleep-logs', next);
  return next;
}

export async function syncEnergyLogsFromCloud(userId: string): Promise<EnergyLogEntry[]> {
  const remote = await pullCloudSyncBlob<EnergyLogEntry[]>(userId, 'energy-sleep-logs');
  // Re-read latest local entries AFTER cloud await so taps made during fetch are never overwritten
  const local = loadEnergyLogs(userId);
  if (!remote || !Array.isArray(remote.data)) return local;
  if (remote.data.length === 0 && local.length > 0) {
    void pushCloudSyncBlob(userId, 'energy-sleep-logs', local);
    return local;
  }
  const mergedMap = new Map<string, EnergyLogEntry>();
  for (const entry of remote.data) mergedMap.set(entry.dateKey, entry);
  for (const entry of local) {
    const prev = mergedMap.get(entry.dateKey);
    if (!prev || (entry.updatedAt || '') >= (prev.updatedAt || '')) {
      mergedMap.set(entry.dateKey, entry);
    }
  }
  const merged = Array.from(mergedMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${ENERGY_PREFIX}${userId}`, JSON.stringify(merged));
    } catch {
      // Ignore storage errors
    }
  }
  return merged;
}

export function correlateEnergyWithDiscipline(
  logs: EnergyLogEntry[],
  reviews: Pick<DailyReviewRecord, 'review_date' | 'discipline_pct'>[],
): EnergyCorrelationSummary {
  const reviewMap = new Map(reviews.map((r) => [r.review_date, Number(r.discipline_pct)]));
  const sums: Record<EnergyLevel, { total: number; count: number }> = {
    low: { total: 0, count: 0 },
    ok: { total: 0, count: 0 },
    high: { total: 0, count: 0 },
  };

  for (const log of logs) {
    const pct = reviewMap.get(log.dateKey);
    if (pct === undefined || !Number.isFinite(pct)) continue;
    sums[log.level].total += pct;
    sums[log.level].count += 1;
  }

  const byLevel: Record<EnergyLevel, { count: number; avgDisciplinePct: number }> = {
    low: { count: sums.low.count, avgDisciplinePct: sums.low.count ? Math.round(sums.low.total / sums.low.count) : 0 },
    ok: { count: sums.ok.count, avgDisciplinePct: sums.ok.count ? Math.round(sums.ok.total / sums.ok.count) : 0 },
    high: { count: sums.high.count, avgDisciplinePct: sums.high.count ? Math.round(sums.high.total / sums.high.count) : 0 },
  };

  let insight = 'Chấm năng lượng mỗi ngày và chốt sổ cuối ngày để hệ thống phân tích tương quan hiệu suất.';
  if (byLevel.high.count > 0 && byLevel.low.count > 0) {
    const delta = byLevel.high.avgDisciplinePct - byLevel.low.avgDisciplinePct;
    insight =
      delta >= 0
        ? `Ngày Sung sức bạn đạt kỷ luật trung bình cao hơn ${delta}% so với ngày Mệt (${byLevel.high.avgDisciplinePct}% vs ${byLevel.low.avgDisciplinePct}%).`
        : `Ngay cả ngày Mệt bạn vẫn giữ kỷ luật tốt (${byLevel.low.avgDisciplinePct}%). Hãy bảo vệ giấc ngủ để duy trì bền vững.`;
  } else if (byLevel.high.count + byLevel.ok.count + byLevel.low.count > 0) {
    insight = 'Đã ghi nhận dữ liệu ban đầu — tiếp tục chấm năng lượng thêm vài ngày để thấy chênh lệch rõ hơn.';
  }

  const sleepVals = logs
    .map((l) => l.sleepHours)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const avgSleepHours = sleepVals.length
    ? Math.round((sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length) * 10) / 10
    : null;

  let sleepInsight = 'Ghi nhanh số giờ ngủ mỗi ngày để theo dõi ngưỡng ngủ tối ưu cho hiệu suất.';
  if (avgSleepHours !== null) {
    const goodSleepReviews = logs
      .filter((l) => typeof l.sleepHours === 'number' && l.sleepHours >= 7)
      .map((l) => reviewMap.get(l.dateKey))
      .filter((p): p is number => p !== undefined && Number.isFinite(p));
    const shortSleepReviews = logs
      .filter((l) => typeof l.sleepHours === 'number' && l.sleepHours > 0 && l.sleepHours < 6.5)
      .map((l) => reviewMap.get(l.dateKey))
      .filter((p): p is number => p !== undefined && Number.isFinite(p));

    if (goodSleepReviews.length && shortSleepReviews.length) {
      const avgGood = Math.round(goodSleepReviews.reduce((a, b) => a + b, 0) / goodSleepReviews.length);
      const avgShort = Math.round(shortSleepReviews.reduce((a, b) => a + b, 0) / shortSleepReviews.length);
      sleepInsight = `Trung bình ngủ ${avgSleepHours}h/đêm. Những ngày ngủ >= 7h đạt kỷ luật ${avgGood}% so với ${avgShort}% khi ngủ dưới 6.5h.`;
    } else {
      sleepInsight = `Trung bình bạn đang ngủ ${avgSleepHours} giờ/đêm (${sleepVals.length} ngày ghi nhận).`;
    }
  }

  return { byLevel, avgSleepHours, sleepInsight, insight };
}

export function buildFullBackupPayload(
  queryClient: QueryClient,
  userId: string,
  accountEmail: string,
): FullBackupPayload {
  const datasets: Record<string, unknown> = {};
  for (const q of queryClient.getQueryCache().getAll()) {
    if (q.state.status !== 'success' || q.state.data === undefined) continue;
    datasets[JSON.stringify(q.queryKey)] = q.state.data;
  }
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    accountEmail,
    datasets,
    localExtras: {
      milestones: loadMilestones(userId),
      scheduleTemplates: loadScheduleTemplates(userId),
      fixedExpenses: loadFixedExpenseTemplates(userId),
      debts: loadDebts(userId),
      savingsJars: loadSavingsJars(userId),
      energyLogs: loadEnergyLogs(userId),
    },
  };
}

export function parseBackupJson(rawText: string): ParsedBackupPreview {
  if (!rawText || rawText.length > 5_000_000) {
    throw new Error('Tệp sao lưu trống hoặc vượt quá giới hạn 5 MB.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp JSON không đúng cú pháp.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Cấu trúc tệp sao lưu không hợp lệ.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1 && obj.version !== 2) {
    throw new Error('Tệp JSON không phải bản sao lưu hợp lệ của NovaLife (phiên bản không hỗ trợ).');
  }
  const hasDatasets = Boolean(obj.datasets && typeof obj.datasets === 'object' && !Array.isArray(obj.datasets));
  const hasExtras = Boolean(obj.localExtras && typeof obj.localExtras === 'object' && !Array.isArray(obj.localExtras));
  if (!hasDatasets && !hasExtras) {
    throw new Error('Tệp sao lưu không chứa dữ liệu khôi phục hợp lệ.');
  }

  const rawDatasets = hasDatasets ? (obj.datasets as Record<string, unknown>) : {};
  const safeDatasets: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawDatasets)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    safeDatasets[k] = v;
  }

  const extrasRaw =
    obj.localExtras && typeof obj.localExtras === 'object' && !Array.isArray(obj.localExtras)
      ? (obj.localExtras as Record<string, unknown>)
      : {};

  const arr = <T,>(val: unknown): T[] => (Array.isArray(val) ? (val as T[]) : []);
  const localExtras = {
    milestones: arr<MilestoneItem>(extrasRaw.milestones),
    scheduleTemplates: arr<ScheduleTemplate>(extrasRaw.scheduleTemplates),
    fixedExpenses: arr<FixedExpenseTemplate>(extrasRaw.fixedExpenses),
    debts: arr<DebtEntry>(extrasRaw.debts),
    savingsJars: arr<SavingsJar>(extrasRaw.savingsJars),
    energyLogs: arr<EnergyLogEntry>(extrasRaw.energyLogs),
  };

  const payload: FullBackupPayload = {
    version: 2,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    accountEmail: typeof obj.accountEmail === 'string' ? obj.accountEmail : '',
    datasets: safeDatasets,
    localExtras,
  };

  return {
    payload,
    datasetCount: Object.keys(safeDatasets).length,
    milestonesCount: localExtras.milestones.length,
    debtsCount: localExtras.debts.length,
    jarsCount: localExtras.savingsJars.length,
    templatesCount: localExtras.scheduleTemplates.length + localExtras.fixedExpenses.length,
    energyCount: localExtras.energyLogs.length,
  };
}

export function restoreBackupData(
  queryClient: QueryClient,
  userId: string,
  preview: ParsedBackupPreview,
): number {
  const { datasets, localExtras } = preview.payload;
  if (localExtras.milestones.length) saveMilestones(userId, localExtras.milestones);
  if (localExtras.scheduleTemplates.length) saveScheduleTemplates(userId, localExtras.scheduleTemplates);
  if (localExtras.fixedExpenses.length) {
    saveFixedExpenseTemplates(userId, localExtras.fixedExpenses);
    markCloudSyncDirty(userId, 'finance-fixed-bills');
  }
  if (localExtras.debts.length) {
    saveDebts(userId, localExtras.debts);
    markCloudSyncDirty(userId, 'finance-debts');
  }
  if (localExtras.savingsJars.length) {
    saveSavingsJars(userId, localExtras.savingsJars);
    markCloudSyncDirty(userId, 'finance-jars');
  }
  if (localExtras.energyLogs.length && typeof window !== 'undefined') {
    window.localStorage.setItem(`${ENERGY_PREFIX}${userId}`, JSON.stringify(localExtras.energyLogs));
    markCloudSyncDirty(userId, 'energy-sleep-logs');
  }

  let restoredDatasets = 0;
  for (const [rawKey, value] of Object.entries(datasets)) {
    try {
      const key = JSON.parse(rawKey);
      if (Array.isArray(key) && key.length > 0 && value !== undefined) {
        queryClient.setQueryData(key, value);
        restoredDatasets += 1;
      }
    } catch {
      // Skip malformed keys
    }
  }
  persistQueryCache(queryClient, userId);
  return restoredDatasets;
}
