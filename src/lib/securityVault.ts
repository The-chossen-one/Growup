export const VAULT_PBKDF2_ITERATIONS = 150_000;
const AUDIT_LOG_PREFIX = 'novalife-security-audit:v1:';
const MAX_AUDIT_ENTRIES = 40;

export interface SecurityAuditEvent {
  id: string;
  at: string;
  type:
    | 'pin_set'
    | 'pin_removed'
    | 'pin_lockout'
    | 'pin_emergency_wipe'
    | 'mfa_enabled'
    | 'mfa_disabled'
    | 'mfa_verified'
    | 'password_changed'
    | 'global_signout'
    | 'webhook_created'
    | 'webhook_rotated'
    | 'webhook_toggled'
    | 'bank_sync_import';
  detail: string;
}

interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  iter: number;
  saltHex: string;
  ivHex: string;
  ctHex: string;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Dữ liệu mã hóa hex không hợp lệ.');
  }
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export function generateWebhookSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64Url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `nl_wh_${base64Url}`;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}

export async function encryptLocalJson(passphrase: string, data: unknown): Promise<string> {
  if (!passphrase) throw new Error('Thiếu khóa bảo vệ để mã hóa.');
  const salt = new Uint8Array(new ArrayBuffer(16));
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, VAULT_PBKDF2_ITERATIONS, 'encrypt');
  const plainBytes = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    iter: VAULT_PBKDF2_ITERATIONS,
    saltHex: bytesToHex(salt),
    ivHex: bytesToHex(iv),
    ctHex: bytesToHex(new Uint8Array(cipherBuf)),
  };
  return JSON.stringify(envelope);
}

export async function decryptLocalJson<T>(passphrase: string, envelopeJson: string): Promise<T> {
  if (!passphrase) throw new Error('Thiếu khóa bảo vệ để giải mã.');
  const parsed = JSON.parse(envelopeJson) as Partial<EncryptedEnvelope>;
  if (
    parsed.v !== 1 ||
    parsed.alg !== 'AES-256-GCM' ||
    typeof parsed.saltHex !== 'string' ||
    typeof parsed.ivHex !== 'string' ||
    typeof parsed.ctHex !== 'string'
  ) {
    throw new Error('Gói dữ liệu mã hóa không đúng định dạng AES-256-GCM.');
  }
  const iter =
    typeof parsed.iter === 'number' && parsed.iter >= 10_000 && parsed.iter <= 1_000_000
      ? parsed.iter
      : VAULT_PBKDF2_ITERATIONS;
  const salt = hexToBytes(parsed.saltHex);
  const iv = hexToBytes(parsed.ivHex);
  const ct = hexToBytes(parsed.ctHex);
  const key = await deriveAesKey(passphrase, salt, iter, 'decrypt');
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/nl_wh_[A-Za-z0-9\-_]{12,}/g, '<REDACTED>')
    .replace(/eyJ[A-Za-z0-9\-_]{16,}\.[A-Za-z0-9\-_]{10,}/g, '<REDACTED>')
    .replace(/\b[A-Fa-f0-9]{48,}\b/g, '<REDACTED>')
    .slice(0, 180);
}

export function loadSecurityAuditLogs(userId: string): SecurityAuditEvent[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${AUDIT_LOG_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SecurityAuditEvent[]) : [];
  } catch {
    return [];
  }
}

export function appendSecurityAuditLog(
  userId: string,
  type: SecurityAuditEvent['type'],
  detail: string,
): SecurityAuditEvent[] {
  if (typeof window === 'undefined' || !userId) return [];
  const next: SecurityAuditEvent = {
    id: `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    at: new Date().toISOString(),
    type,
    detail: redactSensitiveText(detail),
  };
  const merged = [next, ...loadSecurityAuditLogs(userId)].slice(0, MAX_AUDIT_ENTRIES);
  try {
    window.localStorage.setItem(`${AUDIT_LOG_PREFIX}${userId}`, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
  return merged;
}

export function clearSecurityAuditLogs(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(`${AUDIT_LOG_PREFIX}${userId}`);
  } catch {
    // Ignore storage errors
  }
}

function hasUnsafeSvgPayload(content: string): boolean {
  const lower = content.toLowerCase();
  return lower.includes('<script') || lower.includes('javascript:') || /\bon[a-z]+\s*=/.test(lower);
}

export function toSafeQrImageSrc(rawQr: string): string | null {
  const trimmed = (rawQr ?? '').trim();
  if (!trimmed || hasUnsafeSvgPayload(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:image/svg+xml')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return null;
    const header = trimmed.slice(0, commaIdx).toLowerCase();
    const payload = trimmed.slice(commaIdx + 1).trim();
    if (!payload) return null;
    if (header.includes(';base64')) {
      try {
        if (hasUnsafeSvgPayload(atob(payload))) return null;
      } catch {
        return null;
      }
      return trimmed;
    }
    const decoded = (() => {
      try {
        return decodeURIComponent(payload);
      } catch {
        return payload;
      }
    })();
    if (hasUnsafeSvgPayload(decoded)) return null;
    if (payload.toLowerCase().startsWith('<svg')) {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(payload)}`;
    }
    return trimmed;
  }
  if (lower.startsWith('<svg')) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }
  return null;
}
