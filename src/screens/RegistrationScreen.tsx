import React, { useEffect, useState } from 'react';
import {
  Wrench,
  User,
  Phone,
  Briefcase,
  AlertTriangle,
  Sparkles,
  BookOpen,
  Download,
  Lock,
  UserCheck,
  Monitor,
} from 'lucide-react';
import {
  fetchSecurityConfigsFromFirestore,
  lookupFirestoreDeviceTrial,
  lookupFirestoreMerchantByPhone,
  syncMerchantAccountToFirestore,
  syncSecurityConfigToFirestore,
  type MerchantSession,
} from '../services/shopStore';
import { apiFetchJson, isServerUnavailableError } from '../lib/api';
import {
  isDesktopComputerDevice,
  resolveDeviceIdentity,
} from '../lib/deviceIdentity';
import { deriveMerchantIdFromPhone, normalizePhoneNumber } from '../lib/merchantId';
import {
  applyRemoteAccountantPinConfig,
  applyRemoteOwnerPinConfig,
  getAccountantPinConfig,
  getOwnerPinConfig,
  isAccountantDeviceAuthorized,
  saveMerchantPin,
  setSavedAccountantMode,
  verifyConfigPinHash,
} from '../lib/pinLock';
import { normalizeArabicText, toAsciiDigits } from '../lib/smartPurchaseParser';
import { useSecretTap } from '../lib/useSecretTap';
import { YemeniShopIcon } from '../components/YemeniShopIcon';

interface RegistrationScreenProps {
  initialError?: string | null;
  onRegistered: (merchant: MerchantSession) => void;
  onExpiredDevice: (lockedMerchant: MerchantSession) => void;
  onOpenAdminLogin: () => void;
  onOpenGuide?: () => void;
  onOpenInstall?: () => void;
}

const BUSINESS_TYPES = [
  'صيانة طاقة شمسية وانفرترات',
  'صيانة مضخات ومحركات',
  'صيانة أجهزة منزلية وتبريد',
  'صيانة إلكترونيات ورسيفرات',
  'ورشة صيانة كهربائية شاملة',
  'صيانة جوالات وكمبيوتر',
  'أخرى',
];

export const RegistrationScreen: React.FC<RegistrationScreenProps> = ({
  initialError = null,
  onRegistered,
  onExpiredDevice,
  onOpenAdminLogin,
  onOpenGuide,
  onOpenInstall,
}) => {
  const [mode, setMode] = useState<'register' | 'owner_login' | 'accountant_login'>('register');
  const [ownerName, setOwnerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [shopName, setShopName] = useState('');
  const [businessType, setBusinessType] = useState('صيانة طاقة شمسية وانفرترات');
  const [customBusinessType, setCustomBusinessType] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const handleLogoTap = useSecretTap(onOpenAdminLogin, 5);
  const isDesktop = isDesktopComputerDevice();

  const resolvedBusinessType =
    businessType === 'أخرى' ? customBusinessType.trim() || 'صيانة عامة' : businessType;

  // Check silently on mount if this device already finished its period earlier
  useEffect(() => {
    let active = true;
    const checkExistingDeviceLock = async () => {
      try {
        const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
        if (!active || !navigator.onLine) return;

        const existingTrial = await lookupFirestoreDeviceTrial(deviceId, deviceFingerprint);
        if (!active || !existingTrial) return;

        const trialExpired = Date.parse(existingTrial.trialExpiresAt) <= Date.now();
        if (!trialExpired) return;

        if (existingTrial.phoneNumber) {
          const remoteMerchant = await lookupFirestoreMerchantByPhone(
            existingTrial.phoneNumber,
            deviceId,
            deviceFingerprint
          );
          if (!active) return;
          if (remoteMerchant) {
            if (
              remoteMerchant.status === 'active' &&
              Date.parse(remoteMerchant.expiresAt) > Date.now()
            ) {
              return;
            }
            onExpiredDevice({
              ...remoteMerchant,
              deviceId,
              deviceFingerprint,
            });
            return;
          }
        }

        onExpiredDevice({
          merchantId: existingTrial.merchantId,
          ownerName: existingTrial.shopName || 'فني',
          phoneNumber: existingTrial.phoneNumber || '',
          shopName: existingTrial.shopName || 'ورشة الإصلاح',
          businessType: 'صيانة عامة',
          deviceId,
          deviceFingerprint,
          status: 'trial',
          planDays: 15,
          registeredAt: existingTrial.trialStartedAt,
          expiresAt: existingTrial.trialExpiresAt,
        });
      } catch {
        // Silent check
      }
    };

    void checkExistingDeviceLock();
    return () => {
      active = false;
    };
  }, [onExpiredDevice]);

  const resolveMerchantByPhone = async (
    cleanPhone: string,
    deviceId: string,
    deviceFingerprint: string
  ): Promise<{ merchant: MerchantSession | null; apiError?: string }> => {
    let resolvedMerchant: MerchantSession | null = null;
    let apiError: string | undefined;

    try {
      const { status, ok, data } = await apiFetchJson<{
        ok?: boolean;
        notFound?: boolean;
        merchant?: MerchantSession;
        error?: string;
      }>('/api/merchants/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: cleanPhone,
          deviceId,
          deviceFingerprint,
        }),
      });

      if (ok && data.ok && data.merchant) {
        resolvedMerchant = {
          ...data.merchant,
          deviceId: data.merchant.deviceId || deviceId,
          deviceFingerprint: data.merchant.deviceFingerprint || deviceFingerprint,
        };
      } else if (status !== 404 && !data.notFound) {
        apiError = data.error || 'تعذر الدخول حالياً، حاول مرة أخرى';
      }
    } catch {
      // Fallback to Firestore lookup
    }

    if (!resolvedMerchant && !apiError) {
      const recovered = await lookupFirestoreMerchantByPhone(
        cleanPhone,
        deviceId,
        deviceFingerprint
      );
      if (recovered) {
        resolvedMerchant = {
          ...recovered,
          deviceId,
          deviceFingerprint,
        };
        try {
          const { ok: syncOk, data: syncData } = await apiFetchJson<{
            ok?: boolean;
            merchant?: MerchantSession;
          }>('/api/merchants/sync-record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...resolvedMerchant,
              deviceId,
              deviceFingerprint,
            }),
          });
          if (syncOk && syncData.ok && syncData.merchant) {
            resolvedMerchant = {
              ...syncData.merchant,
              deviceId: syncData.merchant.deviceId || deviceId,
              deviceFingerprint: syncData.merchant.deviceFingerprint || deviceFingerprint,
            };
          }
        } catch {
          // Continue smoothly with recovered account
        }
      }
    }

    return { merchant: resolvedMerchant, apiError };
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOwner = ownerName.trim();
    const cleanPhone = phoneNumber.trim();
    const normalizedPhone = normalizePhoneNumber(cleanPhone);
    const cleanPin = toAsciiDigits(pinCode).replace(/\D+/g, '');

    if (!cleanOwner) {
      setError('أدخل اسم صاحب الورشة');
      return;
    }
    if (!normalizedPhone || normalizedPhone.length < 8) {
      setError('أدخل رقم تلفون صحيح (8 أرقام على الأقل)');
      return;
    }
    if (cleanPin.length !== 4) {
      setError('أدخل رمز القفل الشخصي المكون من 4 أرقام');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
      const { merchant: resolvedMerchant, apiError } = await resolveMerchantByPhone(
        cleanPhone,
        deviceId,
        deviceFingerprint
      );

      if (apiError) {
        setError(apiError);
        return;
      }

      if (!resolvedMerchant) {
        setMode('register');
        setError('هذا الرقم غير مسجل بعد — أكمل بيانات ورشتك للمتابعة');
        return;
      }

      // Verify owner name matches registered workshop owner name
      const remoteOwnerNorm = normalizeArabicText(resolvedMerchant.ownerName || '');
      const enteredOwnerNorm = normalizeArabicText(cleanOwner);
      if (remoteOwnerNorm && remoteOwnerNorm !== 'فني' && remoteOwnerNorm !== enteredOwnerNorm) {
        setError('الاسم المدخل غير مطابق لاسم صاحب الورشة المسجل');
        return;
      }

      const { ownerPin: remoteOwnerPin, accountantCfg: remoteAcctCfg } =
        await fetchSecurityConfigsFromFirestore(resolvedMerchant.merchantId);
      const localOwnerPin = getOwnerPinConfig(resolvedMerchant.merchantId);
      const effectiveOwnerPin =
        remoteOwnerPin?.enabled
          ? remoteOwnerPin
          : localOwnerPin?.enabled
            ? localOwnerPin
            : null;

      if (effectiveOwnerPin) {
        const pinValid = await verifyConfigPinHash(
          resolvedMerchant.merchantId,
          effectiveOwnerPin,
          cleanPin,
          'owner'
        );
        if (!pinValid) {
          setError('رمز القفل الشخصي غير صحيح');
          return;
        }
        applyRemoteOwnerPinConfig(resolvedMerchant.merchantId, effectiveOwnerPin);
        if (!remoteOwnerPin?.enabled) {
          void syncSecurityConfigToFirestore(
            resolvedMerchant.merchantId,
            'owner_pin',
            effectiveOwnerPin
          );
        }
      } else {
        // First time setting personal PIN on this account during login
        const createdPinCfg = await saveMerchantPin(resolvedMerchant.merchantId, cleanPin);
        void syncSecurityConfigToFirestore(
          resolvedMerchant.merchantId,
          'owner_pin',
          createdPinCfg
        );
      }

      if (remoteAcctCfg) {
        applyRemoteAccountantPinConfig(resolvedMerchant.merchantId, remoteAcctCfg);
      }

      setSavedAccountantMode(resolvedMerchant.merchantId, false);
      const syncedMerchant = await syncMerchantAccountToFirestore(
        {
          ...resolvedMerchant,
          ownerName:
            resolvedMerchant.ownerName && resolvedMerchant.ownerName !== 'فني'
              ? resolvedMerchant.ownerName
              : cleanOwner,
        },
        deviceFingerprint
      );
      onRegistered(syncedMerchant);
    } catch {
      setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
    } finally {
      setLoading(false);
    }
  };

  const handleAccountantLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDesktopComputerDevice()) {
      setError('دخول المحاسب متاح فقط من جهاز الكمبيوتر المثبت فيه التطبيق');
      return;
    }

    const cleanPhone = phoneNumber.trim();
    const normalizedPhone = normalizePhoneNumber(cleanPhone);
    const cleanPin = toAsciiDigits(pinCode).replace(/\D+/g, '');

    if (!normalizedPhone || normalizedPhone.length < 8) {
      setError('أدخل رقم تلفون صاحب الورشة المربوط');
      return;
    }
    if (cleanPin.length !== 4) {
      setError('أدخل كود المحاسب المكون من 4 أرقام');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
      const { merchant: resolvedMerchant, apiError } = await resolveMerchantByPhone(
        cleanPhone,
        deviceId,
        deviceFingerprint
      );

      if (apiError) {
        setError(apiError);
        return;
      }

      if (!resolvedMerchant) {
        setError('لا توجد ورشة مسجلة برقم التلفون المدخل');
        return;
      }

      const { ownerPin: remoteOwnerPin, accountantCfg: remoteAcctCfg } =
        await fetchSecurityConfigsFromFirestore(resolvedMerchant.merchantId);
      const localAcctCfg = getAccountantPinConfig(resolvedMerchant.merchantId);
      const effectiveAcctCfg =
        remoteAcctCfg?.enabled
          ? remoteAcctCfg
          : localAcctCfg?.enabled
            ? localAcctCfg
            : null;

      if (!effectiveAcctCfg || !effectiveAcctCfg.enabled) {
        setError('كود المحاسب غير مفعّل من صاحب الورشة');
        return;
      }

      if (
        effectiveAcctCfg.linkedPhone &&
        normalizePhoneNumber(effectiveAcctCfg.linkedPhone) !== normalizedPhone
      ) {
        setError('كود المحاسب غير مربوط بهذا الرقم');
        return;
      }

      const pinMatches = await verifyConfigPinHash(
        resolvedMerchant.merchantId,
        effectiveAcctCfg,
        cleanPin,
        'accountant'
      );
      if (!pinMatches) {
        setError('كود المحاسب غير صحيح');
        return;
      }

      const authCheck = isAccountantDeviceAuthorized(
        resolvedMerchant.merchantId,
        deviceId,
        deviceFingerprint,
        effectiveAcctCfg
      );
      if (!authCheck.allowed) {
        setError(authCheck.reason || 'دخول المحاسب مسموح فقط من جهاز الكمبيوتر المثبت فيه التطبيق');
        return;
      }

      const updatedAcctCfg = authCheck.needsBinding
        ? {
            ...effectiveAcctCfg,
            linkedPhone: effectiveAcctCfg.linkedPhone || normalizedPhone,
            boundDeviceId: deviceId,
            boundDeviceFingerprint: deviceFingerprint || null,
            updatedAt: new Date().toISOString(),
          }
        : effectiveAcctCfg;

      if (remoteOwnerPin) {
        applyRemoteOwnerPinConfig(resolvedMerchant.merchantId, remoteOwnerPin);
      }
      applyRemoteAccountantPinConfig(resolvedMerchant.merchantId, updatedAcctCfg);
      if (authCheck.needsBinding || !remoteAcctCfg?.enabled) {
        void syncSecurityConfigToFirestore(
          resolvedMerchant.merchantId,
          'accountant_cfg',
          updatedAcctCfg
        );
      }

      setSavedAccountantMode(resolvedMerchant.merchantId, true);
      onRegistered(resolvedMerchant);
    } catch {
      setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOwner = ownerName.trim();
    const cleanPhone = phoneNumber.trim();
    const normalizedPhone = normalizePhoneNumber(cleanPhone);
    const cleanShop = shopName.trim();

    if (!cleanOwner) {
      setError('أدخل اسمك أولاً');
      return;
    }
    if (!normalizedPhone || normalizedPhone.length < 8) {
      setError('أدخل رقم موبايل صحيح (8 أرقام على الأقل)');
      return;
    }
    if (!cleanShop) {
      setError('أدخل اسم الورشة');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { deviceId, deviceFingerprint } = await resolveDeviceIdentity();
      const canonicalMerchantId = await deriveMerchantIdFromPhone(normalizedPhone);

      // 1. Check if this phone already exists in Firestore (never hijack existing PIN-protected accounts)
      const existingPhoneAccount = await lookupFirestoreMerchantByPhone(
        cleanPhone,
        deviceId,
        deviceFingerprint
      );
      if (existingPhoneAccount) {
        const { ownerPin } = await fetchSecurityConfigsFromFirestore(existingPhoneAccount.merchantId);
        if (ownerPin?.enabled) {
          setMode('owner_login');
          setError('هذا الرقم مسجل مسبقاً — سجل الدخول برقم تلفونك ورمز قفلك الشخصي واسمك');
          return;
        }
        const updatedSession: MerchantSession = {
          ...existingPhoneAccount,
          ownerName: cleanOwner,
          shopName: cleanShop,
          businessType: resolvedBusinessType,
          deviceId,
          deviceFingerprint,
        };
        try {
          await apiFetchJson('/api/merchants/sync-record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedSession),
          });
        } catch {
          // ignore
        }
        void syncMerchantAccountToFirestore(updatedSession, deviceFingerprint);
        setSavedAccountantMode(updatedSession.merchantId, false);
        onRegistered(updatedSession);
        return;
      }

      // 2. Check if this device already consumed a trial in Firestore
      const existingDeviceTrial = await lookupFirestoreDeviceTrial(deviceId, deviceFingerprint);
      if (existingDeviceTrial && existingDeviceTrial.merchantId !== canonicalMerchantId) {
        const trialExpired = Date.parse(existingDeviceTrial.trialExpiresAt) <= Date.now();
        if (trialExpired) {
          onExpiredDevice({
            merchantId: existingDeviceTrial.merchantId,
            ownerName: cleanOwner,
            phoneNumber: existingDeviceTrial.phoneNumber || normalizedPhone,
            shopName: existingDeviceTrial.shopName || cleanShop,
            businessType: resolvedBusinessType,
            deviceId,
            deviceFingerprint,
            status: 'trial',
            planDays: 15,
            registeredAt: existingDeviceTrial.trialStartedAt,
            expiresAt: existingDeviceTrial.trialExpiresAt,
          });
          return;
        }
        setMode('owner_login');
        setError('هذا الجهاز مسجل مسبقاً، يرجى الدخول بحساب صاحب الورشة');
        return;
      }

      // 3. Register on server (or fall back directly to Firestore when API server is unavailable)
      let finalSession: MerchantSession | null = null;
      let serverHandled = false;

      try {
        const { ok, data } = await apiFetchJson<{
          ok?: boolean;
          trialExpired?: boolean;
          deviceAlreadyRegistered?: boolean;
          lockedMerchant?: MerchantSession;
          merchant?: MerchantSession;
          error?: string;
        }>('/api/merchants/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ownerName: cleanOwner,
            phoneNumber: cleanPhone,
            shopName: cleanShop,
            businessType: resolvedBusinessType,
            deviceId,
            deviceFingerprint,
          }),
        });

        serverHandled = true;

        if (data.trialExpired && data.lockedMerchant) {
          void syncMerchantAccountToFirestore(
            { ...data.lockedMerchant, deviceId, deviceFingerprint },
            deviceFingerprint
          );
          onExpiredDevice({
            ...data.lockedMerchant,
            deviceId,
            deviceFingerprint,
          });
          return;
        }

        if (data.deviceAlreadyRegistered) {
          setMode('owner_login');
          setError(data.error || 'هذا الجهاز مسجل مسبقاً، يرجى الدخول بحساب صاحب الورشة');
          return;
        }

        if (!ok || !data.ok || !data.merchant) {
          setError(data.error || 'تعذر إكمال التسجيل، حاول مرة أخرى');
          return;
        }

        finalSession = {
          ...data.merchant,
          deviceId: data.merchant.deviceId || deviceId,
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
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const trialExpiresAt = new Date(nowMs + 15 * 24 * 60 * 60 * 1000).toISOString();
        finalSession = {
          id: canonicalMerchantId,
          merchantId: canonicalMerchantId,
          ownerName: cleanOwner,
          phoneNumber: normalizedPhone,
          shopName: cleanShop,
          businessType: resolvedBusinessType,
          deviceId,
          deviceFingerprint,
          status: 'trial',
          planDays: 15,
          registeredAt: nowIso,
          expiresAt: trialExpiresAt,
          pendingPlan: null,
          pendingAmount: null,
          paymentReportedAt: null,
          activatedAt: null,
        };
        finalSession = await syncMerchantAccountToFirestore(finalSession, deviceFingerprint, {
          strict: true,
        });
      } else if (finalSession) {
        finalSession = await syncMerchantAccountToFirestore(finalSession, deviceFingerprint);
      }

      if (finalSession) {
        setSavedAccountantMode(finalSession.merchantId, false);
        onRegistered(finalSession);
      }
    } catch {
      setError('تأكد من الاتصال بالإنترنت وحاول مرة أخرى');
    } finally {
      setLoading(false);
    }
  };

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
          <h1 className="text-2xl font-extrabold text-slate-900">ورشة الإصلاح</h1>
          <p className="text-sm font-semibold text-slate-600">
            {mode === 'register'
              ? 'سجّل بيانات ورشتك وابدأ إدارة الصيانة والقطع مباشرة'
              : mode === 'owner_login'
                ? 'دخول صاحب الورشة من أي جهاز برقم التلفون ورمز القفل والاسم'
                : 'دخول المحاسب من جهاز الكمبيوتر المثبت فيه التطبيق'}
          </p>
        </div>

        {/* Mode Switch: New Workshop | Owner Login | Accountant Login */}
        <div className="grid grid-cols-3 gap-1 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[44px] px-1 rounded-[12px] text-[11px] sm:text-xs font-extrabold transition-colors ${
              mode === 'register'
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ورشة جديدة
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('owner_login');
              setPinCode('');
              setError(null);
            }}
            className={`min-h-[44px] px-1 rounded-[12px] text-[11px] sm:text-xs font-extrabold transition-colors ${
              mode === 'owner_login'
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            صاحب الورشة
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('accountant_login');
              setPinCode('');
              setError(null);
            }}
            className={`min-h-[44px] px-1 rounded-[12px] text-[11px] sm:text-xs font-extrabold transition-colors ${
              mode === 'accountant_login'
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            دخول المحاسب
          </button>
        </div>

        {mode === 'register' && (
          <div className="bg-emerald-50 border border-[#1A7F4B]/20 rounded-[16px] p-3.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1A7F4B] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#1A7F4B]">نظام إدارة ورشة الصيانة المستقل</p>
              <p className="text-xs font-semibold text-slate-600">
                سجّل أجهزة التصليح وقطع الغيار والديون بكل سهولة وأمان
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-[16px] p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <p className="text-sm font-extrabold leading-relaxed">{error}</p>
          </div>
        )}

        {mode === 'owner_login' ? (
          <form
            onSubmit={handleOwnerLogin}
            className="bg-white rounded-[16px] p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.05)] space-y-4"
          >
            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">اسم صاحب الورشة</label>
              <div className="relative">
                <User className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="الاسم المسجل في الورشة"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">رقم التلفون</label>
              <div className="relative">
                <Phone className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  minLength={8}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="777123456"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">
                رمز القفل الشخصي (4 أرقام)
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={pinCode}
                  onChange={(e) =>
                    setPinCode(toAsciiDigits(e.target.value).replace(/\D+/g, '').slice(0, 4))
                  }
                  placeholder="••••"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-xl tracking-[0.4em] font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[56px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {loading ? 'جاري الدخول...' : 'دخول صاحب الورشة'}
            </button>
          </form>
        ) : mode === 'accountant_login' ? (
          <form
            onSubmit={handleAccountantLogin}
            className="bg-white rounded-[16px] p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.05)] space-y-4"
          >
            {!isDesktop && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-[14px] p-3.5 flex items-start gap-2.5">
                <Monitor className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <p className="text-xs font-extrabold leading-relaxed">
                  دخول المحاسب متاح فقط من جهاز الكمبيوتر المثبت فيه التطبيق.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">
                رقم تلفون صاحب الورشة المربوط
              </label>
              <div className="relative">
                <Phone className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  minLength={8}
                  disabled={!isDesktop}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="777123456"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B] disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">
                كود المحاسب (4 أرقام)
              </label>
              <div className="relative">
                <UserCheck className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  disabled={!isDesktop}
                  value={pinCode}
                  onChange={(e) =>
                    setPinCode(toAsciiDigits(e.target.value).replace(/\D+/g, '').slice(0, 4))
                  }
                  placeholder="••••"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-xl tracking-[0.4em] font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B] disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !isDesktop}
              className="w-full min-h-[56px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg active:scale-[0.98] transition-transform disabled:opacity-50"
            >
              {loading ? 'جاري التحقق...' : 'دخول المحاسب'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-[16px] p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.05)] space-y-4"
          >
            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">الاسم</label>
              <div className="relative">
                <User className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="مثال: أبو محمد"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">رقم الموبايل</label>
              <div className="relative">
                <Phone className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  minLength={8}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="777123456"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-extrabold text-slate-800">اسم الورشة</label>
              <div className="relative">
                <Wrench className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="مثال: ورشة النور للصيانة"
                  className="w-full min-h-[52px] pr-11 pl-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
                <Briefcase className="w-4 h-4 text-slate-400" />
                <span>تخصص الورشة</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {BUSINESS_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setBusinessType(type)}
                    className={`min-h-[44px] px-3 rounded-[12px] text-xs font-extrabold border transition-colors ${
                      businessType === type
                        ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {businessType === 'أخرى' && (
                <input
                  type="text"
                  maxLength={60}
                  value={customBusinessType}
                  onChange={(e) => setCustomBusinessType(e.target.value)}
                  placeholder="اكتب تخصص الورشة"
                  className="w-full min-h-[48px] px-4 rounded-[12px] border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[56px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {loading ? 'جاري التسجيل...' : 'ابدأ الاستخدام'}
            </button>
          </form>
        )}

        {(onOpenGuide || onOpenInstall) && (
          <div className="grid grid-cols-2 gap-2">
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                className="min-h-[44px] px-3 rounded-[14px] bg-white border border-slate-200 text-[#1A7F4B] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-[0_1px_6px_rgba(0,0,0,0.03)]"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>دليل الاستخدام بالصور</span>
              </button>
            )}
            {onOpenInstall && (
              <button
                type="button"
                onClick={onOpenInstall}
                className="min-h-[44px] px-3 rounded-[14px] bg-white border border-slate-200 text-slate-800 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-[0_1px_6px_rgba(0,0,0,0.03)]"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>تثبيت أيقونة الشاشة</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
