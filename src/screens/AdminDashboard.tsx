import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  LogOut,
  Ban,
  CheckCircle2,
  X,
  AlertTriangle,
  Smartphone,
  Unlock,
  Clock,
  RefreshCw,
  Store,
  Phone,
  Briefcase,
  Search,
} from 'lucide-react';
import { formatArabicDate } from '../types';
import { apiFetchJson, isServerUnavailableError } from '../lib/api';
import { ADMIN_AUTHORIZED_EMAIL, auth, FIREBASE_ADMIN_TOKEN } from '../firebase';
import {
  adminListFirestoreWorkshops,
  adminUpdateMerchantInFirestore,
  lookupFirestoreMerchantByPhone,
  type MerchantSession,
  type MerchantSubscriptionStatus,
  type PaidPlanDays,
} from '../services/shopStore';

interface AdminDashboardProps {
  adminToken: string;
  onTokenRotated: (newToken: string) => void;
  onLogout: () => void;
}

type StatusFilter = 'all' | 'pending_payment' | 'trial' | 'active';

function formatPaymentDateTime(iso?: string | null): string {
  if (!iso) return 'غير محدد';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'غير محدد';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return formatArabicDate(iso);
  }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminToken,
  onTokenRotated,
  onLogout,
}) => {
  const [merchants, setMerchants] = useState<MerchantSession[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showChangeMasterModal, setShowChangeMasterModal] = useState(false);
  const [currentMasterCode, setCurrentMasterCode] = useState('');
  const [newMasterCode, setNewMasterCode] = useState('');
  const [confirmMasterCode, setConfirmMasterCode] = useState('');
  const [masterChangeErr, setMasterChangeErr] = useState<string | null>(null);
  const [changingMaster, setChangingMaster] = useState(false);
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  const isFirebaseAdminMode = adminToken === FIREBASE_ADMIN_TOKEN;

  const fetchMerchants = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      if (isFirebaseAdminMode) {
        const currentEmail = auth.currentUser?.email?.trim().toLowerCase();
        if (!auth.currentUser?.emailVerified || currentEmail !== ADMIN_AUTHORIZED_EMAIL.toLowerCase()) {
          onLogout();
          return;
        }
        const list = await adminListFirestoreWorkshops(200);
        setMerchants(list);
        return;
      }

      const { status, ok, data } = await apiFetchJson<{
        ok?: boolean;
        merchants?: MerchantSession[];
        error?: string;
      }>('/api/admin/merchants', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (status === 401) {
        onLogout();
        return;
      }
      if (!ok || !data.ok) {
        if (!silent) setError(data.error || 'تعذر تحميل قائمة الورش');
        return;
      }
      setMerchants(data.merchants ?? []);
    } catch (err) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : '';
        if (isFirebaseAdminMode && /permission-denied|insufficient permissions/i.test(msg)) {
          setError(
            'تم رفض الصلاحية من قواعد Firestore. يرجى تحديث قواعد الحماية (firestore.rules) في مشروع warsha-abu.'
          );
        } else {
          setError(
            isFirebaseAdminMode
              ? 'تعذر تحميل قائمة الورش من السحابة، تأكد من الاتصال بالإنترنت'
              : 'تعذر الاتصال بالخادم'
          );
        }
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [adminToken, isFirebaseAdminMode, onLogout]);

  useEffect(() => {
    void fetchMerchants();
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void fetchMerchants(true);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [fetchMerchants]);

  const counts = useMemo(() => {
    return {
      all: merchants.length,
      pending_payment: merchants.filter((m) => m.status === 'pending_payment').length,
      trial: merchants.filter((m) => m.status === 'trial').length,
      active: merchants.filter((m) => m.status === 'active').length,
    };
  }, [merchants]);

  const pendingRequests = useMemo(() => {
    return merchants.filter((m) => m.status === 'pending_payment');
  }, [merchants]);

  const filteredMerchants = useMemo(() => {
    if (filter === 'all') return merchants;
    return merchants.filter((m) => m.status === filter);
  }, [merchants, filter]);

  const handleLookupByPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupPhone.trim();
    if (!cleaned) return;
    setLookupBusy(true);
    setError(null);
    setNotice(null);
    try {
      const found = await lookupFirestoreMerchantByPhone(cleaned, '', null);
      if (!found) {
        setError('لم يتم العثور على ورشة مسجلة بهذا الرقم في قاعدة البيانات السحابية');
        return;
      }
      setMerchants((prev) => {
        const idx = prev.findIndex((m) => m.merchantId === found.merchantId);
        if (idx >= 0) {
          return prev.map((m, i) =>
            i === idx ? { ...found, id: m.id || found.id || found.merchantId } : m
          );
        }
        return [found, ...prev];
      });
      setFilter('all');
      setLookupPhone('');
      setNotice(`تم جلب حساب "${found.shopName}" (${found.phoneNumber})`);
    } catch {
      setError('تعذر البحث في قاعدة البيانات السحابية');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleConfirmPayment = async (merchant: MerchantSession, plan: PaidPlanDays) => {
    const rowKey = merchant.id || merchant.merchantId;
    if (!rowKey) return;
    setActionId(rowKey);
    setError(null);
    setNotice(null);
    try {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const currentExpMs = new Date(merchant.expiresAt).getTime();
      const baseMs = Number.isFinite(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
      const nextExpiresAt = new Date(baseMs + plan * 24 * 60 * 60 * 1000).toISOString();

      let nextMerchant: MerchantSession = {
        ...merchant,
        status: 'active',
        planDays: plan,
        activatedAt: nowIso,
        expiresAt: nextExpiresAt,
        pendingPlan: null,
        pendingAmount: null,
      };

      if (!isFirebaseAdminMode && merchant.id && merchant.id.startsWith('m_')) {
        try {
          const { status, ok, data } = await apiFetchJson<{
            ok?: boolean;
            merchant?: MerchantSession;
            error?: string;
          }>(`/api/admin/merchants/${encodeURIComponent(merchant.id)}/confirm-payment`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ plan }),
          });
          if (status === 401) {
            onLogout();
            return;
          }
          if (ok && data.ok && data.merchant) {
            nextMerchant = data.merchant;
          } else if (status !== 404) {
            setError(data.error || 'تعذر تأكيد الدفع');
            return;
          }
        } catch (err) {
          if (!isServerUnavailableError(err)) {
            throw err;
          }
        }
      }

      await adminUpdateMerchantInFirestore(nextMerchant);
      setMerchants((prev) =>
        prev.map((m) => ((m.id || m.merchantId) === rowKey ? nextMerchant : m))
      );
      setNotice(`تم تأكيد الدفع وتفعيل "${merchant.shopName}" لمدة ${plan} يوم`);
    } catch {
      setError('تعذر تأكيد الدفع، تأكد من الاتصال وحاول مرة أخرى');
    } finally {
      setActionId(null);
    }
  };

  const handleToggleSuspend = async (merchant: MerchantSession) => {
    const rowKey = merchant.id || merchant.merchantId;
    if (!rowKey) return;
    setActionId(rowKey);
    try {
      let nextMerchant: MerchantSession = {
        ...merchant,
        status:
          merchant.status === 'suspended'
            ? merchant.activatedAt
              ? 'active'
              : 'trial'
            : 'suspended',
      };

      if (!isFirebaseAdminMode && merchant.id && merchant.id.startsWith('m_')) {
        try {
          const { status, ok, data } = await apiFetchJson<{
            ok?: boolean;
            merchant?: MerchantSession;
          }>(`/api/admin/merchants/${encodeURIComponent(merchant.id)}/toggle`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          if (status === 401) {
            onLogout();
            return;
          }
          if (ok && data.ok && data.merchant) {
            nextMerchant = data.merchant;
          }
        } catch {
          // Proceed with Firestore update
        }
      }

      await adminUpdateMerchantInFirestore(nextMerchant);
      setMerchants((prev) =>
        prev.map((m) => ((m.id || m.merchantId) === rowKey ? nextMerchant : m))
      );
    } catch {
      setError('تعذر تحديث حالة الحساب');
    } finally {
      setActionId(null);
    }
  };

  const handleResetDevice = async (merchant: MerchantSession) => {
    const rowKey = merchant.id || merchant.merchantId;
    if (!rowKey) return;
    setActionId(rowKey);
    try {
      let nextMerchant: MerchantSession = {
        ...merchant,
        deviceId: '',
        deviceFingerprint: null,
      };

      if (!isFirebaseAdminMode && merchant.id && merchant.id.startsWith('m_')) {
        try {
          const { status, ok, data } = await apiFetchJson<{
            ok?: boolean;
            merchant?: MerchantSession;
          }>(`/api/admin/merchants/${encodeURIComponent(merchant.id)}/reset-device`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          if (status === 401) {
            onLogout();
            return;
          }
          if (ok && data.ok && data.merchant) {
            nextMerchant = data.merchant;
          }
        } catch {
          // Proceed with Firestore update
        }
      }

      await adminUpdateMerchantInFirestore(nextMerchant);
      setMerchants((prev) =>
        prev.map((m) => ((m.id || m.merchantId) === rowKey ? nextMerchant : m))
      );
      setNotice(`تم فك ربط جهاز "${merchant.shopName}" بنجاح`);
    } catch {
      setError('تعذر فك ربط الجهاز');
    } finally {
      setActionId(null);
    }
  };

  const handleChangeMasterCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setMasterChangeErr(null);

    if (newMasterCode.trim().length < 8) {
      setMasterChangeErr('كلمة مرور الأدمن الجديدة يجب أن تكون 8 أحرف أو أرقام على الأقل');
      return;
    }
    if (newMasterCode.trim().toLowerCase() !== confirmMasterCode.trim().toLowerCase()) {
      setMasterChangeErr('كلمة المرور الجديدة وتأكيدها غير متطابقتين');
      return;
    }

    setChangingMaster(true);
    try {
      const { ok, data } = await apiFetchJson<{
        ok?: boolean;
        newToken?: string;
        error?: string;
      }>('/api/admin/change-master-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentCode: currentMasterCode.trim(),
          newCode: newMasterCode.trim(),
        }),
      });
      if (!ok || !data.ok || !data.newToken) {
        setMasterChangeErr(data.error || 'تعذر تغيير كود الأدمن');
        return;
      }

      onTokenRotated(data.newToken);
      setCurrentMasterCode('');
      setNewMasterCode('');
      setConfirmMasterCode('');
      setNotice('تم تغيير كود الأدمن بنجاح');
      setShowChangeMasterModal(false);
    } catch {
      setMasterChangeErr('تعذر الاتصال بالخادم');
    } finally {
      setChangingMaster(false);
    }
  };

  const renderStatusBadge = (status: MerchantSubscriptionStatus, expiresAt: string) => {
    const expired = new Date(expiresAt).getTime() <= Date.now();
    if (status === 'pending_payment') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-extrabold">
          <Clock className="w-3.5 h-3.5" />
          <span>بانتظار تأكيد الدفع</span>
        </span>
      );
    }
    if (status === 'active') {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold ${
            expired ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-[#1A7F4B]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{expired ? 'مفعل (منتهي)' : 'مفعل'}</span>
        </span>
      );
    }
    if (status === 'suspended') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-xs font-extrabold">
          <Ban className="w-3.5 h-3.5" />
          <span>موقوف</span>
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold ${
          expired ? 'bg-red-100 text-red-700' : 'bg-sky-100 text-sky-800'
        }`}
      >
        <Clock className="w-3.5 h-3.5" />
        <span>{expired ? 'تجربة مجانية (منتهية)' : 'تجربة مجانية'}</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] pb-10" dir="rtl">
      <header className="sticky top-0 z-30 bg-[#1A7F4B] text-white shadow-sm">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-3 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex-1 flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold leading-tight truncate">
                لوحة الأدمن — ورشة الإصلاح
              </h1>
              <p className="text-[11px] sm:text-xs text-white/85 font-semibold truncate">
                {isFirebaseAdminMode
                  ? 'وضع السحابة المجاني (Google Auth) — تأكيد مدفوعات 90 / 180 يوم'
                  : 'إدارة الورش وتأكيد مدفوعات محفظة جيب (90 / 180 يوم)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-5 space-y-4">
        {notice && (
          <div className="bg-[#1A7F4B] text-white rounded-[16px] p-4 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <p className="text-sm font-extrabold">{notice}</p>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-[16px] p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <p className="text-sm font-extrabold">{error}</p>
          </div>
        )}

        {/* Top Admin Controls */}
        <div className={isFirebaseAdminMode ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
          <button
            type="button"
            onClick={() => void fetchMerchants()}
            className="min-h-[54px] px-4 rounded-[16px] bg-white border border-slate-200 text-slate-900 font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-transform"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث القائمة</span>
          </button>

          {!isFirebaseAdminMode && (
            <button
              type="button"
              onClick={() => {
                setMasterChangeErr(null);
                setShowChangeMasterModal(true);
              }}
              className="min-h-[54px] px-4 rounded-[16px] bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-transform"
            >
              <KeyRound className="w-4 h-4" />
              <span>تغيير كود الأدمن</span>
            </button>
          )}
        </div>

        {/* Lookup cloud merchant directly by phone number */}
        <form
          onSubmit={handleLookupByPhone}
          className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Phone className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="tel"
              inputMode="tel"
              value={lookupPhone}
              onChange={(e) => setLookupPhone(e.target.value)}
              placeholder="بحث / تفعيل ورشة برقم الموبايل..."
              className="w-full min-h-[44px] pr-9 pl-3 rounded-[12px] border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
            />
          </div>
          <button
            type="submit"
            disabled={lookupBusy || !lookupPhone.trim()}
            className="min-h-[44px] px-4 rounded-[12px] bg-[#1A7F4B] text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            <span>{lookupBusy ? 'جاري البحث...' : 'جلب الحساب'}</span>
          </button>
        </form>

        {/* Dedicated Pending Payment Requests Section (Admin-only) */}
        <section className="bg-white rounded-[16px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] border border-amber-200 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  طلبات الدفع بانتظار التأكيد ({pendingRequests.length})
                </h2>
                <p className="text-xs font-semibold text-slate-500">
                  تظهر هنا تلقائياً فور ضغط صاحب الورشة على &quot;لقد قمت بالدفع&quot; (مرئية للأدمن فقط)
                </p>
              </div>
            </div>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="bg-slate-50 rounded-[12px] p-4 text-xs font-bold text-slate-500 text-center">
              لا توجد طلبات دفع بانتظار التأكيد حالياً
            </div>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((reqItem) => {
                const isBusy = actionId === (reqItem.id || reqItem.merchantId);
                const requestedPlan = reqItem.pendingPlan === 180 ? 180 : 90;
                const requestedAmount =
                  reqItem.pendingAmount ?? (requestedPlan === 180 ? 5000 : 3500);

                return (
                  <div
                    key={`pending-${reqItem.id || reqItem.merchantId}`}
                    className="bg-amber-50/70 border border-amber-200 rounded-[14px] p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <span className="text-slate-500 font-bold block">اسم الفني / الورشة</span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {reqItem.ownerName} — {reqItem.shopName}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">رقم الموبايل</span>
                        <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {reqItem.phoneNumber}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">الباقة والمبلغ</span>
                        <span className="text-sm font-extrabold text-[#1A7F4B]">
                          باقة {requestedPlan} يوم — {requestedAmount.toLocaleString('en-US')} ريال
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">وقت الدفع</span>
                        <span className="text-sm font-extrabold text-slate-800">
                          {formatPaymentDateTime(reqItem.paymentReportedAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmPayment(reqItem, 90)}
                        className={`min-h-[44px] px-4 rounded-[12px] text-xs font-extrabold flex items-center gap-1.5 transition-transform active:scale-[0.98] disabled:opacity-60 ${
                          requestedPlan === 90
                            ? 'bg-[#1A7F4B] text-white shadow-xs'
                            : 'bg-white text-[#1A7F4B] border border-[#1A7F4B]/30'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تأكيد الدفع (90 يوم)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmPayment(reqItem, 180)}
                        className={`min-h-[44px] px-4 rounded-[12px] text-xs font-extrabold flex items-center gap-1.5 transition-transform active:scale-[0.98] disabled:opacity-60 ${
                          requestedPlan === 180
                            ? 'bg-[#1A7F4B] text-white shadow-xs'
                            : 'bg-white text-[#1A7F4B] border border-[#1A7F4B]/30'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تأكيد الدفع (180 يوم)</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Status Filter Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          {(
            [
              { id: 'all', label: `الكل (${counts.all})` },
              { id: 'pending_payment', label: `بانتظار التأكيد (${counts.pending_payment})` },
              { id: 'trial', label: `تجربة مجانية (${counts.trial})` },
              { id: 'active', label: `مفعل (${counts.active})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[44px] px-3 rounded-[12px] text-xs font-extrabold transition-colors ${
                filter === tab.id
                  ? 'bg-[#1A7F4B] text-white'
                  : tab.id === 'pending_payment' && counts.pending_payment > 0
                    ? 'bg-amber-50 text-amber-800'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Workshops List */}
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900">
            قائمة الورش المسجلة ({filteredMerchants.length})
          </h2>

          {loading ? (
            <div className="bg-white rounded-[16px] p-6 text-sm font-bold text-slate-500">
              جاري التحميل...
            </div>
          ) : filteredMerchants.length === 0 ? (
            <div className="bg-white rounded-[16px] p-6 text-sm font-bold text-slate-500 text-center">
              لا توجد ورش في هذا القسم حالياً
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMerchants.map((merchant) => {
                const isBusy = actionId === (merchant.id || merchant.merchantId);
                const remainingDays =
                  typeof merchant.remainingDays === 'number'
                    ? merchant.remainingDays
                    : Math.max(
                        0,
                        Math.ceil((new Date(merchant.expiresAt).getTime() - Date.now()) / 86400000)
                      );

                return (
                  <div
                    key={merchant.id || merchant.merchantId}
                    className={`bg-white rounded-[16px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3.5 border ${
                      merchant.status === 'pending_payment'
                        ? 'border-amber-300'
                        : 'border-transparent'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                            <Store className="w-4 h-4 text-[#1A7F4B] shrink-0" />
                            <span>{merchant.shopName}</span>
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            ({merchant.ownerName})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            <span>{merchant.phoneNumber}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                            <span>{merchant.businessType}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                            <span>{merchant.deviceId ? 'جهاز مربوط' : 'غير مربوط'}</span>
                          </span>
                        </div>
                      </div>

                      {renderStatusBadge(merchant.status, merchant.expiresAt)}
                    </div>

                    {/* Subscription & Payment Details */}
                    <div className="bg-slate-50 rounded-[12px] p-3 text-xs font-bold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        الباقة الحالية: {merchant.planDays} يوم ·{' '}
                        {remainingDays > 0
                          ? `متبقي ${remainingDays} يوم (ينتهي ${formatArabicDate(merchant.expiresAt)})`
                          : `منتهية منذ ${formatArabicDate(merchant.expiresAt)}`}
                      </span>
                      {merchant.status === 'pending_payment' && merchant.pendingPlan && (
                        <span className="text-amber-800 font-extrabold">
                          طلب دفع: باقة {merchant.pendingPlan} يوم (
                          {(merchant.pendingAmount ?? (merchant.pendingPlan === 90 ? 3500 : 5000)).toLocaleString(
                            'en-US'
                          )}{' '}
                          ريال) · وقت الدفع: {formatPaymentDateTime(merchant.paymentReportedAt)}
                        </span>
                      )}
                    </div>

                    {/* Confirm Payment & Admin Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmPayment(merchant, 90)}
                        className={`min-h-[44px] px-4 rounded-[12px] text-xs font-extrabold flex items-center gap-1.5 transition-transform active:scale-[0.98] disabled:opacity-60 ${
                          merchant.status === 'pending_payment' && merchant.pendingPlan === 90
                            ? 'bg-[#1A7F4B] text-white shadow-xs'
                            : 'bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تأكيد الدفع (90 يوم)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmPayment(merchant, 180)}
                        className={`min-h-[44px] px-4 rounded-[12px] text-xs font-extrabold flex items-center gap-1.5 transition-transform active:scale-[0.98] disabled:opacity-60 ${
                          merchant.status === 'pending_payment' && merchant.pendingPlan === 180
                            ? 'bg-[#1A7F4B] text-white shadow-xs'
                            : 'bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تأكيد الدفع (180 يوم)</span>
                      </button>

                      {merchant.deviceId && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResetDevice(merchant)}
                          className="min-h-[44px] px-3 rounded-[12px] bg-amber-50 text-amber-800 text-xs font-extrabold flex items-center gap-1"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>فك الربط</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleSuspend(merchant)}
                        className={`min-h-[44px] px-3 rounded-[12px] text-xs font-extrabold flex items-center gap-1 ${
                          merchant.status === 'suspended'
                            ? 'bg-emerald-50 text-[#1A7F4B]'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{merchant.status === 'suspended' ? 'إعادة تفعيل' : 'إيقاف'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Change Admin Code Modal */}
      {showChangeMasterModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleChangeMasterCode}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">تغيير كود الأدمن</h3>
              <button
                type="button"
                onClick={() => setShowChangeMasterModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {masterChangeErr && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-[12px] p-3 text-xs font-extrabold">
                {masterChangeErr}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">كود الأدمن الحالي</label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={currentMasterCode}
                onChange={(e) => setCurrentMasterCode(e.target.value)}
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">
                كود الأدمن الجديد (8 أحرف/أرقام فأكثر)
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={newMasterCode}
                onChange={(e) => setNewMasterCode(e.target.value)}
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">تأكيد الكود الجديد</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmMasterCode}
                onChange={(e) => setConfirmMasterCode(e.target.value)}
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <button
              type="submit"
              disabled={changingMaster}
              className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base disabled:opacity-60"
            >
              {changingMaster ? 'جاري التحديث...' : 'حفظ كود الأدمن الجديد'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
