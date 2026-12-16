import { formatCurrency } from './finance';

export interface PinRecord {
  saltHex: string;
  hashHex: string;
}

const MASK_KEY = 'novalife-privacy-mask:v1';
const PIN_PREFIX = 'novalife-pin-lock:v1:';
const PIN_PATTERN = /^\d{4,6}$/;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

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

export async function createPinRecord(pin: string): Promise<PinRecord> {
  if (!isValidPinFormat(pin)) {
    throw new Error('Mã PIN phải gồm 4 đến 6 chữ số.');
  }
  const saltHex = generateSaltHex(16);
  const hashHex = await hashPinWithSalt(pin, saltHex);
  return { saltHex, hashHex };
}

export async function verifyPinRecord(pin: string, record: PinRecord): Promise<boolean> {
  if (!isValidPinFormat(pin) || !record.saltHex || !record.hashHex) return false;
  const candidate = await hashPinWithSalt(pin, record.saltHex);
  if (candidate.length !== record.hashHex.length) return false;
  // Constant-time string comparison
  let diff = 0;
  for (let i = 0; i < candidate.length; i += 1) {
    diff |= candidate.charCodeAt(i) ^ record.hashHex.charCodeAt(i);
  }
  return diff === 0;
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
      return { saltHex: parsed.saltHex, hashHex: parsed.hashHex };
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
