import type { ModuleKey } from '../lib/types';

// All 7 core modules are eagerly bundled into the offline-first app shell,
// so route navigation never requires dynamic chunk fetches while offline.
export function preloadModule(_key: ModuleKey): void {
  // No-op kept for sidebar/link hover hooks compatibility.
}
