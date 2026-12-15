import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import {
  isAccountantPinEnabled,
  isPinLockEnabled,
  saveAccountantPin,
  saveMerchantPin,
  StoredPinConfig,
  verifyAccountantPin,
  verifyMerchantPin,
  verifyUnlockPin,
} from '../lib/pinLock';
import { isDesktopComputerDevice } from '../lib/deviceIdentity';

interface GlassPinLockModalProps {
  mode: 'unlock' | 'setup';
  merchantId: string;
  shopName: string;
  targetRole?: 'owner' | 'accountant';
  requireOwnerOnly?: boolean;
  linkedPhone?: string;
  allowAccountantUnlock?: boolean;
  currentDeviceId?: string;
  currentDeviceFingerprint?: string | null;
  onPinConfigSaved?: (role: 'owner' | 'accountant', cfg: StoredPinConfig) => void;
  onSuccess: () => void;
  onUnlockSuccess?: (role: 'owner' | 'accountant') => void;
  onCancel?: () => void;
  onSwitchAccount?: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export const GlassPinLockModal: React.FC<GlassPinLockModalProps> = ({
  mode,
  merchantId,
  shopName,
  targetRole = 'owner',
  requireOwnerOnly = false,
  linkedPhone,
  allowAccountantUnlock = true,
  currentDeviceId,
  currentDeviceFingerprint,
  onPinConfigSaved,
  onSuccess,
  onUnlockSuccess,
  onCancel,
  onSwitchAccount,
}) => {
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSec(left);
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const handleCompletePin = useCallback(
    async (entered: string) => {
      if (busy || cooldownSec > 0) return;

      if (mode === 'setup') {
        if (!firstPin) {
          setBusy(true);
          try {
            if (targetRole === 'accountant' && isPinLockEnabled(merchantId)) {
              const sameAsOwner = await verifyMerchantPin(merchantId, entered);
              if (sameAsOwner) {
                setError('يجب أن يختلف كود المحاسب عن رمز صاحب الورشة');
                setPin('');
                return;
              }
            }
            if (targetRole === 'owner' && isAccountantPinEnabled(merchantId)) {
              const sameAsAccountant = await verifyAccountantPin(merchantId, entered);
              if (sameAsAccountant) {
                setError('يجب أن يختلف رمز صاحب الورشة عن كود المحاسب');
                setPin('');
                return;
              }
            }
          } finally {
            setBusy(false);
          }

          setFirstPin(entered);
          setPin('');
          setError(null);
          return;
        }
        if (entered !== firstPin) {
          setError('الرمزان غير متطابقين، أعد المحاولة');
          setFirstPin(null);
          setPin('');
          return;
        }
        setBusy(true);
        try {
          if (targetRole === 'accountant') {
            const onDesktop = isDesktopComputerDevice();
            const cfg = await saveAccountantPin(merchantId, entered, {
              linkedPhone,
              boundDeviceId: onDesktop ? currentDeviceId ?? null : null,
              boundDeviceFingerprint: onDesktop ? currentDeviceFingerprint ?? null : null,
            });
            onPinConfigSaved?.('accountant', cfg);
          } else {
            const cfg = await saveMerchantPin(merchantId, entered);
            onPinConfigSaved?.('owner', cfg);
          }
          onSuccess();
        } finally {
          setBusy(false);
        }
        return;
      }

      // unlock mode
      setBusy(true);
      try {
        if (requireOwnerOnly) {
          const validOwner = await verifyMerchantPin(merchantId, entered);
          if (validOwner) {
            setAttempts(0);
            setError(null);
            setPin('');
            onUnlockSuccess?.('owner');
            onSuccess();
            return;
          }
        } else {
          const matchedRole = await verifyUnlockPin(merchantId, entered, {
            allowAccountant: allowAccountantUnlock,
          });
          if (matchedRole === 'accountant_device_blocked') {
            setPin('');
            setError('دخول المحاسب متاح فقط من جهاز الكمبيوتر المثبت فيه التطبيق');
            return;
          }
          if (matchedRole === 'owner' || matchedRole === 'accountant') {
            setAttempts(0);
            setError(null);
            setPin('');
            onUnlockSuccess?.(matchedRole);
            onSuccess();
            return;
          }
        }

        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setPin('');
        if (nextAttempts >= 5) {
          setCooldownUntil(Date.now() + 15000);
          setError('تم إدخال رمز خاطئ عدة مرات، انتظر 15 ثانية');
        } else {
          setError(
            requireOwnerOnly ? 'رمز صاحب الورشة غير صحيح' : 'الرمز السري غير صحيح'
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [
      allowAccountantUnlock,
      attempts,
      busy,
      cooldownSec,
      currentDeviceFingerprint,
      currentDeviceId,
      firstPin,
      linkedPhone,
      merchantId,
      mode,
      onPinConfigSaved,
      onSuccess,
      onUnlockSuccess,
      requireOwnerOnly,
      targetRole,
    ]
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (busy || cooldownSec > 0 || pin.length >= 4) return;
      setError(null);
      const next = pin + digit;
      setPin(next);
      if (next.length === 4) {
        void handleCompletePin(next);
      }
    },
    [busy, cooldownSec, handleCompletePin, pin]
  );

  const pressBackspace = useCallback(() => {
    if (busy || cooldownSec > 0) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [busy, cooldownSec]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressBackspace();
      } else if (e.key === 'Escape' && onCancel && (mode === 'setup' || requireOwnerOnly)) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onCancel, pressBackspace, pressDigit, requireOwnerOnly]);

  const title =
    mode === 'setup'
      ? targetRole === 'accountant'
        ? firstPin
          ? 'أعد إدخال كود المحاسب للتأكيد'
          : 'اختر كود المحاسب (4 أرقام)'
        : firstPin
          ? 'أعد إدخال الرمز للتأكيد'
          : 'اختر رمز قفل صاحب الورشة (4 أرقام)'
      : requireOwnerOnly
        ? 'أدخل رمز صاحب الورشة'
        : 'أدخل رمز القفل';

  const subtitle =
    mode === 'setup'
      ? targetRole === 'accountant'
        ? 'كود من 4 أرقام للدخول بوضع المحاسب'
        : 'سيظهر القفل تلقائياً عند العودة إلى التطبيق'
      : requireOwnerOnly
        ? 'أدخل رمز صاحب الورشة للعودة'
        : shopName || 'ورشة الإصلاح';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xl flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="relative w-full max-w-sm rounded-[28px] bg-white/15 backdrop-blur-2xl border border-white/25 shadow-[0_24px_64px_rgba(0,0,0,0.4)] p-6 text-white space-y-5">
        {onCancel && (mode === 'setup' || requireOwnerOnly) && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="إلغاء"
            className="absolute top-4 left-4 min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/90 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="text-center space-y-2 pt-1">
          <div className="w-14 h-14 rounded-2xl bg-emerald-400/20 border border-emerald-300/35 flex items-center justify-center mx-auto shadow-inner">
            {mode === 'setup' && targetRole === 'accountant' ? (
              <UserCheck className="w-7 h-7 text-emerald-200" />
            ) : mode === 'setup' ? (
              <ShieldCheck className="w-7 h-7 text-emerald-200" />
            ) : (
              <Lock className="w-7 h-7 text-emerald-200" />
            )}
          </div>
          <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
          <p className="text-xs font-semibold text-white/80 leading-relaxed">{subtitle}</p>
        </div>

        {/* 4-Digit Glass Indicator Dots */}
        <div className="flex items-center justify-center gap-4 py-1" dir="ltr">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border transition-all duration-150 ${
                  filled
                    ? 'bg-emerald-300 border-emerald-200 scale-110 shadow-[0_0_12px_rgba(110,231,183,0.7)]'
                    : 'bg-white/10 border-white/35'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="rounded-2xl bg-red-500/25 border border-red-300/35 px-3 py-2 text-center text-xs font-extrabold text-red-100">
            {cooldownSec > 0 ? `انتظر ${cooldownSec} ثانية قبل المحاولة مجدداً` : error}
          </div>
        )}

        {/* Glassmorphic Numeric Keypad */}
        <div className="space-y-3" dir="ltr">
          {KEYPAD_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-3 gap-3">
              {row.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy || cooldownSec > 0}
                  onClick={() => pressDigit(digit)}
                  className="min-h-[60px] rounded-2xl bg-white/15 hover:bg-white/25 active:bg-white/35 active:scale-95 border border-white/20 text-2xl font-extrabold tabular-nums text-white shadow-sm transition-all disabled:opacity-40 select-none"
                >
                  {digit}
                </button>
              ))}
            </div>
          ))}

          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              disabled={busy || cooldownSec > 0}
              onClick={() => {
                setPin('');
                setError(null);
              }}
              className="min-h-[60px] rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 text-xs font-extrabold text-white/85 transition-all disabled:opacity-40 select-none"
            >
              مسح
            </button>

            <button
              type="button"
              disabled={busy || cooldownSec > 0}
              onClick={() => pressDigit('0')}
              className="min-h-[60px] rounded-2xl bg-white/15 hover:bg-white/25 active:bg-white/35 active:scale-95 border border-white/20 text-2xl font-extrabold tabular-nums text-white shadow-sm transition-all disabled:opacity-40 select-none"
            >
              0
            </button>

            <button
              type="button"
              disabled={busy || cooldownSec > 0}
              onClick={pressBackspace}
              aria-label="حذف رقم"
              className="min-h-[60px] rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 flex items-center justify-center text-white/90 transition-all disabled:opacity-40 select-none"
            >
              <Delete className="w-6 h-6" />
            </button>
          </div>
        </div>

        {mode === 'unlock' && !requireOwnerOnly && onSwitchAccount && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onSwitchAccount}
              className="min-h-[40px] px-4 text-xs font-bold text-white/75 hover:text-white underline underline-offset-4"
            >
              تبديل الحساب برقم الموبايل
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
