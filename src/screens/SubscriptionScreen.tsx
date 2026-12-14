import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Copy,
  Check,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ArrowRight,
  MessageCircle,
  Sparkles,
  LogOut,
} from 'lucide-react';
import {
  apiFetchJson,
  buildSupportWhatsAppUrl,
  isServerUnavailableError,
  JEEB_PAYMENT_WALLET,
  WHATSAPP_SUPPORT_DISPLAY,
} from '../lib/api';
import { resolveDeviceIdentity } from '../lib/deviceIdentity';
import { useSecretTap } from '../lib/useSecretTap';
import { YemeniShopIcon } from '../components/YemeniShopIcon';
import {
  getOrCreateDeviceId,
  lookupFirestoreMerchantById,
  lookupFirestoreMerchantByPhone,
  syncMerchantAccountToFirestore,
  type MerchantSession,
  type PaidPlanDays,
} from '../services/shopStore';

interface SubscriptionScreenProps {
  session: MerchantSession;
  canReturnToShop?: boolean;
  onReturnToShop?: () => void;
  onSessionUpdated: (updated: MerchantSession) => void;
  onSwitchAccount?: () => void;
  onOpenAdminLogin: () => void;
}

const PLANS: { days: PaidPlanDays; price: 3500 | 5000; title: string; badge?: string }[] = [
  {
    days: 90,
    price: 3500,
    title: 'باقة 90 يوم (3 أشهر)',
  },
  {
    days: 180,
    price: 5000,
    title: 'باقة 180 يوم (6 أشهر)',
    badge: 'الأوفر',
  },
];

export const SubscriptionScreen: React.FC<SubscriptionScreenProps> = ({
  session,
  canReturnToShop = false,
  onReturnToShop,
  onSessionUpdated,
  onSwitchAccount,
  onOpenAdminLogin,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<PaidPlanDays>(
    session.pendingPlan === 180 ? 180 : 90
  );
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [changePackageMode, setChangePackageMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleLogoTap = useSecretTap(onOpenAdminLogin, 5);

  const isPendingPayment = session.status === 'pending_payment' && !changePackageMode;
  const isSuspended = session.status === 'suspended';

  const activeDeviceId = session.deviceId || getOrCreateDeviceId();

  const checkMerchantStatus = async (silent = false) => {
    if (!silent) {
      setChecking(true);
      setError(null);
    }
    try {
      const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
      const effectiveId = session.deviceId || deviceId;

      let resolved: MerchantSession | null = null;
      let serverResponded = false;

      try {
        const { ok, data } = await apiFetchJson<{
          ok?: boolean;
          merchant?: MerchantSession;
          error?: string;
        }>(
          `/api/merchants/status?merchantId=${encodeURIComponent(session.merchantId)}&deviceId=${encodeURIComponent(effectiveId)}&deviceFingerprint=${encodeURIComponent(deviceFingerprint)}`
        );
        serverResponded = true;
        if (ok && data.ok && data.merchant) {
          resolved = {
            ...data.merchant,
            deviceId: data.merchant.deviceId || effectiveId,
            deviceFingerprint: data.merchant.deviceFingerprint || deviceFingerprint,
          };
        }
      } catch (apiErr) {
        if (!isServerUnavailableError(apiErr)) {
          throw apiErr;
        }
      }

      if (!serverResponded || !resolved) {
        const fsMerchant =
          (await lookupFirestoreMerchantById(session.merchantId, effectiveId, deviceFingerprint)) ||
          (session.phoneNumber
            ? await lookupFirestoreMerchantByPhone(
                session.phoneNumber,
                effectiveId,
                deviceFingerprint
              )
            : null);

        if (fsMerchant) {
          resolved = {
            ...fsMerchant,
            deviceId: fsMerchant.deviceId || effectiveId,
            deviceFingerprint: fsMerchant.deviceFingerprint || deviceFingerprint,
          };
        } else if (!serverResponded) {
          if (!navigator.onLine && !silent) {
            setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
          }
          return;
        }
      }

      if (resolved) {
        const synced = await syncMerchantAccountToFirestore(resolved, deviceFingerprint);
        onSessionUpdated(synced);
      }
    } catch {
      if (!silent) {
        setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
      }
    } finally {
      if (!silent) setChecking(false);
    }
  };

  // Auto-poll every 10s while awaiting payment confirmation
  useEffect(() => {
    if (session.status !== 'pending_payment') return;
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void checkMerchantStatus(true);
      }
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, session.merchantId, activeDeviceId]);

  const handleCopyWallet = async () => {
    try {
      await navigator.clipboard.writeText(JEEB_PAYMENT_WALLET);
      setCopiedWallet(true);
      window.setTimeout(() => setCopiedWallet(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(WHATSAPP_SUPPORT_DISPLAY);
      setCopiedWhatsApp(true);
      window.setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleMarkPaid = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
      const effectiveId = session.deviceId || deviceId;
      let updated: MerchantSession | null = null;
      let serverHandled = false;

      try {
        const { ok, data } = await apiFetchJson<{
          ok?: boolean;
          merchant?: MerchantSession;
          error?: string;
        }>('/api/merchants/mark-paid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchantId: session.merchantId,
            phoneNumber: session.phoneNumber,
            deviceId: effectiveId,
            deviceFingerprint,
            ownerName: session.ownerName,
            shopName: session.shopName,
            businessType: session.businessType,
            registeredAt: session.registeredAt,
            expiresAt: session.expiresAt,
            plan: selectedPlan,
          }),
        });

        serverHandled = true;

        if (!ok || !data.ok || !data.merchant) {
          setError(data.error || 'تعذر تسجيل طلب الدفع، حاول مرة أخرى');
          return;
        }

        updated = {
          ...data.merchant,
          deviceId: data.merchant.deviceId || effectiveId,
          deviceFingerprint: data.merchant.deviceFingerprint || deviceFingerprint,
        };
      } catch (apiErr) {
        if (!isServerUnavailableError(apiErr)) {
          throw apiErr;
        }
      }

      if (!serverHandled) {
        if (!navigator.onLine) {
          setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
          return;
        }
        const nowIso = new Date().toISOString();
        const pendingSession: MerchantSession = {
          ...session,
          deviceId: effectiveId,
          deviceFingerprint,
          status: 'pending_payment',
          pendingPlan: selectedPlan,
          pendingAmount: selectedPlan === 180 ? 5000 : 3500,
          paymentReportedAt: nowIso,
        };
        updated = await syncMerchantAccountToFirestore(pendingSession, deviceFingerprint, {
          strict: true,
        });
      } else if (updated) {
        updated = await syncMerchantAccountToFirestore(updated, deviceFingerprint);
      }

      if (updated) {
        setChangePackageMode(false);
        onSessionUpdated(updated);
      }
    } catch {
      setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMeta = PLANS.find((p) => p.days === selectedPlan) ?? PLANS[0];
  const pendingPlanMeta =
    PLANS.find((p) => p.days === (session.pendingPlan || 90)) ?? PLANS[0];

  const supportUrl = buildSupportWhatsAppUrl({
    ownerName: session.ownerName,
    shopName: session.shopName,
    phoneNumber: session.phoneNumber,
    reason: isPendingPayment
      ? `تم تحويل ${pendingPlanMeta.price} ريال لاشتراك ${pendingPlanMeta.days} يوم`
      : 'اشتراك في تطبيق ورشة الإصلاح',
  });

  return (
    <div
      className="min-h-screen bg-[#F4F6F5] flex flex-col justify-center items-center p-4 sm:p-5"
      dir="rtl"
    >
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-2">
          <button
            type="button"
            onClick={handleLogoTap}
            aria-label="شعار ورشة الإصلاح"
            className="w-20 h-20 rounded-[22px] overflow-hidden bg-[#0B7449] flex items-center justify-center mx-auto shadow-md ring-2 ring-[#1A7F4B]/20 select-none active:scale-95 transition-transform"
          >
            <YemeniShopIcon className="w-20 h-20" />
          </button>
          <h1 className="text-2xl font-extrabold text-slate-900">{session.shopName || 'ورشة الإصلاح'}</h1>
          {(session.ownerName || session.phoneNumber) && (
            <p className="text-sm font-semibold text-slate-500">
              {session.ownerName}
              {session.phoneNumber ? (
                <>
                  {' '}
                  · <span className="tabular-nums">{session.phoneNumber}</span>
                </>
              ) : null}
            </p>
          )}
        </div>

        {canReturnToShop && onReturnToShop && (
          <button
            type="button"
            onClick={onReturnToShop}
            className="w-full min-h-[48px] rounded-[14px] bg-white border border-slate-200 text-slate-800 font-extrabold text-sm flex items-center justify-center gap-2"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة إلى الورشة</span>
          </button>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-[16px] p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <p className="text-sm font-extrabold">{error}</p>
          </div>
        )}

        {isSuspended ? (
          <div className="bg-white rounded-[20px] p-6 shadow-[0_6px_24px_rgba(11,116,73,0.08)] border border-emerald-100 space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">الحساب موقوف مؤقتاً</h2>
            <p className="text-sm font-semibold text-slate-600 leading-relaxed">
              للتواصل عبر الواتس {WHATSAPP_SUPPORT_DISPLAY}-أ. نبيل الزريقي
            </p>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[52px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-base flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              <span>تواصل عبر الواتس ({WHATSAPP_SUPPORT_DISPLAY})</span>
            </a>
          </div>
        ) : isPendingPayment ? (
          <div className="bg-white rounded-[20px] p-6 shadow-[0_6px_24px_rgba(11,116,73,0.08)] space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">بانتظار تأكيد الدفع</h2>
                <p className="text-xs font-bold text-slate-500">
                  {pendingPlanMeta.title} — {pendingPlanMeta.price.toLocaleString('en-US')} ريال
                </p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-[14px] p-4 space-y-1.5">
              <p className="text-sm font-extrabold text-amber-900">تم تسجيل طلب الاشتراك بنجاح</p>
              <p className="text-xs font-semibold text-amber-800 leading-relaxed">
                للتأكيد السريع يمكنك التواصل عبر الواتس {WHATSAPP_SUPPORT_DISPLAY}-أ. نبيل الزريقي
              </p>
              {canReturnToShop && (
                <p className="text-xs font-extrabold text-[#1A7F4B] pt-1">
                  يمكنك متابعة استخدام الورشة بشكل طبيعي لحين تأكيد التفعيل.
                </p>
              )}
            </div>

            {canReturnToShop && onReturnToShop && (
              <button
                type="button"
                onClick={onReturnToShop}
                className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <ArrowRight className="w-5 h-5" />
                <span>العودة إلى الورشة ومتابعة العمل</span>
              </button>
            )}

            <button
              type="button"
              disabled={checking}
              onClick={() => void checkMerchantStatus(false)}
              className={`w-full min-h-[54px] rounded-[16px] font-extrabold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60 ${
                canReturnToShop
                  ? 'bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20'
                  : 'bg-[#1A7F4B] text-white'
              }`}
            >
              <RefreshCw className={`w-5 h-5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'جاري التحقق...' : 'تحديث الحالة الآن'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setChangePackageMode(true)}
                className="min-h-[46px] rounded-[12px] bg-slate-100 text-slate-700 font-extrabold text-xs"
              >
                تغيير الباقة
              </button>
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] rounded-[12px] bg-emerald-50 text-[#1A7F4B] font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>واتس {WHATSAPP_SUPPORT_DISPLAY}</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-[0_10px_30px_rgba(11,116,73,0.10)] border border-emerald-100 space-y-5">
            {!canReturnToShop && (
              <div className="relative overflow-hidden rounded-[18px] bg-gradient-to-br from-[#0B7449] via-[#1A7F4B] to-[#0E5E3B] text-white p-5 shadow-md space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0 ring-1 ring-white/25">
                    <Sparkles className="w-6 h-6 text-[#F7C948]" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-extrabold leading-snug text-white">
                      نسعد باشتراكك
                    </h2>
                    <p className="text-sm font-bold text-emerald-50/95 leading-relaxed">
                      للتواصل عبر الواتس{' '}
                      <span className="tabular-nums font-extrabold text-[#F7C948]">
                        {WHATSAPP_SUPPORT_DISPLAY}
                      </span>{' '}
                      - أ. نبيل الزريقي
                    </p>
                  </div>
                </div>

                <div className="bg-white/10 backdrop-blur-xs rounded-[14px] p-3 border border-white/15 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-emerald-100">أ. نبيل الزريقي — واتساب</p>
                    <p className="text-lg font-extrabold text-white tabular-nums tracking-wide">
                      {WHATSAPP_SUPPORT_DISPLAY}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyWhatsApp()}
                    className="min-h-[38px] px-3 rounded-[10px] bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold flex items-center gap-1.5"
                  >
                    {copiedWhatsApp ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedWhatsApp ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>

                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-[14px] bg-[#F7C948] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>تواصل الآن عبر الواتس ({WHATSAPP_SUPPORT_DISPLAY})</span>
                </a>
              </div>
            )}

            <div className="space-y-2.5">
              <h2 className="text-base font-extrabold text-slate-900">باقات الاشتراك</h2>
              <div className="grid grid-cols-1 gap-3">
                {PLANS.map((plan) => {
                  const active = selectedPlan === plan.days;
                  return (
                    <button
                      key={plan.days}
                      type="button"
                      onClick={() => setSelectedPlan(plan.days)}
                      className={`w-full p-4 rounded-[16px] border-2 text-right transition-all flex items-center justify-between gap-3 ${
                        active
                          ? 'border-[#1A7F4B] bg-emerald-50/70'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-slate-900">
                            {plan.title}
                          </span>
                          {plan.badge && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#1A7F4B] text-white text-[11px] font-extrabold">
                              {plan.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-500">
                          اشتراك كامل لمدة {plan.days} يوم
                        </p>
                      </div>

                      <div className="text-left shrink-0">
                        <span className="text-xl font-extrabold text-[#1A7F4B] tabular-nums">
                          {plan.price.toLocaleString('en-US')}
                        </span>
                        <span className="block text-[11px] font-bold text-slate-500">ريال يمني</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Jeeb Payment Details */}
            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[#1A7F4B]">
                <Wallet className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  طريقة الدفع: محفظة جيب
                </h3>
              </div>

              <div className="bg-white rounded-[12px] p-3 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-slate-500">رقم محفظة جيب</p>
                  <p className="text-xl font-extrabold text-slate-900 tabular-nums tracking-wide">
                    {JEEB_PAYMENT_WALLET}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyWallet()}
                  className="min-h-[42px] px-3.5 rounded-[10px] bg-emerald-50 text-[#1A7F4B] text-xs font-extrabold flex items-center gap-1.5"
                >
                  {copiedWallet ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedWallet ? 'تم النسخ' : 'نسخ الرقم'}</span>
                </button>
              </div>

              <p className="text-sm font-extrabold text-slate-800 leading-relaxed">
                حوّل المبلغ ({selectedMeta.price.toLocaleString('en-US')} ريال) على جيب {JEEB_PAYMENT_WALLET} ثم اضغط لقد قمت بالدفع
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleMarkPaid()}
              className="w-full min-h-[58px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              <CheckCircle2 className="w-6 h-6" />
              <span>{submitting ? 'جاري الإرسال...' : 'لقد قمت بالدفع'}</span>
            </button>

            {onSwitchAccount && !canReturnToShop && (
              <button
                type="button"
                onClick={onSwitchAccount}
                className="w-full min-h-[44px] rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span>الدخول برقم موبايل مشترك آخر</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
