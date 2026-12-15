import {
  doesIdentityMatchBinding,
  isDesktopComputerDevice,
} from './deviceIdentity';
import { normalizePhoneNumber } from './merchantId';

export interface StoredPinConfig {
  enabled: boolean;
  salt: string;
  hash: string;
  dismissedAdvice?: boolean;
  linkedPhone?: string;
  boundDeviceId?: string | null;
  boundDeviceFingerprint?: string | null;
  updatedAt?: string;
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

async function hashPin(
  merchantId: string,
  salt: string,
  pin: string,
  role = 'owner'
): Promise<string> {
  const input = `warsha:pin:${role}:${merchantId}:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyConfigPinHash(
  merchantId: string,
  cfg: StoredPinConfig | null,
  pin: string,
  role: 'owner' | 'accountant'
): Promise<boolean> {
  if (!cfg || !cfg.enabled || !cfg.salt || !cfg.hash) return false;
  const candidate = await hashPin(merchantId, cfg.salt, pin, role);
  if (candidate === cfg.hash) return true;

  if (role === 'owner') {
    const legacyInput = `warsha:pin:${merchantId}:${cfg.salt}:${pin}`;
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(legacyInput);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const legacyHex = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      if (legacyHex === cfg.hash) return true;
    } else {
      let h1 = 0x811c9dc5;
      for (let i = 0; i < legacyInput.length; i++) {
        h1 ^= legacyInput.charCodeAt(i);
        h1 = Math.imul(h1, 0x01000193);
      }
      if (`fb_${(h1 >>> 0).toString(16).padStart(8, '0')}` === cfg.hash) return true;
    }
  }
  return false;
}

export function getOwnerPinConfig(merchantId: string | null): StoredPinConfig | null {
  if (!merchantId) return null;
  return readPinConfigByKey(pinStorageKey(merchantId));
}

export function applyRemoteOwnerPinConfig(
  merchantId: string,
  remote: StoredPinConfig
): void {
  const existing = readPinConfigByKey(pinStorageKey(merchantId));
  writePinConfigByKey(pinStorageKey(merchantId), {
    enabled: Boolean(remote.enabled && remote.salt && remote.hash),
    salt: remote.enabled ? remote.salt : '',
    hash: remote.enabled ? remote.hash : '',
    dismissedAdvice: existing?.dismissedAdvice ?? true,
    updatedAt: remote.updatedAt || new Date().toISOString(),
  });
}

export function getAccountantPinConfig(merchantId: string | null): StoredPinConfig | null {
  if (!merchantId) return null;
  return readPinConfigByKey(accountantPinStorageKey(merchantId));
}

export function applyRemoteAccountantPinConfig(
  merchantId: string,
  remote: StoredPinConfig
): void {
  writePinConfigByKey(accountantPinStorageKey(merchantId), {
    enabled: Boolean(remote.enabled && remote.salt && remote.hash),
    salt: remote.enabled ? remote.salt : '',
    hash: remote.enabled ? remote.hash : '',
    dismissedAdvice: true,
    linkedPhone: remote.linkedPhone ? normalizePhoneNumber(remote.linkedPhone) : '',
    boundDeviceId: remote.boundDeviceId || null,
    boundDeviceFingerprint: remote.boundDeviceFingerprint || null,
    updatedAt: remote.updatedAt || new Date().toISOString(),
  });
  if (!remote.enabled) {
    setSavedAccountantMode(merchantId, false);
  }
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
    updatedAt: existing?.updatedAt,
  });
}

export async function saveMerchantPin(merchantId: string, pin: string): Promise<StoredPinConfig> {
  const salt = generateSalt();
  const hash = await hashPin(merchantId, salt, pin, 'owner');
  const next: StoredPinConfig = {
    enabled: true,
    salt,
    hash,
    dismissedAdvice: true,
    updatedAt: new Date().toISOString(),
  };
  writePinConfigByKey(pinStorageKey(merchantId), next);
  return next;
}

export async function verifyMerchantPin(merchantId: string, pin: string): Promise<boolean> {
  const cfg = readPinConfigByKey(pinStorageKey(merchantId));
  return verifyConfigPinHash(merchantId, cfg, pin, 'owner');
}

export function disableMerchantPin(merchantId: string): StoredPinConfig {
  const key = pinStorageKey(merchantId);
  const existing = readPinConfigByKey(key);
  const next: StoredPinConfig = {
    enabled: false,
    salt: '',
    hash: '',
    dismissedAdvice: existing?.dismissedAdvice ?? true,
    updatedAt: new Date().toISOString(),
  };
  writePinConfigByKey(key, next);
  return next;
}

export function isAccountantPinEnabled(merchantId: string | null): boolean {
  if (!merchantId) return false;
  const cfg = readPinConfigByKey(accountantPinStorageKey(merchantId));
  return Boolean(cfg && cfg.enabled && cfg.hash && cfg.salt);
}

export async function saveAccountantPin(
  merchantId: string,
  pin: string,
  meta?: {
    linkedPhone?: string;
    boundDeviceId?: string | null;
    boundDeviceFingerprint?: string | null;
  }
): Promise<StoredPinConfig> {
  const existing = readPinConfigByKey(accountantPinStorageKey(merchantId));
  const salt = generateSalt();
  const hash = await hashPin(merchantId, salt, pin, 'accountant');
  const linkedPhone = meta?.linkedPhone
    ? normalizePhoneNumber(meta.linkedPhone)
    : existing?.linkedPhone || '';
  const boundDeviceId =
    meta && meta.boundDeviceId !== undefined
      ? meta.boundDeviceId
      : existing?.boundDeviceId ?? null;
  const boundDeviceFingerprint =
    meta && meta.boundDeviceFingerprint !== undefined
      ? meta.boundDeviceFingerprint
      : existing?.boundDeviceFingerprint ?? null;

  const next: StoredPinConfig = {
    enabled: true,
    salt,
    hash,
    dismissedAdvice: true,
    linkedPhone,
    boundDeviceId,
    boundDeviceFingerprint,
    updatedAt: new Date().toISOString(),
  };
  writePinConfigByKey(accountantPinStorageKey(merchantId), next);
  return next;
}

export function updateAccountantDeviceBinding(
  merchantId: string,
  boundDeviceId: string | null,
  boundDeviceFingerprint: string | null,
  linkedPhone?: string
): StoredPinConfig | null {
  const existing = readPinConfigByKey(accountantPinStorageKey(merchantId));
  if (!existing || !existing.enabled) return null;
  const next: StoredPinConfig = {
    ...existing,
    linkedPhone: linkedPhone ? normalizePhoneNumber(linkedPhone) : existing.linkedPhone || '',
    boundDeviceId,
    boundDeviceFingerprint,
    updatedAt: new Date().toISOString(),
  };
  writePinConfigByKey(accountantPinStorageKey(merchantId), next);
  return next;
}

export async function verifyAccountantPin(merchantId: string, pin: string): Promise<boolean> {
  const cfg = readPinConfigByKey(accountantPinStorageKey(merchantId));
  return verifyConfigPinHash(merchantId, cfg, pin, 'accountant');
}

export function disableAccountantPin(merchantId: string): StoredPinConfig {
  const next: StoredPinConfig = {
    enabled: false,
    salt: '',
    hash: '',
    dismissedAdvice: true,
    linkedPhone: '',
    boundDeviceId: null,
    boundDeviceFingerprint: null,
    updatedAt: new Date().toISOString(),
  };
  writePinConfigByKey(accountantPinStorageKey(merchantId), next);
  setSavedAccountantMode(merchantId, false);
  return next;
}

export function isAccountantDeviceAuthorized(
  merchantId: string | null,
  currentDeviceId: string,
  currentFingerprint: string | null | undefined,
  remoteConfig?: StoredPinConfig | null
): { allowed: boolean; needsBinding: boolean; reason?: string } {
  if (!isDesktopComputerDevice()) {
    return {
      allowed: false,
      needsBinding: false,
      reason: 'دخول المحاسب متاح فقط من جهاز الكمبيوتر المثبت فيه التطبيق',
    };
  }
  const cfg = remoteConfig ?? getAccountantPinConfig(merchantId);
  if (!cfg || !cfg.enabled) {
    return {
      allowed: false,
      needsBinding: false,
      reason: 'كود المحاسب غير مفعّل من صاحب الورشة',
    };
  }
  const hasBoundDevice = Boolean(cfg.boundDeviceId || cfg.boundDeviceFingerprint);
  if (!hasBoundDevice) {
    return {
      allowed: true,
      needsBinding: true,
    };
  }
  const matches = doesIdentityMatchBinding(
    cfg.boundDeviceId,
    cfg.boundDeviceFingerprint,
    currentDeviceId,
    currentFingerprint
  );
  if (!matches) {
    return {
      allowed: false,
      needsBinding: false,
      reason: 'دخول المحاسب مسموح فقط من جهاز الكمبيوتر المثبت فيه التطبيق',
    };
  }
  return {
    allowed: true,
    needsBinding: false,
  };
}

export function getSavedAccountantMode(merchantId: string | null): boolean {
  if (!merchantId) return false;
  if (!isDesktopComputerDevice()) return false;
  try {
    return localStorage.getItem(accountantModeStorageKey(merchantId)) === '1';
  } catch {
    return false;
  }
}

export function setSavedAccountantMode(merchantId: string, enabled: boolean): void {
  try {
    if (enabled && isDesktopComputerDevice()) {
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
  pin: string,
  options?: { allowAccountant?: boolean }
): Promise<'owner' | 'accountant' | 'accountant_device_blocked' | null> {
  if (await verifyMerchantPin(merchantId, pin)) {
    return 'owner';
  }
  if (await verifyAccountantPin(merchantId, pin)) {
    if (options?.allowAccountant === false) {
      return 'accountant_device_blocked';
    }
    return 'accountant';
  }
  return null;
}

