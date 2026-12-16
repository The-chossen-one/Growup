import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import {
  isOtpOrSecurityNotification,
  parseVietnameseBankNotifications,
  type ParsedBankMovement,
} from './bankStatementParser';
import type { ExpenseCategoryRecord } from './domainTypes';

export interface AndroidBankNotificationItem {
  id: string;
  packageName: string;
  institution: string;
  title: string;
  text: string;
  postedAt: number;
}

export interface AndroidBankAutoConfig {
  autoImport: boolean;
  institutionWalletMap: Record<string, string>;
}

export interface ParsedAndroidBankNotification {
  sourceId: string;
  institution: string;
  movement: ParsedBankMovement;
}

interface BankNotificationPluginContract {
  isPermissionGranted(): Promise<{ granted: boolean }>;
  openPermissionSettings(): Promise<{ opened: boolean }>;
  openAppDetailsSettings(): Promise<{ opened: boolean }>;
  getListeningEnabled(): Promise<{ enabled: boolean }>;
  setListeningEnabled(opts: { enabled: boolean }): Promise<{ enabled: boolean }>;
  getPendingNotifications(): Promise<{ items: AndroidBankNotificationItem[] }>;
  clearPendingNotifications(opts?: { ids?: string[] }): Promise<{ cleared: boolean }>;
  addListener(
    eventName: 'bankNotification',
    listenerFunc: (item: AndroidBankNotificationItem) => void,
  ): Promise<PluginListenerHandle>;
}

const BankNotification = registerPlugin<BankNotificationPluginContract>('BankNotification');
const CONFIG_PREFIX = 'novalife-android-bank-auto:v1:';

export const SUPPORTED_ANDROID_BANKS: readonly string[] = [
  'Vietcombank',
  'Techcombank',
  'MB Bank',
  'ACB',
  'BIDV',
  'TPBank',
  'VPBank',
  'VietinBank',
  'Agribank',
  'Sacombank',
  'VIB',
  'Cake',
  'MoMo',
  'ZaloPay',
  'Viettel Money',
  'ShopeePay',
  'VNPay',
];

export function isAndroidNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function checkAndroidNotificationPermission(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await BankNotification.isPermissionGranted();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openAndroidNotificationSettings(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await BankNotification.openPermissionSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function openAndroidAppInfoSettings(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await BankNotification.openAppDetailsSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function getAndroidBankListeningEnabled(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await BankNotification.getListeningEnabled();
    return Boolean(res?.enabled);
  } catch {
    return false;
  }
}

export async function setAndroidBankListeningEnabled(enabled: boolean): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await BankNotification.setListeningEnabled({ enabled });
    return Boolean(res?.enabled);
  } catch {
    return false;
  }
}

export async function fetchPendingAndroidBankNotifications(): Promise<AndroidBankNotificationItem[]> {
  if (!isAndroidNativeApp()) return [];
  try {
    const res = await BankNotification.getPendingNotifications();
    return Array.isArray(res?.items) ? res.items : [];
  } catch {
    return [];
  }
}

export async function clearPendingAndroidBankNotifications(ids?: string[]): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await BankNotification.clearPendingNotifications(ids ? { ids } : undefined);
  } catch {
    // Ignore native clear error gracefully
  }
}

export async function subscribeAndroidBankNotifications(
  onEvent: (item: AndroidBankNotificationItem) => void,
): Promise<(() => void) | null> {
  if (!isAndroidNativeApp()) return null;
  try {
    const handle = await BankNotification.addListener('bankNotification', onEvent);
    return () => {
      void handle.remove();
    };
  } catch {
    return null;
  }
}

export function loadAndroidBankAutoConfig(userId: string): AndroidBankAutoConfig {
  if (typeof window === 'undefined' || !userId) {
    return { autoImport: false, institutionWalletMap: {} };
  }
  try {
    const raw = window.localStorage.getItem(`${CONFIG_PREFIX}${userId}`);
    if (!raw) return { autoImport: false, institutionWalletMap: {} };
    const parsed = JSON.parse(raw) as Partial<AndroidBankAutoConfig>;
    return {
      autoImport: Boolean(parsed.autoImport),
      institutionWalletMap:
        parsed.institutionWalletMap && typeof parsed.institutionWalletMap === 'object'
          ? parsed.institutionWalletMap
          : {},
    };
  } catch {
    return { autoImport: false, institutionWalletMap: {} };
  }
}

export function saveAndroidBankAutoConfig(userId: string, config: AndroidBankAutoConfig): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${CONFIG_PREFIX}${userId}`, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function parseAndroidBankNotifications(
  items: AndroidBankNotificationItem[],
  categories: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[] = [],
): ParsedAndroidBankNotification[] {
  const out: ParsedAndroidBankNotification[] = [];
  for (const item of items) {
    const rawText = (item.text || item.title || '').trim();
    if (!rawText || isOtpOrSecurityNotification(rawText)) continue;
    const inst = (item.institution || '').trim();
    const prefixed = inst && !rawText.toLowerCase().includes(inst.toLowerCase()) ? `${inst}: ${rawText}` : rawText;
    const postedIso =
      Number.isFinite(item.postedAt) && item.postedAt > 0
        ? new Date(item.postedAt).toISOString()
        : new Date().toISOString();
    const parsed = parseVietnameseBankNotifications(prefixed, categories, postedIso);
    if (parsed.length > 0) {
      const mv = parsed[0];
      out.push({
        sourceId: item.id,
        institution: inst || mv.institution,
        movement: {
          ...mv,
          institution: inst || mv.institution,
        },
      });
    }
  }
  return out;
}
