const RAW_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

const STATIC_FIREBASE_HOSTS = new Set([
  'https://warsha-abu.web.app',
  'https://warsha-abu.firebaseapp.com',
]);

export const JEEB_PAYMENT_WALLET = '773143897';
export const WHATSAPP_SUPPORT_NUMBER = '967773143897';
export const WHATSAPP_SUPPORT_DISPLAY = '773143897';

export function buildSupportWhatsAppUrl(context?: {
  ownerName?: string;
  shopName?: string;
  phoneNumber?: string;
  reason?: string;
}): string {
  const parts = ['السلام عليكم، بخصوص تطبيق ورشة الإصلاح'];
  if (context?.reason) {
    parts.push(`(${context.reason})`);
  }
  if (context?.shopName) {
    parts.push(`- الورشة: ${context.shopName}`);
  }
  if (context?.ownerName) {
    parts.push(`- الاسم: ${context.ownerName}`);
  }
  if (context?.phoneNumber) {
    parts.push(`- الموبايل: ${context.phoneNumber}`);
  }
  const message = encodeURIComponent(parts.join(' '));
  return `https://wa.me/${WHATSAPP_SUPPORT_NUMBER}?text=${message}`;
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (
    RAW_API_BASE_URL &&
    !STATIC_FIREBASE_HOSTS.has(RAW_API_BASE_URL) &&
    typeof window !== 'undefined' &&
    RAW_API_BASE_URL !== window.location.origin
  ) {
    return `${RAW_API_BASE_URL}${normalizedPath}`;
  }
  return normalizedPath;
}

export class ApiUnavailableError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiUnavailableError';
    this.status = status;
  }
}

export function isServerUnavailableError(err: unknown): boolean {
  if (err instanceof ApiUnavailableError) return true;
  if (err instanceof TypeError) return true; // Network / CORS / fetch failure
  if (err instanceof Error) {
    return (
      err.message === 'SERVER_HTML_FALLBACK' ||
      err.message === 'SERVER_UNAVAILABLE' ||
      /Failed to fetch|NetworkError|Load failed/i.test(err.message)
    );
  }
  return false;
}

export async function apiFetchJson<T>(
  path: string,
  init?: RequestInit
): Promise<{ status: number; ok: boolean; data: T }> {
  const res = await fetch(apiUrl(path), init);
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiUnavailableError('SERVER_HTML_FALLBACK', res.status);
  }
  const data = (await res.json()) as T;
  if (res.status >= 500) {
    throw new ApiUnavailableError('SERVER_UNAVAILABLE', res.status);
  }
  return { status: res.status, ok: res.ok, data };
}
