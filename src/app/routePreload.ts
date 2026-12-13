import type { ModuleKey } from '../lib/types';

const MODULE_LOADERS: Record<ModuleKey, () => Promise<unknown>> = {
  today: () => import('../features/today/TodayPage'),
  schedule: () => import('../features/schedule/SchedulePage'),
  focus: () => import('../features/focus/FocusPage'),
  finance: () => import('../features/finance/FinancePage'),
  ai: () => import('../features/ai/AiPage'),
  review: () => import('../features/review/ReviewPage'),
  settings: () => import('../features/settings/SettingsPage'),
};

const preloaded = new Set<ModuleKey>();

export function preloadModule(key: ModuleKey): void {
  if (preloaded.has(key)) return;
  preloaded.add(key);
  void MODULE_LOADERS[key]().catch(() => {
    preloaded.delete(key);
  });
}
