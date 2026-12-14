import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  AlertTriangle,
  X,
  Eye,
  EyeOff,
  Phone,
  LogIn,
  Cloud,
} from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  ADMIN_AUTHORIZED_EMAIL,
  auth,
  FIREBASE_ADMIN_TOKEN,
  googleProvider,
} from '../firebase';
import { apiFetchJson, isServerUnavailableError } from '../lib/api';
import { normalizePhoneNumber } from '../lib/merchantId';

interface AdminLoginModalProps {
  onClose: () => void;
  onAdminAuthenticated: (token: string) => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  onClose,
  onAdminAuthenticated,
}) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [serverMode, setServerMode] = useState<'checking' | 'server' | 'firebase'>('checking');
  const [canClaimMaster, setCanClaimMaster] = useState(false);
  const [claimMode, setClaimMode] = useState(false);
  const [claimConfirm, setClaimConfirm] = useState('');

  const existingVerifiedAdminEmail =
    auth.currentUser?.emailVerified &&
    auth.currentUser.email?.trim().toLowerCase() === ADMIN_AUTHORIZED_EMAIL.toLowerCase()
      ? auth.currentUser.email
      : null;

  useEffect(() => {
    let mounted = true;
    apiFetchJson<{ masterConfigured?: boolean; canClaimMaster?: boolean }>('/api/admin/status')
      .then(({ data }) => {
        if (!mounted) return;
        setServerMode('server');
        const canClaim = Boolean(data.canClaimMaster);
        setCanClaimMaster(canClaim);
        if (canClaim && !data.masterConfigured) {
          setClaimMode(true);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        if (isServerUnavailableError(err)) {
          setServerMode('firebase');
        } else {
          setServerMode('server');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleGoogleAdminLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = (cred.user.email || '').trim().toLowerCase();
      if (!cred.user.emailVerified || email !== ADMIN_AUTHORIZED_EMAIL.toLowerCase()) {
        await signOut(auth).catch(() => {});
        setError(
          `هذا الحساب غير مصرح له بالدخول كأدمن. الرجاء اختيار الحساب المعتمد: ${ADMIN_AUTHORIZED_EMAIL}`
        );
        return;
      }
      onAdminAuthenticated(FIREBASE_ADMIN_TOKEN);
    } catch (err) {
      const fbCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (fbCode === 'auth/popup-closed-by-user' || fbCode === 'auth/cancelled-popup-request') {
        setError('تم إغلاق نافذة تسجيل الدخول قبل إتمام التحقق');
      } else if (fbCode === 'auth/popup-blocked') {
        setError('المتصفح منع نافذة تسجيل الدخول، اسمح بالنوافذ المنبثقة وحاول مرة أخرى');
      } else if (fbCode === 'auth/operation-not-allowed') {
        setError(
          'يرجى تفعيل تسجيل الدخول بحساب Google من لوحة Firebase (Authentication -> Sign-in method -> Google)'
        );
      } else if (fbCode === 'auth/unauthorized-domain') {
        setError('هذا الرابط غير مضاف ضمن النطاقات المصرح بها في إعدادات Firebase Authentication');
      } else if (fbCode === 'auth/network-request-failed') {
        setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
      } else {
        setError('تعذر تسجيل الدخول بحساب Google للأدمن');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneNumber(phoneNumber);
    const trimmed = code.trim();

    if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      setError('أدخل رقم تلفون الأدمن الصحيح');
      return;
    }
    if (!trimmed) {
      setError('أدخل كلمة مرور الأدمن');
      return;
    }

    if (claimMode) {
      if (trimmed.length < 8) {
        setError('كلمة مرور الأدمن يجب أن تكون 8 أحرف أو أرقام على الأقل');
        return;
      }
      if (trimmed.toLowerCase() !== claimConfirm.trim().toLowerCase()) {
        setError('كلمتا المرور غير متطابقتين');
        return;
      }
    }

    setLoading(true);
    setError(null);
    try {
      const endpoint = claimMode ? '/api/admin/claim-master' : '/api/admin/login';
      const { ok, data } = await apiFetchJson<{
        ok?: boolean;
        token?: string;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: normalizedPhone,
          code: trimmed,
        }),
      });

      if (!ok || !data.ok || !data.token) {
        setError(data.error || 'رقم التلفون أو كلمة مرور الأدمن غير صحيحة');
        return;
      }

      setPhoneNumber('');
      setCode('');
      setClaimConfirm('');
      onAdminAuthenticated(data.token);
    } catch (err) {
      if (isServerUnavailableError(err)) {
        setServerMode('firebase');
        setError('هذا الرابط يعمل على الاستضافة المجانية. استخدم زر الدخول بحساب Google أعلاه.');
      } else {
        setError('تعذر الاتصال بالخادم الخلفي');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#1A7F4B]">
            <ShieldCheck className="w-6 h-6 shrink-0" />
            <h2 className="text-lg font-extrabold text-slate-900">
              {serverMode === 'firebase'
                ? 'دخول لوحة الأدمن'
                : claimMode
                  ? 'إعداد بيانات الأدمن لأول مرة'
                  : 'دخول لوحة الأدمن'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-[12px] p-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <p className="text-xs font-extrabold leading-relaxed">{error}</p>
          </div>
        )}

        {serverMode === 'checking' ? (
          <div className="py-8 text-center text-sm font-bold text-slate-500">
            جاري تجهيز بوابة الأدمن...
          </div>
        ) : serverMode === 'firebase' ? (
          <div className="space-y-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-[14px] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#1A7F4B]">
                <Cloud className="w-5 h-5 shrink-0" />
                <span className="text-sm font-extrabold">الوضع السحابي المجاني (Firebase)</span>
              </div>
              <p className="text-xs font-bold text-slate-700 leading-relaxed">
                لإدارة الورش وتفعيل الاشتراكات مباشرة بدون خادم مدفوع، سجل الدخول بحساب Google المعتمد للأدمن:
              </p>
              <p className="text-xs font-extrabold text-[#1A7F4B] tabular-nums" dir="ltr">
                {ADMIN_AUTHORIZED_EMAIL}
              </p>
            </div>

            {existingVerifiedAdminEmail && (
              <button
                type="button"
                disabled={googleLoading}
                onClick={() => onAdminAuthenticated(FIREBASE_ADMIN_TOKEN)}
                className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>دخول مباشر ({existingVerifiedAdminEmail})</span>
              </button>
            )}

            <button
              type="button"
              disabled={googleLoading}
              onClick={() => void handleGoogleAdminLogin()}
              className={`w-full min-h-[54px] rounded-[16px] font-extrabold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60 ${
                existingVerifiedAdminEmail
                  ? 'bg-slate-100 text-slate-800 border border-slate-200'
                  : 'bg-slate-900 text-white'
              }`}
            >
              <LogIn className="w-5 h-5" />
              <span>
                {googleLoading
                  ? 'جاري التحقق من حساب Google...'
                  : existingVerifiedAdminEmail
                    ? 'اختيار حساب Google آخر'
                    : 'دخول الأدمن بحساب Google'}
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">رقم تلفون الأدمن</label>
              <div className="relative">
                <Phone className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  autoFocus
                  required
                  dir="ltr"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="أدخل رقم التلفون"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 text-right focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">كلمة مرور الأدمن</label>
              <div className="relative">
                <KeyRound className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showCode ? 'text' : 'password'}
                  autoComplete={claimMode ? 'new-password' : 'current-password'}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  className="w-full min-h-[52px] pr-11 pl-12 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={showCode ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500"
                >
                  {showCode ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              <p className="text-[11px] font-bold text-slate-500">
                تقبل الأحرف الكبيرة أو الصغيرة (كابيتال أو سمول)
              </p>
            </div>

            {claimMode && (
              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-slate-700">تأكيد كلمة مرور الأدمن</label>
                <input
                  type={showCode ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  placeholder="أعد إدخال كلمة المرور"
                  className="w-full min-h-[52px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full min-h-[54px] rounded-[16px] bg-slate-900 text-white font-extrabold text-base active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {loading ? 'جاري التحقق...' : claimMode ? 'حفظ والدخول' : 'دخول لتفعيل الاشتراكات'}
            </button>

            {canClaimMaster && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setClaimMode((v) => !v);
                }}
                className="w-full min-h-[40px] text-xs font-extrabold text-[#1A7F4B] hover:underline"
              >
                {claimMode ? 'رجوع لتسجيل الدخول' : 'إعداد بيانات الأدمن لأول مرة'}
              </button>
            )}

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={loading || googleLoading}
                onClick={() => void handleGoogleAdminLogin()}
                className="w-full min-h-[46px] rounded-[12px] bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20 font-extrabold text-xs flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{googleLoading ? 'جاري التحقق...' : 'أو الدخول بحساب Google للأدمن'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
