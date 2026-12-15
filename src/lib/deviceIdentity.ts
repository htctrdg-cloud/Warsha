import { sha256Hex, sha256HexSync } from './merchantId';

const DEVICE_STORAGE_KEY = 'warsha_v1_device_id';
const DEVICE_COOKIE_KEY = 'warsha_did';
const IDB_NAME = 'warsha_device_meta';
const IDB_STORE = 'meta';
const IDB_KEY = 'deviceId';

const VALID_DEVICE_ID_RE = /^[a-zA-Z0-9_-]{16,128}$/;

let cachedFingerprint: string | null = null;

function isValidKey(value: string | null | undefined): value is string {
  return typeof value === 'string' && VALID_DEVICE_ID_RE.test(value.trim());
}

function readCookieDeviceId(): string | null {
  try {
    if (typeof document === 'undefined') return null;
    const match = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${DEVICE_COOKIE_KEY}=`));
    if (!match) return null;
    const val = decodeURIComponent(match.slice(DEVICE_COOKIE_KEY.length + 1)).trim();
    return isValidKey(val) ? val : null;
  } catch {
    return null;
  }
}

function writeCookieDeviceId(value: string): void {
  try {
    if (typeof document === 'undefined') return;
    document.cookie = `${DEVICE_COOKIE_KEY}=${encodeURIComponent(value)}; max-age=315360000; path=/; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
}

function readIdbDeviceId(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, 'readonly');
          const store = tx.objectStore(IDB_STORE);
          const getReq = store.get(IDB_KEY);
          getReq.onsuccess = () => {
            const val = typeof getReq.result === 'string' ? getReq.result.trim() : null;
            db.close();
            resolve(isValidKey(val) ? val : null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeIdbDeviceId(value: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve();
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(value, IDB_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function getCanvasSignature(): string {
  try {
    if (typeof document === 'undefined') return 'no-dom';
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-2d';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0B7449';
    ctx.fillRect(10, 8, 90, 26);
    ctx.fillStyle = '#F7C948';
    ctx.fillText('warsha-device-sig', 14, 14);
    ctx.strokeStyle = '#1A7F4B';
    ctx.beginPath();
    ctx.arc(160, 30, 18, 0, Math.PI * 1.5);
    ctx.stroke();
    return sha256HexSync(canvas.toDataURL()).slice(0, 24);
  } catch {
    return 'canvas-err';
  }
}

function getWebglSignature(): string {
  try {
    if (typeof document === 'undefined') return 'no-dom';
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const vendor = String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? '');
      const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '');
      return `${vendor}|${renderer}`;
    }
    const vendor = String(gl.getParameter(gl.VENDOR) ?? '');
    const renderer = String(gl.getParameter(gl.RENDERER) ?? '');
    return `${vendor}|${renderer}`;
  } catch {
    return 'webgl-err';
  }
}

export async function getStableDeviceFingerprint(): Promise<string> {
  if (cachedFingerprint) return cachedFingerprint;

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const scr = typeof screen !== 'undefined' ? screen : undefined;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tz = '';
  }

  const navWithMem = nav as (Navigator & { deviceMemory?: number }) | undefined;
  const signals = [
    nav?.userAgent ?? '',
    nav?.platform ?? '',
    nav?.language ?? '',
    Array.isArray(nav?.languages) ? nav.languages.join(',') : '',
    tz,
    `${scr?.width ?? 0}x${scr?.height ?? 0}x${scr?.colorDepth ?? 0}`,
    String(dpr),
    String(nav?.hardwareConcurrency ?? 0),
    String(navWithMem?.deviceMemory ?? 0),
    String(nav?.maxTouchPoints ?? 0),
    getCanvasSignature(),
    getWebglSignature(),
  ].join('||');

  const hash = await sha256Hex(`warsha:fp:${signals}`);
  cachedFingerprint = `fp_${hash.slice(0, 40)}`;
  return cachedFingerprint;
}

export function getSyncDeviceId(): string {
  try {
    const lsVal = localStorage.getItem(DEVICE_STORAGE_KEY)?.trim();
    if (isValidKey(lsVal)) {
      writeCookieDeviceId(lsVal);
      return lsVal;
    }
    const cookieVal = readCookieDeviceId();
    if (isValidKey(cookieVal)) {
      localStorage.setItem(DEVICE_STORAGE_KEY, cookieVal);
      return cookieVal;
    }
    let generated = '';
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      generated = `dev_${crypto.randomUUID().replace(/-/g, '')}`;
    } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      generated = `dev_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    } else {
      generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    }
    localStorage.setItem(DEVICE_STORAGE_KEY, generated);
    writeCookieDeviceId(generated);
    void writeIdbDeviceId(generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
  }
}

export async function resolveDeviceIdentity(): Promise<{
  deviceId: string;
  deviceFingerprint: string;
}> {
  const deviceFingerprint = await getStableDeviceFingerprint();
  let storedId: string | null = null;

  try {
    const lsVal = localStorage.getItem(DEVICE_STORAGE_KEY)?.trim();
    if (isValidKey(lsVal)) {
      storedId = lsVal;
    }
  } catch {
    // ignore
  }

  if (!storedId) {
    storedId = readCookieDeviceId();
  }

  if (!storedId) {
    storedId = await readIdbDeviceId();
  }

  const resolvedId = isValidKey(storedId) ? storedId : deviceFingerprint;

  try {
    localStorage.setItem(DEVICE_STORAGE_KEY, resolvedId);
  } catch {
    // ignore
  }
  writeCookieDeviceId(resolvedId);
  await writeIdbDeviceId(resolvedId);

  return {
    deviceId: resolvedId,
    deviceFingerprint,
  };
}

export function isDesktopComputerDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = (navigator.userAgent || '').toLowerCase();
  const platform = (navigator.platform || '').toLowerCase();
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  // Reject phones, tablets, Android, iPhone, iPad, iPod, and mobile UAs
  if (
    /android|iphone|ipad|ipod|mobile|tablet|webos|blackberry|iemobile|opera mini|windows phone/i.test(
      ua
    )
  ) {
    return false;
  }

  // Reject iPadOS pretending to be Macintosh desktop Safari (has touch points > 1)
  if (/macintosh|mac os x/i.test(ua) && maxTouchPoints > 1) {
    return false;
  }

  // Require an explicit desktop OS signature
  return (
    /windows nt|win32|win64|macintosh|mac os x|cros|x11|linux/i.test(ua) ||
    /win|mac|linux|cros|x11/i.test(platform)
  );
}

export function doesIdentityMatchBinding(
  boundDeviceId: string | null | undefined,
  boundFingerprint: string | null | undefined,
  currentDeviceId: string,
  currentFingerprint: string | null | undefined
): boolean {
  const bId = (boundDeviceId || '').trim();
  const bFp = (boundFingerprint || '').trim();
  const cId = (currentDeviceId || '').trim();
  const cFp = (currentFingerprint || '').trim();

  if (!bId && !bFp) return false;
  if (bId && cId && bId === cId) return true;
  if (bFp && cFp && bFp === cFp) return true;
  if (bId && cFp && bId === cFp) return true;
  if (bFp && cId && bFp === cId) return true;
  return false;
}

