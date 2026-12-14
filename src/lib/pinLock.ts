interface StoredPinConfig {
  enabled: boolean;
  salt: string;
  hash: string;
  dismissedAdvice?: boolean;
}

function pinStorageKey(merchantId: string): string {
  const safeMerchant = merchantId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return `warsha_v1_pin_${safeMerchant}`;
}

function readPinConfig(merchantId: string): StoredPinConfig | null {
  try {
    const raw = localStorage.getItem(pinStorageKey(merchantId));
    if (!raw) return null;
    return JSON.parse(raw) as StoredPinConfig;
  } catch {
    return null;
  }
}

function writePinConfig(merchantId: string, config: StoredPinConfig): void {
  try {
    localStorage.setItem(pinStorageKey(merchantId), JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

async function hashPin(merchantId: string, salt: string, pin: string): Promise<string> {
  const input = `warsha:pin:${merchantId}:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback FNV-1a mix only if WebCrypto subtle is unavailable
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function isPinLockEnabled(merchantId: string | null): boolean {
  if (!merchantId) return false;
  const cfg = readPinConfig(merchantId);
  return Boolean(cfg && cfg.enabled && cfg.hash && cfg.salt);
}

export function isPinAdviceDismissed(merchantId: string | null): boolean {
  if (!merchantId) return true;
  const cfg = readPinConfig(merchantId);
  return Boolean(cfg?.dismissedAdvice);
}

export function dismissPinAdvice(merchantId: string): void {
  const existing = readPinConfig(merchantId);
  writePinConfig(merchantId, {
    enabled: Boolean(existing?.enabled),
    salt: existing?.salt ?? '',
    hash: existing?.hash ?? '',
    dismissedAdvice: true,
  });
}

export async function saveMerchantPin(merchantId: string, pin: string): Promise<void> {
  const salt = generateSalt();
  const hash = await hashPin(merchantId, salt, pin);
  writePinConfig(merchantId, {
    enabled: true,
    salt,
    hash,
    dismissedAdvice: true,
  });
}

export async function verifyMerchantPin(merchantId: string, pin: string): Promise<boolean> {
  const cfg = readPinConfig(merchantId);
  if (!cfg || !cfg.enabled || !cfg.salt || !cfg.hash) return false;
  const candidate = await hashPin(merchantId, cfg.salt, pin);
  return candidate === cfg.hash;
}

export function disableMerchantPin(merchantId: string): void {
  const existing = readPinConfig(merchantId);
  writePinConfig(merchantId, {
    enabled: false,
    salt: '',
    hash: '',
    dismissedAdvice: existing?.dismissedAdvice ?? true,
  });
}
