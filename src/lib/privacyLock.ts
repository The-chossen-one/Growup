import { formatCurrency } from './finance';
import { bytesToHex, constantTimeEqual, hexToBytes } from './securityVault';

export const PBKDF2_PIN_ITERATIONS = 150_000;

export interface PinRecord {
  saltHex: string;
  hashHex: string;
  algo?: 'pbkdf2-sha256' | 'sha256';
  iterations?: number;
}

export interface PinLockoutState {
  failedAttempts: number;
  lockedUntilMs: number;
}

export interface PinFailureOutcome {
  failedAttempts: number;
  lockedUntilMs: number;
  lockDurationMs: number;
  shouldWipe: boolean;
}

export type AutoLockMinutes = 0 | 2 | 5 | 15;

export interface PrivacySecurityPrefs {
  autoLockMinutes: AutoLockMinutes;
  maskOnTabHide: boolean;
}

const MASK_KEY = 'novalife-privacy-mask:v1';
const PIN_PREFIX = 'novalife-pin-lock:v1:';
const LOCKOUT_PREFIX = 'novalife-pin-lockout:v1:';
const PREFS_PREFIX = 'novalife-privacy-prefs:v1:';
const PIN_PATTERN = /^\d{4,6}$/;
const DEFAULT_PREFS: PrivacySecurityPrefs = {
  autoLockMinutes: 5,
  maskOnTabHide: true,
};

export function generateSaltHex(lengthBytes: number = 16): string {
  const arr = new Uint8Array(lengthBytes);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export function isValidPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin.trim());
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPinPbkdf2(
  pin: string,
  saltHex: string,
  iterations: number = PBKDF2_PIN_ITERATIONS,
): Promise<string> {
  const saltBytes = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function createPinRecord(pin: string): Promise<PinRecord> {
  if (!isValidPinFormat(pin)) {
    throw new Error('Mã PIN phải gồm 4 đến 6 chữ số.');
  }
  const saltHex = generateSaltHex(16);
  const hashHex = await hashPinPbkdf2(pin, saltHex, PBKDF2_PIN_ITERATIONS);
  return {
    saltHex,
    hashHex,
    algo: 'pbkdf2-sha256',
    iterations: PBKDF2_PIN_ITERATIONS,
  };
}

export async function verifyPinRecord(pin: string, record: PinRecord): Promise<boolean> {
  if (!isValidPinFormat(pin) || !record.saltHex || !record.hashHex) return false;
  const candidate =
    record.algo === 'pbkdf2-sha256'
      ? await hashPinPbkdf2(pin, record.saltHex, record.iterations ?? PBKDF2_PIN_ITERATIONS)
      : await hashPinWithSalt(pin, record.saltHex);
  return constantTimeEqual(candidate, record.hashHex);
}

export function evaluatePinFailure(failedAttempts: number, nowMs: number = Date.now()): PinFailureOutcome {
  const next = Math.max(1, Math.floor(failedAttempts));
  if (next >= 10) {
    return { failedAttempts: next, lockedUntilMs: 0, lockDurationMs: 0, shouldWipe: true };
  }
  if (next >= 8) {
    const lockDurationMs = 30 * 60 * 1000;
    return {
      failedAttempts: next,
      lockedUntilMs: nowMs + lockDurationMs,
      lockDurationMs,
      shouldWipe: false,
    };
  }
  if (next >= 5) {
    const lockDurationMs = 5 * 60 * 1000;
    return {
      failedAttempts: next,
      lockedUntilMs: nowMs + lockDurationMs,
      lockDurationMs,
      shouldWipe: false,
    };
  }
  return { failedAttempts: next, lockedUntilMs: 0, lockDurationMs: 0, shouldWipe: false };
}

export function loadPinLockout(userId: string): PinLockoutState {
  if (typeof window === 'undefined' || !userId) return { failedAttempts: 0, lockedUntilMs: 0 };
  try {
    const raw = window.localStorage.getItem(`${LOCKOUT_PREFIX}${userId}`);
    if (!raw) return { failedAttempts: 0, lockedUntilMs: 0 };
    const parsed = JSON.parse(raw) as Partial<PinLockoutState>;
    return {
      failedAttempts: typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0 ? parsed.failedAttempts : 0,
      lockedUntilMs: typeof parsed.lockedUntilMs === 'number' && parsed.lockedUntilMs >= 0 ? parsed.lockedUntilMs : 0,
    };
  } catch {
    return { failedAttempts: 0, lockedUntilMs: 0 };
  }
}

export function savePinLockout(userId: string, state: PinLockoutState): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${LOCKOUT_PREFIX}${userId}`, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function clearPinLockout(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(`${LOCKOUT_PREFIX}${userId}`);
  } catch {
    // Ignore storage errors
  }
}

export function loadPrivacySecurityPrefs(userId: string): PrivacySecurityPrefs {
  if (typeof window === 'undefined' || !userId) return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(`${PREFS_PREFIX}${userId}`);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PrivacySecurityPrefs>;
    const validMin: AutoLockMinutes[] = [0, 2, 5, 15];
    const autoLockMinutes = validMin.includes(parsed.autoLockMinutes as AutoLockMinutes)
      ? (parsed.autoLockMinutes as AutoLockMinutes)
      : DEFAULT_PREFS.autoLockMinutes;
    return {
      autoLockMinutes,
      maskOnTabHide: typeof parsed.maskOnTabHide === 'boolean' ? parsed.maskOnTabHide : DEFAULT_PREFS.maskOnTabHide,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrivacySecurityPrefs(userId: string, prefs: PrivacySecurityPrefs): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${PREFS_PREFIX}${userId}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function loadPrivacyMask(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MASK_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePrivacyMask(hidden: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MASK_KEY, hidden ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function loadPinRecord(userId: string): PinRecord | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${PIN_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinRecord>;
    if (typeof parsed.saltHex === 'string' && typeof parsed.hashHex === 'string') {
      return {
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        algo: parsed.algo === 'pbkdf2-sha256' || parsed.algo === 'sha256' ? parsed.algo : 'sha256',
        iterations: typeof parsed.iterations === 'number' ? parsed.iterations : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePinRecord(userId: string, record: PinRecord | null): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    if (!record) window.localStorage.removeItem(`${PIN_PREFIX}${userId}`);
    else window.localStorage.setItem(`${PIN_PREFIX}${userId}`, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

export function formatMaskedCurrency(
  amount: number,
  hidden: boolean,
  currency: string = 'VND',
): string {
  return hidden ? '*** đ' : formatCurrency(amount, currency);
}
