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

function accountantPinStorageKey(merchantId: string): string {
  const safeMerchant = merchantId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return `warsha_v1_accountant_pin_${safeMerchant}`;
}

function accountantModeStorageKey(merchantId: string): string {
  const safeMerchant = merchantId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return `warsha_accountant_mode_${safeMerchant}`;
}

function readPinConfigByKey(storageKey: string): StoredPinConfig | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as StoredPinConfig;
  } catch {
    return null;
  }
}

function writePinConfigByKey(storageKey: string, config: StoredPinConfig): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(config));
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

async function hashPin(merchantId: string, salt: string, pin: string, role = 'owner'): Promise<string> {
  const input = `warsha:pin:${role}:${merchantId}:${salt}:${pin}`;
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
  const cfg = readPinConfigByKey(pinStorageKey(merchantId));
  return Boolean(cfg && cfg.enabled && cfg.hash && cfg.salt);
}

export function isPinAdviceDismissed(merchantId: string | null): boolean {
  if (!merchantId) return true;
  const cfg = readPinConfigByKey(pinStorageKey(merchantId));
  return Boolean(cfg?.dismissedAdvice);
}

export function dismissPinAdvice(merchantId: string): void {
  const key = pinStorageKey(merchantId);
  const existing = readPinConfigByKey(key);
  writePinConfigByKey(key, {
    enabled: Boolean(existing?.enabled),
    salt: existing?.salt ?? '',
    hash: existing?.hash ?? '',
    dismissedAdvice: true,
  });
}

export async function saveMerchantPin(merchantId: string, pin: string): Promise<void> {
  const salt = generateSalt();
  const hash = await hashPin(merchantId, salt, pin, 'owner');
  writePinConfigByKey(pinStorageKey(merchantId), {
    enabled: true,
    salt,
    hash,
    dismissedAdvice: true,
  });
}

export async function verifyMerchantPin(merchantId: string, pin: string): Promise<boolean> {
  const cfg = readPinConfigByKey(pinStorageKey(merchantId));
  if (!cfg || !cfg.enabled || !cfg.salt || !cfg.hash) return false;
  const candidateOwner = await hashPin(merchantId, cfg.salt, pin, 'owner');
  if (candidateOwner === cfg.hash) return true;
  // Backward compatibility with legacy pins hashed without explicit role prefix
  const legacyInput = `warsha:pin:${merchantId}:${cfg.salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(legacyInput);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const legacyHex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    if (legacyHex === cfg.hash) return true;
  } else {
    let h1 = 0x811c9dc5;
    for (let i = 0; i < legacyInput.length; i++) {
      h1 ^= legacyInput.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    if (`fb_${(h1 >>> 0).toString(16).padStart(8, '0')}` === cfg.hash) return true;
  }
  return false;
}

export function disableMerchantPin(merchantId: string): void {
  const key = pinStorageKey(merchantId);
  const existing = readPinConfigByKey(key);
  writePinConfigByKey(key, {
    enabled: false,
    salt: '',
    hash: '',
    dismissedAdvice: existing?.dismissedAdvice ?? true,
  });
}

export function isAccountantPinEnabled(merchantId: string | null): boolean {
  if (!merchantId) return false;
  const cfg = readPinConfigByKey(accountantPinStorageKey(merchantId));
  return Boolean(cfg && cfg.enabled && cfg.hash && cfg.salt);
}

export async function saveAccountantPin(merchantId: string, pin: string): Promise<void> {
  const salt = generateSalt();
  const hash = await hashPin(merchantId, salt, pin, 'accountant');
  writePinConfigByKey(accountantPinStorageKey(merchantId), {
    enabled: true,
    salt,
    hash,
    dismissedAdvice: true,
  });
}

export async function verifyAccountantPin(merchantId: string, pin: string): Promise<boolean> {
  const cfg = readPinConfigByKey(accountantPinStorageKey(merchantId));
  if (!cfg || !cfg.enabled || !cfg.salt || !cfg.hash) return false;
  const candidate = await hashPin(merchantId, cfg.salt, pin, 'accountant');
  return candidate === cfg.hash;
}

export function disableAccountantPin(merchantId: string): void {
  writePinConfigByKey(accountantPinStorageKey(merchantId), {
    enabled: false,
    salt: '',
    hash: '',
    dismissedAdvice: true,
  });
  setSavedAccountantMode(merchantId, false);
}

export function getSavedAccountantMode(merchantId: string | null): boolean {
  if (!merchantId) return false;
  try {
    return localStorage.getItem(accountantModeStorageKey(merchantId)) === '1';
  } catch {
    return false;
  }
}

export function setSavedAccountantMode(merchantId: string, enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(accountantModeStorageKey(merchantId), '1');
    } else {
      localStorage.removeItem(accountantModeStorageKey(merchantId));
    }
  } catch {
    // ignore storage errors
  }
}

export async function verifyUnlockPin(
  merchantId: string,
  pin: string
): Promise<'owner' | 'accountant' | null> {
  if (await verifyMerchantPin(merchantId, pin)) {
    return 'owner';
  }
  if (await verifyAccountantPin(merchantId, pin)) {
    return 'accountant';
  }
  return null;
}
