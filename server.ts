import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const IS_TSX = process.argv.some((arg) => arg.includes('tsx'));
const IS_PROD =
  process.env.NODE_ENV === 'production' || (!IS_TSX && fs.existsSync(DIST_INDEX));

const EXTRA_CORS_ORIGINS = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const ALLOWED_ORIGINS = new Set(
  [
    'https://warsha-abu.web.app',
    'https://warsha-abu.firebaseapp.com',
    process.env.APP_URL?.trim().replace(/\/+$/, ''),
    ...EXTRA_CORS_ORIGINS,
  ].filter((origin): origin is string => Boolean(origin))
);

// Ephemeral in-memory fallback for session signing if SESSION_SECRET is unset
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), '.workshop-data');
const STORE_PATH = path.resolve(DATA_DIR, 'workshop-store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path');
}

export type MerchantSubscriptionStatus = 'trial' | 'pending_payment' | 'active' | 'suspended';
export type PaidPlanDays = 90 | 180;
export type MerchantPlanDays = 15 | 30 | PaidPlanDays;

const TRIAL_DAYS = 15;
const TRIAL_DURATION_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;

const PAID_PLAN_PRICES: Record<PaidPlanDays, 3500 | 5000> = {
  90: 3500,
  180: 5000,
};

interface StoredMasterHash {
  hash: string;
  salt: string;
  updatedAt: string;
}

export interface MerchantAccountRecord {
  id: string;
  merchantId: string;
  ownerName: string;
  phoneNumber: string;
  shopName: string;
  businessType: string;
  deviceId: string | null;
  deviceFingerprint?: string | null;
  status: MerchantSubscriptionStatus;
  planDays: MerchantPlanDays;
  registeredAt: string;
  expiresAt: string;
  pendingPlan: PaidPlanDays | null;
  pendingAmount: 3500 | 5000 | null;
  paymentReportedAt: string | null;
  activatedAt: string | null;
  updatedAt: string;
}

export interface DeviceTrialLockRecord {
  deviceKey: string;
  deviceId: string | null;
  deviceFingerprint: string | null;
  merchantId: string;
  phoneNumber: string;
  shopName: string;
  trialStartedAt: string;
  trialExpiresAt: string;
  updatedAt: string;
}

interface StoreData {
  masterHash: StoredMasterHash | null;
  adminPhoneHash: StoredMasterHash | null;
  replacedEnvHashDigest: string | null;
  fallbackSalt: string | null;
  tokenVersion: number;
  merchants: MerchantAccountRecord[];
  deviceLocks: DeviceTrialLockRecord[];
}

function readStore(): StoreData {
  const empty: StoreData = {
    masterHash: null,
    adminPhoneHash: null,
    replacedEnvHashDigest: null,
    fallbackSalt: null,
    tokenVersion: 1,
    merchants: [],
    deviceLocks: [],
  };

  try {
    if (!fs.existsSync(STORE_PATH)) return empty;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      masterHash: parsed.masterHash ?? null,
      adminPhoneHash: parsed.adminPhoneHash ?? null,
      replacedEnvHashDigest: parsed.replacedEnvHashDigest ?? null,
      fallbackSalt: parsed.fallbackSalt ?? null,
      tokenVersion: typeof parsed.tokenVersion === 'number' ? parsed.tokenVersion : 1,
      merchants: Array.isArray(parsed.merchants) ? parsed.merchants : [],
      deviceLocks: Array.isArray(parsed.deviceLocks) ? parsed.deviceLocks : [],
    };
  } catch {
    return empty;
  }
}

function writeStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function cleanEnvSecret(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/[\uFEFF\u200B-\u200F\u202A-\u202E]/g, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getActivationSalt(store: StoreData): string {
  const envSalt = cleanEnvSecret(process.env.ACTIVATION_SALT);
  if (envSalt) return envSalt;
  if (store.fallbackSalt) return store.fallbackSalt;
  const generated = crypto.randomBytes(32).toString('hex');
  store.fallbackSalt = generated;
  writeStore(store);
  return generated;
}

function getEnvMasterHash(): string {
  return (
    cleanEnvSecret(process.env.MASTER_ADMIN_CODE) ||
    cleanEnvSecret(process.env.MASTER_ADMIN_CODE_HASH)
  );
}

function getEnvAdminPhone(): string {
  const raw = cleanEnvSecret(process.env.ADMIN_PHONE);
  if (!raw) return '';
  const normalized = normalizePhoneNumber(raw);
  return normalized.length >= 8 && normalized.length <= 15 ? normalized : '';
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hashMasterScrypt(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 64).toString('hex');
}

function hashAdminPhone(normalizedPhone: string, salt: string): string {
  return sha256Hex(`warsha-admin-phone:${salt}:${normalizedPhone}`);
}

function deriveMerchantId(phoneNumber: string): string {
  return sha256Hex(`warsha:workshop:${phoneNumber}`);
}

function safeHexEqual(hexA: string, hexB: string): boolean {
  const cleanA = hexA.trim().toLowerCase();
  const cleanB = hexB.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) {
    return false;
  }
  if (cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, 'hex'), Buffer.from(cleanB, 'hex'));
}

function safeDigestEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function normalizePhoneNumber(raw: string): string {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let digits = ascii.replace(/\D+/g, '');
  if (digits.startsWith('00967')) {
    digits = digits.slice(5);
  } else if (digits.startsWith('967') && digits.length > 9) {
    digits = digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length === 10) {
    digits = digits.slice(1);
  }
  return digits;
}

function isValidDeviceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(value.trim());
}

function findMatchingDeviceLock(
  store: StoreData,
  deviceId: string,
  deviceFingerprint: string | null
): DeviceTrialLockRecord | undefined {
  return store.deviceLocks.find((lock) => {
    if (lock.deviceKey && safeDigestEqual(lock.deviceKey, deviceId)) return true;
    if (lock.deviceId && safeDigestEqual(lock.deviceId, deviceId)) return true;
    if (deviceFingerprint) {
      if (lock.deviceKey && safeDigestEqual(lock.deviceKey, deviceFingerprint)) return true;
      if (lock.deviceFingerprint && safeDigestEqual(lock.deviceFingerprint, deviceFingerprint)) return true;
    }
    return false;
  });
}

function upsertDeviceLock(
  store: StoreData,
  merchant: MerchantAccountRecord,
  deviceId: string,
  deviceFingerprint: string | null
): void {
  const keysToBind = Array.from(
    new Set([deviceId, deviceFingerprint].filter((k): k is string => Boolean(k && isValidDeviceId(k))))
  );
  if (keysToBind.length === 0) return;

  const nowIso = new Date().toISOString();
  const regMs = Date.parse(merchant.registeredAt);
  const safeRegIso = Number.isFinite(regMs) ? new Date(regMs).toISOString() : nowIso;
  const maxTrialExpMs = (Number.isFinite(regMs) ? regMs : Date.now()) + TRIAL_DURATION_MS;
  const merchExpMs = Date.parse(merchant.expiresAt);
  const candidateTrialExpIso =
    merchant.status === 'active'
      ? new Date(maxTrialExpMs).toISOString()
      : Number.isFinite(merchExpMs)
        ? new Date(Math.min(merchExpMs, maxTrialExpMs)).toISOString()
        : new Date(maxTrialExpMs).toISOString();

  for (const key of keysToBind) {
    const existing = store.deviceLocks.find((l) => l.deviceKey === key);
    if (existing) {
      existing.deviceId = deviceId;
      existing.deviceFingerprint = deviceFingerprint ?? existing.deviceFingerprint ?? null;
      existing.merchantId = merchant.merchantId;
      existing.phoneNumber = merchant.phoneNumber;
      existing.shopName = merchant.shopName;
      existing.updatedAt = nowIso;
      // Preserve earliest trial window so trial can never be extended
      const existingExpMs = Date.parse(existing.trialExpiresAt);
      const candExpMs = Date.parse(candidateTrialExpIso);
      if (Number.isFinite(candExpMs) && (!Number.isFinite(existingExpMs) || candExpMs < existingExpMs)) {
        existing.trialExpiresAt = candidateTrialExpIso;
      }
    } else {
      store.deviceLocks.push({
        deviceKey: key,
        deviceId,
        deviceFingerprint,
        merchantId: merchant.merchantId,
        phoneNumber: merchant.phoneNumber,
        shopName: merchant.shopName,
        trialStartedAt: safeRegIso,
        trialExpiresAt: candidateTrialExpIso,
        updatedAt: nowIso,
      });
    }
  }
}

function doesMerchantMatchDevice(
  m: MerchantAccountRecord,
  deviceId: string,
  deviceFingerprint: string | null
): boolean {
  if (m.deviceId && safeDigestEqual(m.deviceId, deviceId)) return true;
  if (m.deviceFingerprint && safeDigestEqual(m.deviceFingerprint, deviceId)) return true;
  if (deviceFingerprint) {
    if (m.deviceFingerprint && safeDigestEqual(m.deviceFingerprint, deviceFingerprint)) return true;
    if (m.deviceId && safeDigestEqual(m.deviceId, deviceFingerprint)) return true;
  }
  return false;
}

function isMasterEnvActive(store: StoreData): boolean {
  const envHash = getEnvMasterHash();
  if (!envHash) return false;
  const envDigest = sha256Hex(envHash);
  return store.replacedEnvHashDigest !== envDigest;
}

function isMasterCodeConfigured(store: StoreData): boolean {
  return isMasterEnvActive(store) || store.masterHash !== null;
}

function isAdminPhoneConfigured(store: StoreData): boolean {
  return Boolean(getEnvAdminPhone()) || store.adminPhoneHash !== null;
}

function isMasterConfigured(store: StoreData): boolean {
  return isMasterCodeConfigured(store) && isAdminPhoneConfigured(store);
}

function canClaimAdminMaster(store: StoreData): boolean {
  return !isMasterCodeConfigured(store) && store.adminPhoneHash === null;
}

function verifyAdminPhone(submittedPhone: string, store: StoreData): boolean {
  const normalized = normalizePhoneNumber(submittedPhone);
  if (!normalized || normalized.length < 8 || normalized.length > 15) {
    return false;
  }

  const envPhone = getEnvAdminPhone();
  if (envPhone) {
    return safeDigestEqual(normalized, envPhone);
  }

  if (store.adminPhoneHash) {
    return safeHexEqual(
      hashAdminPhone(normalized, store.adminPhoneHash.salt),
      store.adminPhoneHash.hash
    );
  }

  return false;
}

function verifyMasterCode(submittedCode: string, store: StoreData): boolean {
  const trimmed = submittedCode.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (isMasterEnvActive(store)) {
    const rawEnvHash = getEnvMasterHash();
    const envSalt = cleanEnvSecret(process.env.ACTIVATION_SALT);
    const strippedHash = rawEnvHash.replace(/^(sha256|scrypt):/i, '');

    if (strippedHash.length === 128 && /^[0-9a-f]+$/i.test(strippedHash)) {
      if (safeHexEqual(hashMasterScrypt(lower, envSalt), strippedHash)) return true;
      if (envSalt && safeHexEqual(hashMasterScrypt(lower, ''), strippedHash)) return true;
      if (trimmed !== lower) {
        if (safeHexEqual(hashMasterScrypt(trimmed, envSalt), strippedHash)) return true;
        if (envSalt && safeHexEqual(hashMasterScrypt(trimmed, ''), strippedHash)) return true;
      }
      return false;
    }

    if (strippedHash.length === 64 && /^[0-9a-f]+$/i.test(strippedHash)) {
      const variants = trimmed !== lower ? [lower, trimmed] : [lower];
      for (const variant of variants) {
        const candidates = [
          sha256Hex(variant),
          sha256Hex(`${envSalt}:${variant}`),
          sha256Hex(`${variant}:${envSalt}`),
          sha256Hex(`${envSalt}${variant}`),
          sha256Hex(`${variant}${envSalt}`),
        ];
        for (const c of candidates) {
          if (safeHexEqual(c, strippedHash)) return true;
        }
      }
      return false;
    }

    return safeDigestEqual(lower, rawEnvHash.trim().toLowerCase());
  }

  if (store.masterHash) {
    if (safeHexEqual(hashMasterScrypt(lower, store.masterHash.salt), store.masterHash.hash)) {
      return true;
    }
    if (trimmed !== lower) {
      return safeHexEqual(hashMasterScrypt(trimmed, store.masterHash.salt), store.masterHash.hash);
    }
  }

  return false;
}

interface AdminTokenPayload {
  role: 'admin';
  iat: number;
  exp: number;
  v: number;
}

function signAdminToken(tokenVersion: number): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: AdminTokenPayload = {
    role: 'admin',
    iat: now,
    exp: now + 60 * 60 * 12,
    v: tokenVersion,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string, expectedVersion: number): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    return (
      parsed.role === 'admin' &&
      parsed.v === expectedVersion &&
      typeof parsed.exp === 'number' &&
      parsed.exp > now
    );
  } catch {
    return false;
  }
}

const attemptMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const existing = attemptMap.get(ip);
  if (!existing || existing.resetAt < now) {
    attemptMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    next();
    return;
  }
  if (existing.count >= 30) {
    res.status(429).json({
      ok: false,
      error: 'محاولات كثيرة، انتظر بضع دقائق وحاول مرة أخرى',
    });
    return;
  }
  existing.count += 1;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ ok: false, error: 'غير مصرح' });
    return;
  }
  const store = readStore();
  if (!verifyAdminToken(match[1].trim(), store.tokenVersion)) {
    res.status(401).json({ ok: false, error: 'انتهت جلسة الأدمن' });
    return;
  }
  next();
}

function toPublicMerchant(m: MerchantAccountRecord) {
  const expMs = new Date(m.expiresAt).getTime();
  const remainingMs = expMs - Date.now();
  const remainingDays = remainingMs > 0 ? Math.ceil(remainingMs / (1000 * 60 * 60 * 24)) : 0;
  return {
    id: m.id,
    merchantId: m.merchantId,
    ownerName: m.ownerName,
    phoneNumber: m.phoneNumber,
    shopName: m.shopName,
    businessType: m.businessType,
    deviceId: m.deviceId,
    deviceFingerprint: m.deviceFingerprint ?? null,
    status: m.status,
    planDays: m.planDays,
    registeredAt: m.registeredAt,
    expiresAt: m.expiresAt,
    remainingDays,
    pendingPlan: m.pendingPlan,
    pendingAmount: m.pendingAmount,
    paymentReportedAt: m.paymentReportedAt,
    activatedAt: m.activatedAt,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'warsha-repair', projectId: 'warsha-abu' });
  });

  // Admin status & login (for Admin Dashboard only)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const store = readStore();
    const configured = isMasterConfigured(store);
    res.json({
      masterConfigured: configured,
      canClaimMaster: canClaimAdminMaster(store),
    });
  });

  app.post('/api/admin/claim-master', checkRateLimit, (req: Request, res: Response) => {
    const store = readStore();
    if (!canClaimAdminMaster(store)) {
      res.status(403).json({ ok: false, error: 'بيانات الأدمن مفعّلة مسبقاً' });
      return;
    }

    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const normalizedPhone = normalizePhoneNumber(rawPhone);
    if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      res.status(400).json({
        ok: false,
        error: 'أدخل رقم تلفون أدمن صحيح (8 أرقام على الأقل)',
      });
      return;
    }

    const envPhone = getEnvAdminPhone();
    if (envPhone && !safeDigestEqual(normalizedPhone, envPhone)) {
      res.status(403).json({
        ok: false,
        error: 'رقم التلفون غير مطابق لرقم الأدمن المصرّح به',
      });
      return;
    }

    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (rawCode.length < 8 || rawCode.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'كلمة مرور الأدمن يجب أن تكون 8 أحرف أو أرقام على الأقل',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const salt = getActivationSalt(store);
    const normalizedCode = rawCode.toLowerCase();
    const hash = hashMasterScrypt(normalizedCode, salt);
    store.masterHash = {
      hash,
      salt,
      updatedAt: nowIso,
    };
    if (!envPhone) {
      store.adminPhoneHash = {
        hash: hashAdminPhone(normalizedPhone, salt),
        salt,
        updatedAt: nowIso,
      };
    }
    store.tokenVersion += 1;
    writeStore(store);

    const token = signAdminToken(store.tokenVersion);
    res.json({ ok: true, role: 'admin', token });
  });

  app.post('/api/admin/login', checkRateLimit, (req: Request, res: Response) => {
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const normalizedPhone = normalizePhoneNumber(rawPhone);

    if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      res.status(400).json({ ok: false, error: 'أدخل رقم تلفون الأدمن' });
      return;
    }
    if (!rawCode || rawCode.length > 128) {
      res.status(400).json({ ok: false, error: 'أدخل كلمة مرور الأدمن' });
      return;
    }

    const store = readStore();
    if (!isMasterConfigured(store)) {
      res.status(401).json({
        ok: false,
        error: canClaimAdminMaster(store)
          ? 'يرجى إعداد بيانات الأدمن لأول مرة'
          : 'بيانات الأدمن غير مكتملة في إعدادات الخادم',
      });
      return;
    }

    const phoneOk = verifyAdminPhone(normalizedPhone, store);
    const codeOk = verifyMasterCode(rawCode, store);
    if (!phoneOk || !codeOk) {
      res.status(401).json({ ok: false, error: 'رقم التلفون أو كلمة مرور الأدمن غير صحيحة' });
      return;
    }

    const token = signAdminToken(store.tokenVersion);
    res.json({ ok: true, role: 'admin', token });
  });

  // Merchant Registration: Name, Phone, Shop Name, Business Type -> 15-day silent trial (one trial per device)
  app.post('/api/merchants/register', checkRateLimit, (req: Request, res: Response) => {
    const ownerName =
      typeof req.body?.ownerName === 'string' ? req.body.ownerName.trim().slice(0, 100) : '';
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const shopName =
      typeof req.body?.shopName === 'string' ? req.body.shopName.trim().slice(0, 100) : '';
    const businessType =
      typeof req.body?.businessType === 'string' ? req.body.businessType.trim().slice(0, 60) : '';
    const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const rawFingerprint =
      typeof req.body?.deviceFingerprint === 'string' ? req.body.deviceFingerprint.trim() : '';
    const deviceFingerprint = isValidDeviceId(rawFingerprint) ? rawFingerprint : null;

    if (!ownerName) {
      res.status(400).json({ ok: false, error: 'أدخل اسمك' });
      return;
    }
    const normalizedPhone = normalizePhoneNumber(rawPhone);
    if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      res.status(400).json({ ok: false, error: 'أدخل رقم موبايل صحيح (8 أرقام على الأقل)' });
      return;
    }
    if (!shopName) {
      res.status(400).json({ ok: false, error: 'أدخل اسم الورشة' });
      return;
    }
    if (!businessType) {
      res.status(400).json({ ok: false, error: 'اختر تخصص الورشة' });
      return;
    }
    if (!isValidDeviceId(rawDeviceId)) {
      res.status(400).json({ ok: false, error: 'تعذر المتابعة، أعد المحاولة' });
      return;
    }

    const store = readStore();
    const canonicalMerchantId = deriveMerchantId(normalizedPhone);

    // Check if phone is already registered (never resets trial/subscription)
    const existingByPhone = store.merchants.find(
      (m) => normalizePhoneNumber(m.phoneNumber) === normalizedPhone
    );
    if (existingByPhone) {
      existingByPhone.merchantId = canonicalMerchantId;
      existingByPhone.deviceId = rawDeviceId;
      if (deviceFingerprint) {
        existingByPhone.deviceFingerprint = deviceFingerprint;
      }
      existingByPhone.ownerName = ownerName;
      existingByPhone.shopName = shopName;
      existingByPhone.businessType = businessType;
      existingByPhone.updatedAt = new Date().toISOString();
      upsertDeviceLock(store, existingByPhone, rawDeviceId, deviceFingerprint);
      writeStore(store);

      res.json({
        ok: true,
        merchant: toPublicMerchant(existingByPhone),
      });
      return;
    }

    // Prevent resetting trial on the same device even after clearing cache or entering new phone/details
    const existingByDevice = store.merchants.find((m) =>
      doesMerchantMatchDevice(m, rawDeviceId, deviceFingerprint)
    );
    const existingLock = findMatchingDeviceLock(store, rawDeviceId, deviceFingerprint);

    if (existingByDevice || existingLock) {
      const linkedMerchant =
        existingByDevice ||
        store.merchants.find((m) => existingLock && m.merchantId === existingLock.merchantId);

      const lockExpiresAt = existingLock?.trialExpiresAt || linkedMerchant?.expiresAt || new Date(0).toISOString();
      const lockExpired = Date.parse(lockExpiresAt) <= Date.now();
      const linkedActive =
        linkedMerchant &&
        linkedMerchant.status === 'active' &&
        Date.parse(linkedMerchant.expiresAt) > Date.now();

      if (lockExpired && !linkedActive) {
        const lockedSummary = linkedMerchant
          ? toPublicMerchant(linkedMerchant)
          : {
              merchantId: existingLock?.merchantId || canonicalMerchantId,
              ownerName,
              phoneNumber: existingLock?.phoneNumber || normalizedPhone,
              shopName: existingLock?.shopName || shopName,
              businessType,
              deviceId: rawDeviceId,
              deviceFingerprint,
              status: 'trial' as const,
              planDays: TRIAL_DAYS as MerchantPlanDays,
              registeredAt: existingLock?.trialStartedAt || new Date().toISOString(),
              expiresAt: lockExpiresAt,
              remainingDays: 0,
              pendingPlan: null,
              pendingAmount: null,
              paymentReportedAt: null,
              activatedAt: null,
            };

        res.status(403).json({
          ok: false,
          trialExpired: true,
          lockedMerchant: lockedSummary,
          error: 'نسعد باشتراكك .. للتواصل عبر الواتس 773143897 - أ. نبيل الزريقي',
        });
        return;
      }

      res.status(403).json({
        ok: false,
        deviceAlreadyRegistered: true,
        error: 'هذا الجهاز مسجل مسبقاً، يرجى الدخول برقم الموبايل المسجل سابقاً',
      });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + TRIAL_DURATION_MS).toISOString();

    const record: MerchantAccountRecord = {
      id: `m_${crypto.randomBytes(6).toString('hex')}`,
      merchantId: canonicalMerchantId,
      ownerName,
      phoneNumber: normalizedPhone,
      shopName,
      businessType,
      deviceId: rawDeviceId,
      deviceFingerprint,
      status: 'trial',
      planDays: TRIAL_DAYS,
      registeredAt: nowIso,
      expiresAt,
      pendingPlan: null,
      pendingAmount: null,
      paymentReportedAt: null,
      activatedAt: null,
      updatedAt: nowIso,
    };

    store.merchants.unshift(record);
    upsertDeviceLock(store, record, rawDeviceId, deviceFingerprint);
    writeStore(store);

    res.json({
      ok: true,
      merchant: toPublicMerchant(record),
    });
  });

  // Phone-only login for returning merchants (restores same merchantId & subscription)
  app.post('/api/merchants/login', checkRateLimit, (req: Request, res: Response) => {
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const rawFingerprint =
      typeof req.body?.deviceFingerprint === 'string' ? req.body.deviceFingerprint.trim() : '';
    const deviceFingerprint = isValidDeviceId(rawFingerprint) ? rawFingerprint : null;

    const normalizedPhone = normalizePhoneNumber(rawPhone);
    if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      res.status(400).json({ ok: false, error: 'أدخل رقم موبايل صحيح (8 أرقام على الأقل)' });
      return;
    }
    if (!isValidDeviceId(rawDeviceId)) {
      res.status(400).json({ ok: false, error: 'تعذر المتابعة، أعد المحاولة' });
      return;
    }

    const store = readStore();
    const existingByPhone = store.merchants.find(
      (m) => normalizePhoneNumber(m.phoneNumber) === normalizedPhone
    );
    if (!existingByPhone) {
      res.status(404).json({
        ok: false,
        notFound: true,
        error: 'هذا الرقم غير مسجل بعد، سجّل بيانات ورشتك أولاً',
      });
      return;
    }

    existingByPhone.merchantId = deriveMerchantId(normalizedPhone);
    existingByPhone.deviceId = rawDeviceId;
    if (deviceFingerprint) {
      existingByPhone.deviceFingerprint = deviceFingerprint;
    }
    existingByPhone.updatedAt = new Date().toISOString();
    upsertDeviceLock(store, existingByPhone, rawDeviceId, deviceFingerprint);
    writeStore(store);

    res.json({
      ok: true,
      merchant: toPublicMerchant(existingByPhone),
    });
  });

  // Poll/verify current merchant subscription state
  app.get('/api/merchants/status', (req: Request, res: Response) => {
    const merchantId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : '';
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    const rawFingerprint =
      typeof req.query.deviceFingerprint === 'string' ? req.query.deviceFingerprint.trim() : '';
    const deviceFingerprint = isValidDeviceId(rawFingerprint) ? rawFingerprint : null;

    if (!merchantId || !/^[a-zA-Z0-9_-]{32,128}$/.test(merchantId)) {
      res.status(400).json({ ok: false, error: 'بيانات غير صالحة' });
      return;
    }

    const store = readStore();
    const merchant = store.merchants.find((m) => m.merchantId === merchantId);
    if (!merchant) {
      res.status(404).json({ ok: false, notFound: true });
      return;
    }

    if (merchant.deviceId) {
      const validId = isValidDeviceId(deviceId) && doesMerchantMatchDevice(merchant, deviceId, deviceFingerprint);
      if (!validId) {
        res.status(403).json({ ok: false, deviceMismatch: true, error: 'هذا الحساب مرتبط بجهاز آخر' });
        return;
      }
      if (isValidDeviceId(deviceId) && merchant.deviceId !== deviceId) {
        merchant.deviceId = deviceId;
      }
      if (deviceFingerprint && !merchant.deviceFingerprint) {
        merchant.deviceFingerprint = deviceFingerprint;
      }
      upsertDeviceLock(store, merchant, merchant.deviceId, merchant.deviceFingerprint ?? deviceFingerprint);
      writeStore(store);
    }

    res.json({
      ok: true,
      merchant: toPublicMerchant(merchant),
    });
  });

  // Restore merchant state & device lock if ephemeral server restarted
  app.post('/api/merchants/sync-record', checkRateLimit, (req: Request, res: Response) => {
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const merchantId = typeof req.body?.merchantId === 'string' ? req.body.merchantId.trim() : '';
    const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const rawFingerprint =
      typeof req.body?.deviceFingerprint === 'string' ? req.body.deviceFingerprint.trim() : '';
    const deviceFingerprint = isValidDeviceId(rawFingerprint) ? rawFingerprint : null;
    const normalizedPhone = normalizePhoneNumber(rawPhone);

    if (!normalizedPhone || !merchantId || !isValidDeviceId(rawDeviceId)) {
      res.status(400).json({ ok: false, error: 'بيانات غير مكتملة' });
      return;
    }

    const canonicalMerchantId = deriveMerchantId(normalizedPhone);
    if (merchantId !== canonicalMerchantId) {
      res.status(403).json({ ok: false, error: 'بيانات غير متطابقة' });
      return;
    }

    const store = readStore();
    const existing = store.merchants.find(
      (m) => m.merchantId === canonicalMerchantId || normalizePhoneNumber(m.phoneNumber) === normalizedPhone
    );
    if (existing) {
      if (deviceFingerprint && !existing.deviceFingerprint) {
        existing.deviceFingerprint = deviceFingerprint;
      }
      upsertDeviceLock(store, existing, existing.deviceId || rawDeviceId, existing.deviceFingerprint ?? deviceFingerprint);
      writeStore(store);
      res.json({ ok: true, merchant: toPublicMerchant(existing) });
      return;
    }

    const ownerName =
      typeof req.body?.ownerName === 'string' ? req.body.ownerName.trim().slice(0, 100) : 'فني';
    const shopName =
      typeof req.body?.shopName === 'string' ? req.body.shopName.trim().slice(0, 100) : 'ورشة الإصلاح';
    const businessType =
      typeof req.body?.businessType === 'string'
        ? req.body.businessType.trim().slice(0, 60)
        : 'صيانة عامة';

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const regParsed = Date.parse(typeof req.body?.registeredAt === 'string' ? req.body.registeredAt : '');
    const registeredMs = Number.isFinite(regParsed) && regParsed <= nowMs ? regParsed : nowMs;
    const maxTrialExpMs = registeredMs + TRIAL_DURATION_MS;
    const expParsed = Date.parse(typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : '');
    let safeExpiresMs = Number.isFinite(expParsed)
      ? Math.min(expParsed, maxTrialExpMs)
      : maxTrialExpMs;

    const existingLock = findMatchingDeviceLock(store, rawDeviceId, deviceFingerprint);
    if (existingLock) {
      const lockExpMs = Date.parse(existingLock.trialExpiresAt);
      if (Number.isFinite(lockExpMs)) {
        safeExpiresMs = Math.min(safeExpiresMs, lockExpMs);
      }
    }

    const rawPendingPlan = Number(req.body?.pendingPlan);
    const pendingPlan: PaidPlanDays | null =
      rawPendingPlan === 90 ? 90 : rawPendingPlan === 180 ? 180 : null;
    const wantsPending = req.body?.status === 'pending_payment' && pendingPlan !== null;

    const record: MerchantAccountRecord = {
      id: `m_${crypto.randomBytes(6).toString('hex')}`,
      merchantId: canonicalMerchantId,
      ownerName: ownerName || 'فني',
      phoneNumber: normalizedPhone,
      shopName: shopName || 'ورشة الإصلاح',
      businessType: businessType || 'صيانة عامة',
      deviceId: rawDeviceId,
      deviceFingerprint,
      status: wantsPending ? 'pending_payment' : 'trial',
      planDays: TRIAL_DAYS,
      registeredAt: new Date(registeredMs).toISOString(),
      expiresAt: new Date(safeExpiresMs).toISOString(),
      pendingPlan: wantsPending ? pendingPlan : null,
      pendingAmount: wantsPending && pendingPlan ? PAID_PLAN_PRICES[pendingPlan] : null,
      paymentReportedAt:
        wantsPending && typeof req.body?.paymentReportedAt === 'string'
          ? req.body.paymentReportedAt
          : wantsPending
            ? nowIso
            : null,
      activatedAt: null,
      updatedAt: nowIso,
    };

    store.merchants.unshift(record);
    upsertDeviceLock(store, record, rawDeviceId, deviceFingerprint);
    writeStore(store);

    res.json({ ok: true, merchant: toPublicMerchant(record) });
  });

  // Merchant clicks "لقد قمت بالدفع" (Jeeb wallet 773143897, no receipt upload required)
  app.post('/api/merchants/mark-paid', checkRateLimit, (req: Request, res: Response) => {
    const merchantId = typeof req.body?.merchantId === 'string' ? req.body.merchantId.trim() : '';
    const rawPhone =
      typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim().slice(0, 30) : '';
    const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const rawFingerprint =
      typeof req.body?.deviceFingerprint === 'string' ? req.body.deviceFingerprint.trim() : '';
    const deviceFingerprint = isValidDeviceId(rawFingerprint) ? rawFingerprint : null;
    const rawPlan = Number(req.body?.plan);
    const plan: PaidPlanDays | null = rawPlan === 90 ? 90 : rawPlan === 180 ? 180 : null;

    if (!plan) {
      res.status(400).json({ ok: false, error: 'اختر باقة 90 يوم أو 180 يوم' });
      return;
    }
    const normalizedPhone = normalizePhoneNumber(rawPhone);
    if (!merchantId || !normalizedPhone || !isValidDeviceId(rawDeviceId)) {
      res.status(400).json({ ok: false, error: 'بيانات الورشة غير مكتملة' });
      return;
    }

    const store = readStore();
    const canonicalMerchantId = deriveMerchantId(normalizedPhone);
    let merchant = store.merchants.find(
      (m) => m.merchantId === merchantId || normalizePhoneNumber(m.phoneNumber) === normalizedPhone
    );

    if (!merchant) {
      const ownerName =
        typeof req.body?.ownerName === 'string' ? req.body.ownerName.trim().slice(0, 100) : 'فني';
      const shopName =
        typeof req.body?.shopName === 'string' ? req.body.shopName.trim().slice(0, 100) : 'ورشة الإصلاح';
      const businessType =
        typeof req.body?.businessType === 'string'
          ? req.body.businessType.trim().slice(0, 60)
          : 'صيانة عامة';
      const nowIso = new Date().toISOString();
      merchant = {
        id: `m_${crypto.randomBytes(6).toString('hex')}`,
        merchantId: canonicalMerchantId,
        ownerName: ownerName || 'فني',
        phoneNumber: normalizedPhone,
        shopName: shopName || 'ورشة الإصلاح',
        businessType: businessType || 'صيانة عامة',
        deviceId: rawDeviceId,
        deviceFingerprint,
        status: 'pending_payment',
        planDays: TRIAL_DAYS,
        registeredAt: typeof req.body?.registeredAt === 'string' ? req.body.registeredAt : nowIso,
        expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : nowIso,
        pendingPlan: plan,
        pendingAmount: PAID_PLAN_PRICES[plan],
        paymentReportedAt: nowIso,
        activatedAt: null,
        updatedAt: nowIso,
      };
      store.merchants.unshift(merchant);
    } else {
      if (normalizePhoneNumber(merchant.phoneNumber) !== normalizedPhone) {
        res.status(403).json({ ok: false, error: 'رقم الموبايل غير مطابق للحساب' });
        return;
      }
      if (merchant.deviceId && !doesMerchantMatchDevice(merchant, rawDeviceId, deviceFingerprint)) {
        res.status(403).json({ ok: false, error: 'هذا الحساب مرتبط بجهاز آخر' });
        return;
      }
      const nowIso = new Date().toISOString();
      merchant.status = 'pending_payment';
      merchant.pendingPlan = plan;
      merchant.pendingAmount = PAID_PLAN_PRICES[plan];
      merchant.paymentReportedAt = nowIso;
      if (deviceFingerprint) {
        merchant.deviceFingerprint = deviceFingerprint;
      }
      merchant.updatedAt = nowIso;
    }

    upsertDeviceLock(store, merchant, rawDeviceId, merchant.deviceFingerprint ?? deviceFingerprint);
    writeStore(store);

    res.json({
      ok: true,
      merchant: toPublicMerchant(merchant),
    });
  });

  // Admin: list all merchants sorted by pending_payment first
  app.get('/api/admin/merchants', requireAdmin, (_req: Request, res: Response) => {
    const store = readStore();
    const orderWeight: Record<MerchantSubscriptionStatus, number> = {
      pending_payment: 0,
      trial: 1,
      active: 2,
      suspended: 3,
    };
    const merchants = [...store.merchants]
      .sort((a, b) => {
        const wa = orderWeight[a.status] ?? 9;
        const wb = orderWeight[b.status] ?? 9;
        if (wa !== wb) return wa - wb;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      })
      .map(toPublicMerchant);

    res.json({ ok: true, merchants });
  });

  // Admin: confirm payment after checking SMS -> activate 90 days or 180 days
  app.post('/api/admin/merchants/:id/confirm-payment', requireAdmin, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const rawPlan = Number(req.body?.plan);
    const plan: PaidPlanDays | null = rawPlan === 90 ? 90 : rawPlan === 180 ? 180 : null;
    if (!plan) {
      res.status(400).json({ ok: false, error: 'اختر 90 يوم أو 180 يوم' });
      return;
    }

    const store = readStore();
    const merchant = store.merchants.find((m) => m.id === id);
    if (!merchant) {
      res.status(404).json({ ok: false, error: 'الورشة غير موجودة' });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const currentExpMs = new Date(merchant.expiresAt).getTime();
    // If renewing early while still active/trial, stack days onto remaining time; otherwise start from now
    const baseMs = Number.isFinite(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
    const nextExpiresAt = new Date(baseMs + plan * 24 * 60 * 60 * 1000).toISOString();

    merchant.status = 'active';
    merchant.planDays = plan;
    merchant.activatedAt = nowIso;
    merchant.expiresAt = nextExpiresAt;
    merchant.pendingPlan = null;
    merchant.pendingAmount = null;
    merchant.updatedAt = nowIso;
    writeStore(store);

    res.json({ ok: true, merchant: toPublicMerchant(merchant) });
  });

  // Admin: toggle suspend/restore on a merchant
  app.patch('/api/admin/merchants/:id/toggle', requireAdmin, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const store = readStore();
    const merchant = store.merchants.find((m) => m.id === id);
    if (!merchant) {
      res.status(404).json({ ok: false, error: 'الورشة غير موجودة' });
      return;
    }

    if (merchant.status === 'suspended') {
      merchant.status = merchant.activatedAt ? 'active' : 'trial';
    } else {
      merchant.status = 'suspended';
    }
    merchant.updatedAt = new Date().toISOString();
    writeStore(store);

    res.json({ ok: true, merchant: toPublicMerchant(merchant) });
  });

  // Admin: unlink bound deviceId & fingerprint (e.g., lost phone recovery)
  app.post('/api/admin/merchants/:id/reset-device', requireAdmin, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const store = readStore();
    const merchant = store.merchants.find((m) => m.id === id);
    if (!merchant) {
      res.status(404).json({ ok: false, error: 'الورشة غير موجودة' });
      return;
    }

    merchant.deviceId = null;
    merchant.deviceFingerprint = null;
    merchant.updatedAt = new Date().toISOString();
    writeStore(store);

    res.json({ ok: true, merchant: toPublicMerchant(merchant) });
  });

  // Admin: change Admin Code from inside Admin Dashboard
  app.post('/api/admin/change-master-code', requireAdmin, (req: Request, res: Response) => {
    const currentCode =
      typeof req.body?.currentCode === 'string' ? req.body.currentCode.trim() : '';
    const newCode = typeof req.body?.newCode === 'string' ? req.body.newCode.trim() : '';

    if (!currentCode || !newCode) {
      res.status(400).json({ ok: false, error: 'أدخل الكود الحالي والكود الجديد' });
      return;
    }
    if (newCode.length < 8 || newCode.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'كود الأدمن الجديد يجب أن يكون 8 أحرف أو أرقام على الأقل',
      });
      return;
    }

    const store = readStore();
    if (!verifyMasterCode(currentCode, store)) {
      res.status(401).json({ ok: false, error: 'كود الأدمن الحالي غير صحيح' });
      return;
    }

    const envHash = getEnvMasterHash();
    if (envHash) {
      store.replacedEnvHashDigest = sha256Hex(envHash);
    }

    const salt = getActivationSalt(store);
    const newHash = hashMasterScrypt(newCode.toLowerCase(), salt);
    store.masterHash = {
      hash: newHash,
      salt,
      updatedAt: new Date().toISOString(),
    };
    store.tokenVersion += 1;
    writeStore(store);

    const newToken = signAdminToken(store.tokenVersion);
    res.json({ ok: true, newToken });
  });

  if (IS_PROD && fs.existsSync(DIST_INDEX)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(DIST_INDEX);
    });
  } else if (IS_PROD) {
    app.get('/', (_req: Request, res: Response) => {
      res.json({ ok: true, service: 'warsha-repair-backend', projectId: 'warsha-abu' });
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Warsha repair server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
