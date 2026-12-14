import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, AlertTriangle, X, Eye, EyeOff, Phone } from 'lucide-react';
import { apiFetchJson } from '../lib/api';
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
  const [error, setError] = useState<string | null>(null);

  const [canClaimMaster, setCanClaimMaster] = useState(false);
  const [claimMode, setClaimMode] = useState(false);
  const [claimConfirm, setClaimConfirm] = useState('');

  useEffect(() => {
    let mounted = true;
    apiFetchJson<{ masterConfigured?: boolean; canClaimMaster?: boolean }>('/api/admin/status')
      .then(({ data }) => {
        if (mounted) {
          const canClaim = Boolean(data.canClaimMaster);
          setCanClaimMaster(canClaim);
          if (canClaim && !data.masterConfigured) {
            setClaimMode(true);
          }
        }
      })
      .catch((err) => {
        if (!mounted) return;
        if (err instanceof Error && err.message === 'SERVER_HTML_FALLBACK') {
          setError(
            'الخادم الخلفي غير مربوط بهذا الرابط بعد. افتح التطبيق من رابط الخادم الرئيسي أو اربط رابط الخادم في إعدادات النشر (VITE_API_BASE_URL).'
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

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
      if (err instanceof Error && err.message === 'SERVER_HTML_FALLBACK') {
        setError(
          'الخادم الخلفي غير مربوط بهذا الرابط بعد. افتح التطبيق من رابط الخادم الرئيسي أو اربط رابط الخادم في إعدادات النشر (VITE_API_BASE_URL).'
        );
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
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#1A7F4B]">
            <ShieldCheck className="w-6 h-6 shrink-0" />
            <h2 className="text-lg font-extrabold text-slate-900">
              {claimMode ? 'إعداد بيانات الأدمن لأول مرة' : 'دخول لوحة الأدمن'}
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
            <p className="text-xs font-extrabold">{error}</p>
          </div>
        )}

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
          disabled={loading}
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
      </form>
    </div>
  );
};
