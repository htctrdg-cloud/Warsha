import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Users,
  Package,
  ReceiptText,
  Settings,
  X,
  CreditCard,
  LogOut,
  MessageCircle,
  Lock,
  CalendarCheck2,
  AlertTriangle,
  BookOpen,
  Download,
  Wrench,
  UserCheck,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import {
  ActiveView,
  CurrencyCode,
  CurrencyTotals,
  Customer,
  Payment,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseAdjustment,
  ReceiptVoucher,
  RepairDeviceCategory,
  RepairOrder,
  RepairPartUsage,
  Sale,
  getCurrencyUnit,
  getSavedExchangeRates,
  saveExchangeRates,
  formatArabicDate,
  formatArabicFullDate,
  formatRiyal,
} from './types';
import {
  MerchantSession,
  ShopDataState,
  SyncQueueItem,
  clearMerchantSession,
  enqueueSync,
  fetchSecurityConfigsFromFirestore,
  flushSyncQueue,
  getOrCreateDeviceId,
  getSavedMerchantSession,
  isSessionExpired,
  loadInitialShopState,
  lookupFirestoreDeviceTrial,
  lookupFirestoreMerchantById,
  makeSafeId,
  mergeByTimestamp,
  saveLocalState,
  saveMerchantSession,
  subscribeShopData,
  syncMerchantAccountToFirestore,
  syncSecurityConfigToFirestore,
} from './services/shopStore';
import { RegistrationScreen } from './screens/RegistrationScreen';
import { SubscriptionScreen } from './screens/SubscriptionScreen';
import { AdminDashboard } from './screens/AdminDashboard';
import { AdminLoginModal } from './components/AdminLoginModal';
import { GlassPinLockModal } from './components/GlassPinLockModal';
import { WelcomeInstallModal } from './components/WelcomeInstallModal';
import { UserGuideModal } from './components/UserGuideModal';
import { signOut } from 'firebase/auth';
import { auth, FIREBASE_ADMIN_TOKEN } from './firebase';
import { YemeniShopIcon } from './components/YemeniShopIcon';
import { HomeScreen } from './screens/HomeScreen';
import { CustomersScreen } from './screens/CustomersScreen';
import { NewSaleScreen } from './screens/NewSaleScreen';
import { ProductsScreen } from './screens/ProductsScreen';
import { DebtsScreen } from './screens/DebtsScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { CreateRepairPayload, RepairScreen } from './screens/RepairScreen';
import { ConfirmedPartSelection } from './components/SimilarPartConfirmModal';
import { CreateVoucherInput, CreateVoucherResult } from './components/ReceiptVoucherModal';
import {
  apiFetchJson,
  buildSupportWhatsAppUrl,
  isServerUnavailableError,
  WHATSAPP_SUPPORT_DISPLAY,
} from './lib/api';
import { isDesktopComputerDevice, resolveDeviceIdentity } from './lib/deviceIdentity';
import { useSecretTap } from './lib/useSecretTap';
import { usePWAInstall } from './lib/usePWAInstall';
import { buildClosedDayRecord, getOpenDayContext } from './lib/dayClosing';
import { computeCustomerDebtMap, computeCustomerDebtSummary } from './lib/debtLedger';
import {
  applyRemoteAccountantPinConfig,
  applyRemoteOwnerPinConfig,
  disableAccountantPin,
  disableMerchantPin,
  dismissPinAdvice,
  getAccountantPinConfig,
  getOwnerPinConfig,
  getSavedAccountantMode,
  isAccountantDeviceAuthorized,
  isAccountantPinEnabled,
  isPinAdviceDismissed,
  isPinLockEnabled,
  setSavedAccountantMode,
  StoredPinConfig,
  updateAccountantDeviceBinding,
} from './lib/pinLock';
import { saveDailyDeviceBackup } from './lib/dailyBackup';

const HIDE_WELCOME_INSTALL_KEY = 'warsha_v1_hide_welcome_install';

export default function App() {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [showAdminModal, setShowAdminModal] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.location.hash === '#admin';
    }
    return false;
  });

  const [session, setSession] = useState<MerchantSession | null>(() =>
    getSavedMerchantSession()
  );
  const [expiredDeviceSession, setExpiredDeviceSession] = useState<MerchantSession | null>(null);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [showUpgradeScreen, setShowUpgradeScreen] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [deviceIdentity, setDeviceIdentity] = useState<{
    deviceId: string;
    deviceFingerprint: string;
  }>(() => ({
    deviceId: getOrCreateDeviceId(),
    deviceFingerprint: '',
  }));

  const activeMerchantId = session?.merchantId ?? null;
  const [state, setState] = useState<ShopDataState>(() =>
    loadInitialShopState(activeMerchantId)
  );
  const currencyUnit = getCurrencyUnit('YER');
  const [usdRateDraft, setUsdRateDraft] = useState<string>(() =>
    String(getSavedExchangeRates().USD)
  );
  const [sarRateDraft, setSarRateDraft] = useState<string>(() =>
    String(getSavedExchangeRates().SAR)
  );
  const [ratesSavedMsg, setRatesSavedMsg] = useState(false);
  const [activeScreen, setActiveScreen] = useState<ActiveView>('home');
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [showShopModal, setShowShopModal] = useState(false);
  const [shopNameDraft, setShopNameDraft] = useState(state.profile.merchantName);
  const [pinEnabled, setPinEnabled] = useState<boolean>(() =>
    isPinLockEnabled(getSavedMerchantSession()?.merchantId ?? null)
  );
  const [accountantPinEnabled, setAccountantPinEnabled] = useState<boolean>(() =>
    isAccountantPinEnabled(getSavedMerchantSession()?.merchantId ?? null)
  );
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => {
    const id = getSavedMerchantSession()?.merchantId ?? null;
    return isPinLockEnabled(id) || isAccountantPinEnabled(id);
  });
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pinSetupRole, setPinSetupRole] = useState<'owner' | 'accountant'>('owner');
  const [showOwnerUnlockModal, setShowOwnerUnlockModal] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ fileName: string; dayDate: string } | null>(
    null
  );
  const [showPinAdvice, setShowPinAdvice] = useState<boolean>(() => {
    const saved = getSavedMerchantSession();
    return saved ? !isPinLockEnabled(saved.merchantId) && !isPinAdviceDismissed(saved.merchantId) : false;
  });
  const [confirmedUnclosedKey, setConfirmedUnclosedKey] = useState<string | null>(null);
  const [isAccountantMode, setIsAccountantMode] = useState<boolean>(() =>
    getSavedAccountantMode(getSavedMerchantSession()?.merchantId ?? null)
  );
  const { isInstalled } = usePWAInstall();
  const [showWelcomeInstall, setShowWelcomeInstall] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return false;
    return window.localStorage.getItem(HIDE_WELCOME_INSTALL_KEY) !== '1';
  });
  const [showUserGuide, setShowUserGuide] = useState<boolean>(false);
  const wasHiddenRef = useRef(false);
  const handleAppBarLogoTap = useSecretTap(() => setShowAdminModal(true), 5);

  const handleCloseWelcomeInstall = (dontShowAgain: boolean) => {
    if (dontShowAgain && typeof window !== 'undefined') {
      window.localStorage.setItem(HIDE_WELCOME_INSTALL_KEY, '1');
    }
    setShowWelcomeInstall(false);
  };

  const debtLedgers = useMemo(
    () =>
      computeCustomerDebtMap(
        state.customers,
        state.sales,
        state.payments,
        state.repairs,
        state.receiptVouchers
      ),
    [state.customers, state.sales, state.payments, state.repairs, state.receiptVouchers]
  );

  const nextTrackingNumber = useMemo(() => {
    let maxNum = 1000;
    for (const r of state.repairs) {
      if (r.trackingNumber > maxNum) maxNum = r.trackingNumber;
    }
    return maxNum + 1;
  }, [state.repairs]);

  const nextVoucherNumber = useMemo(() => {
    let maxNum = 100;
    for (const v of state.receiptVouchers) {
      if (v.voucherNumber > maxNum) maxNum = v.voucherNumber;
    }
    return maxNum + 1;
  }, [state.receiptVouchers]);

  const openRepairsCount = useMemo(
    () =>
      state.repairs.filter(
        (r) => r.status === 'under_repair' || r.status === 'ready'
      ).length,
    [state.repairs]
  );

  const customersWithLedger = useMemo(
    () =>
      state.customers.map((c) => {
        const ledger = debtLedgers.get(c.id);
        return ledger
          ? {
              ...c,
              totalDebt: ledger.remainingDebt,
              lastPaymentDate: ledger.lastActivityDate ?? c.lastPaymentDate,
            }
          : c;
      }),
    [state.customers, debtLedgers]
  );

  const currentDeviceId = deviceIdentity.deviceId;
  const currentFingerprint = deviceIdentity.deviceFingerprint;
  const isDesktopDevice = isDesktopComputerDevice();
  const isMerchantUnlocked =
    session !== null && !isSessionExpired(session, nowTick);

  // Resolve durable device identity once and keep background day counter ticking silently
  useEffect(() => {
    let active = true;
    void resolveDeviceIdentity().then((resolved) => {
      if (!active) return;
      setDeviceIdentity(resolved);
    });

    const tick = () => setNowTick(Date.now());
    const interval = window.setInterval(tick, 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Reload scoped merchant state & PIN lock preferences when activeMerchantId changes
  useEffect(() => {
    if (!activeMerchantId) return;
    const next = loadInitialShopState(activeMerchantId);
    setState(next);
    setShopNameDraft(next.profile.merchantName);
    const hasOwnerPin = isPinLockEnabled(activeMerchantId);
    const hasAcctPin = isAccountantPinEnabled(activeMerchantId);
    setPinEnabled(hasOwnerPin);
    setAccountantPinEnabled(hasAcctPin);
    setIsAccountantMode(getSavedAccountantMode(activeMerchantId));
    setShowPinAdvice(!hasOwnerPin && !isPinAdviceDismissed(activeMerchantId));
  }, [activeMerchantId]);

  // Enforce accountant mode strictly on the bound desktop computer
  useEffect(() => {
    if (!activeMerchantId || !isAccountantMode) return;
    if (!isDesktopDevice) {
      setSavedAccountantMode(activeMerchantId, false);
      setIsAccountantMode(false);
      if (isPinLockEnabled(activeMerchantId)) {
        setIsPinLocked(true);
      }
      return;
    }
    if (!currentFingerprint) return;
    const authCheck = isAccountantDeviceAuthorized(
      activeMerchantId,
      currentDeviceId,
      currentFingerprint
    );
    if (!authCheck.allowed) {
      setSavedAccountantMode(activeMerchantId, false);
      setIsAccountantMode(false);
      if (isPinLockEnabled(activeMerchantId)) {
        setIsPinLocked(true);
      }
    }
  }, [
    activeMerchantId,
    isAccountantMode,
    isDesktopDevice,
    currentDeviceId,
    currentFingerprint,
    accountantPinEnabled,
  ]);

  // Lock automatically with glass numeric screen when returning to the app
  useEffect(() => {
    if (!isMerchantUnlocked || (!pinEnabled && !accountantPinEnabled)) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
      } else if (document.visibilityState === 'visible' && wasHiddenRef.current) {
        wasHiddenRef.current = false;
        setIsPinLocked(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isMerchantUnlocked, pinEnabled, accountantPinEnabled]);

  // Persist local state silently per merchant on every change
  useEffect(() => {
    if (!isMerchantUnlocked || !activeMerchantId) return;
    saveLocalState(activeMerchantId, state);
  }, [isMerchantUnlocked, activeMerchantId, state]);



  // Silently sync merchant status, device trial lock, and store data
  useEffect(() => {
    if (!session) return;

    const refreshStatus = () => {
      if (!navigator.onLine) return;

      // Verify device trial ceiling silently in background
      if (session.status === 'trial') {
        void lookupFirestoreDeviceTrial(currentDeviceId, currentFingerprint).then((trialLock) => {
          if (!trialLock) return;
          const lockExpMs = Date.parse(trialLock.trialExpiresAt);
          const sessExpMs = Date.parse(session.expiresAt);
          if (Number.isFinite(lockExpMs) && (!Number.isFinite(sessExpMs) || lockExpMs < sessExpMs)) {
            const clamped: MerchantSession = {
              ...session,
              expiresAt: trialLock.trialExpiresAt,
            };
            saveMerchantSession(clamped);
            setSession(clamped);
          }
        });
      }

      const fpParam = currentFingerprint
        ? `&deviceFingerprint=${encodeURIComponent(currentFingerprint)}`
        : '';

      const applyReconciledSession = (candidate: MerchantSession) => {
        void syncMerchantAccountToFirestore(candidate, currentFingerprint).then((merged) => {
          if (
            merged.status !== session.status ||
            merged.expiresAt !== session.expiresAt ||
            merged.planDays !== session.planDays ||
            merged.pendingPlan !== session.pendingPlan ||
            merged.activatedAt !== session.activatedAt
          ) {
            saveMerchantSession(merged);
            setSession(merged);
          }
        });
      };

      apiFetchJson<{
        ok?: boolean;
        notFound?: boolean;
        merchant?: MerchantSession;
        deviceMismatch?: boolean;
        error?: string;
      }>(
        `/api/merchants/status?merchantId=${encodeURIComponent(session.merchantId)}&deviceId=${encodeURIComponent(currentDeviceId)}${fpParam}`
      )
        .then(({ status, ok, data }) => {
          if ((status === 404 || data.notFound) && session.phoneNumber) {
            void apiFetchJson<{ ok?: boolean; merchant?: MerchantSession }>(
              '/api/merchants/sync-record',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  merchantId: session.merchantId,
                  phoneNumber: session.phoneNumber,
                  deviceId: currentDeviceId,
                  deviceFingerprint: currentFingerprint || session.deviceFingerprint || undefined,
                  ownerName: session.ownerName,
                  shopName: session.shopName,
                  businessType: session.businessType,
                  registeredAt: session.registeredAt,
                  expiresAt: session.expiresAt,
                  status: session.status,
                  pendingPlan: session.pendingPlan,
                  paymentReportedAt: session.paymentReportedAt,
                }),
              }
            )
              .then(({ ok: syncOk, data: syncData }) => {
                if (syncOk && syncData.ok && syncData.merchant) {
                  const synced: MerchantSession = {
                    ...syncData.merchant,
                    deviceId: syncData.merchant.deviceId || currentDeviceId,
                    deviceFingerprint:
                      syncData.merchant.deviceFingerprint ||
                      currentFingerprint ||
                      session.deviceFingerprint ||
                      null,
                  };
                  saveMerchantSession(synced);
                  setSession(synced);
                  applyReconciledSession(synced);
                }
              })
              .catch(() => {
                // ignore
              });
            return;
          }
          if (ok && data.ok && data.merchant) {
            const updated: MerchantSession = {
              ...data.merchant,
              deviceId: data.merchant.deviceId || currentDeviceId,
              deviceFingerprint:
                data.merchant.deviceFingerprint ||
                currentFingerprint ||
                session.deviceFingerprint ||
                null,
            };
            saveMerchantSession(updated);
            setSession(updated);
            applyReconciledSession(updated);
          }
        })
        .catch((err) => {
          if (isServerUnavailableError(err)) {
            void lookupFirestoreMerchantById(
              session.merchantId,
              currentDeviceId,
              currentFingerprint
            ).then((remote) => {
              if (!remote) {
                applyReconciledSession(session);
                return;
              }
              applyReconciledSession({
                ...remote,
                deviceId: remote.deviceId || currentDeviceId,
                deviceFingerprint:
                  remote.deviceFingerprint ||
                  currentFingerprint ||
                  session.deviceFingerprint ||
                  null,
              });
            });
          }
        });
    };

    refreshStatus();
    void syncMerchantAccountToFirestore(session, currentFingerprint).then((merged) => {
      if (
        merged.status !== session.status ||
        merged.expiresAt !== session.expiresAt ||
        merged.planDays !== session.planDays
      ) {
        saveMerchantSession(merged);
        setSession(merged);
      }
    });

    if (!isMerchantUnlocked) {
      window.addEventListener('focus', refreshStatus);
      return () => window.removeEventListener('focus', refreshStatus);
    }

    const merchantId = session.merchantId;
    if (navigator.onLine) {
      void flushSyncQueue(merchantId);
    }

    const applyRemoteSecurityOwner = (cfg: StoredPinConfig) => {
      const local = getOwnerPinConfig(merchantId);
      const localMs = Date.parse(local?.updatedAt || '') || 0;
      const remoteMs = Date.parse(cfg.updatedAt || '') || 0;
      if (local && localMs > remoteMs + 3000) return;
      applyRemoteOwnerPinConfig(merchantId, cfg);
      const enabled = Boolean(cfg.enabled && cfg.salt && cfg.hash);
      setPinEnabled(enabled);
      if (enabled) setShowPinAdvice(false);
    };

    const applyRemoteSecurityAccountant = (cfg: StoredPinConfig) => {
      const local = getAccountantPinConfig(merchantId);
      const localMs = Date.parse(local?.updatedAt || '') || 0;
      const remoteMs = Date.parse(cfg.updatedAt || '') || 0;
      if (local && localMs > remoteMs + 3000) return;
      applyRemoteAccountantPinConfig(merchantId, cfg);
      const enabled = Boolean(cfg.enabled && cfg.salt && cfg.hash);
      setAccountantPinEnabled(enabled);
      const authCheck = isAccountantDeviceAuthorized(
        merchantId,
        currentDeviceId,
        currentFingerprint,
        cfg
      );
      if (!enabled || !authCheck.allowed) {
        if (getSavedAccountantMode(merchantId)) {
          setSavedAccountantMode(merchantId, false);
          setIsAccountantMode(false);
          if (isPinLockEnabled(merchantId)) {
            setIsPinLocked(true);
          }
        }
      }
    };

    if (navigator.onLine) {
      void fetchSecurityConfigsFromFirestore(merchantId).then(({ ownerPin, accountantCfg }) => {
        if (ownerPin) applyRemoteSecurityOwner(ownerPin);
        if (accountantCfg) applyRemoteSecurityAccountant(accountantCfg);
      });
    }

    const unsubFirestore = subscribeShopData(merchantId, {
      onOwnerPinConfig: applyRemoteSecurityOwner,
      onAccountantConfig: applyRemoteSecurityAccountant,
      onProfile: (remoteProfile) => {
        setState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            merchantName: remoteProfile.merchantName || prev.profile.merchantName,
            ownerName: remoteProfile.ownerName || prev.profile.ownerName,
            shopName: remoteProfile.shopName || prev.profile.shopName,
            businessType: remoteProfile.businessType || prev.profile.businessType,
            city: remoteProfile.city || prev.profile.city,
            onboardingDone: true,
          },
        }));
      },
      onProducts: (remoteProducts) => {
        setState((prev) => {
          const deletedSet = new Set(prev.deletedProductIds);
          const localMap = new Map(prev.products.map((p) => [p.id, p]));
          const enriched = remoteProducts.map((rp) => {
            const local = localMap.get(rp.id);
            return local
              ? { ...rp, priceCurrency: rp.priceCurrency ?? local.priceCurrency }
              : rp;
          });
          const merged = mergeByTimestamp(prev.products, enriched).filter(
            (p) => !deletedSet.has(p.id)
          );
          return {
            ...prev,
            products: merged,
          };
        });
      },
      onCustomers: (remoteCustomers) => {
        setState((prev) => ({
          ...prev,
          customers: mergeByTimestamp(prev.customers, remoteCustomers),
        }));
      },
      onSales: (remoteSales) => {
        setState((prev) => {
          const localMap = new Map(prev.sales.map((s) => [s.id, s]));
          const enriched = remoteSales.map((rs) => {
            const local = localMap.get(rs.id);
            return local ? { ...rs, currency: rs.currency ?? local.currency } : rs;
          });
          return {
            ...prev,
            sales: mergeByTimestamp(prev.sales, enriched),
          };
        });
      },
      onDebts: (remoteDebts) => {
        setState((prev) => {
          const localMap = new Map(prev.payments.map((p) => [p.id, p]));
          const enriched = remoteDebts.map((rp) => {
            const local = localMap.get(rp.id);
            return local ? { ...rp, currency: rp.currency ?? local.currency } : rp;
          });
          return {
            ...prev,
            payments: mergeByTimestamp(prev.payments, enriched),
          };
        });
      },
      onPurchases: (remotePurchases) => {
        setState((prev) => {
          const localMap = new Map(prev.purchases.map((p) => [p.id, p]));
          const enrichedRemote = remotePurchases.map((rp) => {
            const local = localMap.get(rp.id);
            return local
              ? {
                  ...rp,
                  adjustedItems: rp.adjustedItems ?? local.adjustedItems,
                  ignoredItems: rp.ignoredItems ?? local.ignoredItems,
                }
              : rp;
          });
          return {
            ...prev,
            purchases: mergeByTimestamp(prev.purchases, enrichedRemote),
          };
        });
      },
      onRepairCategories: (remoteCats) => {
        setState((prev) => ({
          ...prev,
          repairCategories: mergeByTimestamp(prev.repairCategories, remoteCats),
        }));
      },
      onRepairs: (remoteRepairs) => {
        setState((prev) => {
          const localMap = new Map(prev.repairs.map((r) => [r.id, r]));
          const enriched = remoteRepairs.map((rr) => {
            const local = localMap.get(rr.id);
            return local
              ? {
                  ...rr,
                  feeCurrency: rr.feeCurrency ?? local.feeCurrency,
                  feeOriginalAmount: rr.feeOriginalAmount ?? local.feeOriginalAmount,
                  feeExchangeRate: rr.feeExchangeRate ?? local.feeExchangeRate,
                }
              : rr;
          });
          return {
            ...prev,
            repairs: mergeByTimestamp(prev.repairs, enriched),
          };
        });
      },
      onReceiptVouchers: (remoteVouchers) => {
        setState((prev) => ({
          ...prev,
          receiptVouchers: mergeByTimestamp(prev.receiptVouchers, remoteVouchers),
        }));
      },
      onClosedDays: (remoteClosedDays) => {
        setState((prev) => ({
          ...prev,
          closedDays: mergeByTimestamp(prev.closedDays, remoteClosedDays),
        }));
      },
    });

    const silentFlush = () => {
      refreshStatus();
      if (navigator.onLine) {
        void flushSyncQueue(merchantId);
      }
    };

    window.addEventListener('online', silentFlush);
    window.addEventListener('focus', silentFlush);
    return () => {
      unsubFirestore();
      window.removeEventListener('online', silentFlush);
      window.removeEventListener('focus', silentFlush);
    };
  }, [session?.merchantId, session?.status, isMerchantUnlocked, currentDeviceId, currentFingerprint]);

  const openDayContext = getOpenDayContext(
    state.sales,
    state.purchases,
    state.payments,
    state.closedDays,
    state.receiptVouchers
  );

  const unclosedDayGateKey = `${activeMerchantId ?? 'pending'}:${openDayContext.openDayDate.slice(0, 10)}`;
  const showUnclosedDayGate =
    !isPinLocked &&
    openDayContext.isPreviousDayUnclosed &&
    confirmedUnclosedKey !== unclosedDayGateKey;

  // Handle mobile back button (popstate) to close modals or return to main tab instead of exiting app
  useEffect(() => {
    if (typeof window === 'undefined' || adminToken || !isMerchantUnlocked) return;
    window.history.pushState({ page: 'warsha' }, '');

    const handlePopState = () => {
      if (showOwnerUnlockModal) {
        setShowOwnerUnlockModal(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showPinSetup) {
        setShowPinSetup(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showWelcomeInstall) {
        setShowWelcomeInstall(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showUserGuide) {
        setShowUserGuide(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showShopModal) {
        setShowShopModal(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showUpgradeScreen) {
        setShowUpgradeScreen(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showAdminModal) {
        setShowAdminModal(false);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (showUnclosedDayGate) {
        setConfirmedUnclosedKey(unclosedDayGateKey);
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }
      if (activeScreen !== 'home') {
        setActiveScreen('home');
        window.history.pushState({ page: 'warsha' }, '');
        return;
      }

      window.history.pushState({ page: 'warsha' }, '');
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [
    adminToken,
    isMerchantUnlocked,
    showOwnerUnlockModal,
    showPinSetup,
    showWelcomeInstall,
    showUserGuide,
    showShopModal,
    showUpgradeScreen,
    showAdminModal,
    showUnclosedDayGate,
    unclosedDayGateKey,
    activeScreen,
  ]);

  const handleMerchantAuthenticated = (nextMerchant: MerchantSession) => {
    const normalized: MerchantSession = {
      ...nextMerchant,
      deviceId: nextMerchant.deviceId || currentDeviceId,
      deviceFingerprint: nextMerchant.deviceFingerprint || currentFingerprint || null,
    };
    saveMerchantSession(normalized);
    setSession(normalized);
    setExpiredDeviceSession(null);
    setRegistrationError(null);
    setShowUpgradeScreen(false);
    setIsPinLocked(false);
    setPinEnabled(isPinLockEnabled(normalized.merchantId));
    setAccountantPinEnabled(isAccountantPinEnabled(normalized.merchantId));
    setIsAccountantMode(getSavedAccountantMode(normalized.merchantId));

    const loaded = loadInitialShopState(normalized.merchantId);
    const displayShop = normalized.shopName || normalized.ownerName || loaded.profile.merchantName;
    const nextProfile = {
      ...loaded.profile,
      merchantName: displayShop,
      ownerName: normalized.ownerName,
      shopName: normalized.shopName,
      businessType: normalized.businessType,
      onboardingDone: true,
    };
    setState({
      ...loaded,
      profile: nextProfile,
    });
    setShopNameDraft(displayShop);
    void syncMerchantAccountToFirestore(normalized, currentFingerprint);
    enqueueSync(normalized.merchantId, {
      collection: 'profile',
      docId: 'profile',
      action: 'upsert',
      payload: nextProfile as unknown as Record<string, unknown>,
      clientUpdatedAt: new Date().toISOString(),
    });
    if (navigator.onLine) {
      void flushSyncQueue(normalized.merchantId);
    }
  };

  // 1. Admin Dashboard (only opened via Admin code)
  if (adminToken) {
    return (
      <AdminDashboard
        adminToken={adminToken}
        onTokenRotated={(nextToken) => setAdminToken(nextToken)}
        onLogout={() => {
          if (adminToken === FIREBASE_ADMIN_TOKEN) {
            void signOut(auth).catch(() => {});
          }
          setAdminToken(null);
        }}
      />
    );
  }

  // 2. Expired device lock without active session -> show elegant subscription prompt
  if (!session && expiredDeviceSession) {
    return (
      <>
        <SubscriptionScreen
          session={expiredDeviceSession}
          canReturnToShop={false}
          onSessionUpdated={(updated) => {
            const normalized: MerchantSession = {
              ...updated,
              deviceId: updated.deviceId || currentDeviceId,
              deviceFingerprint: updated.deviceFingerprint || currentFingerprint || null,
            };
            saveMerchantSession(normalized);
            setSession(normalized);
            setExpiredDeviceSession(null);
          }}
          onSwitchAccount={() => setExpiredDeviceSession(null)}
          onOpenAdminLogin={() => setShowAdminModal(true)}
        />
        {showAdminModal && (
          <AdminLoginModal
            onClose={() => setShowAdminModal(false)}
            onAdminAuthenticated={(token) => {
              setShowAdminModal(false);
              setAdminToken(token);
            }}
          />
        )}
      </>
    );
  }

  // 3. Merchant Registration Screen (first-time user)
  if (!session) {
    return (
      <>
        <RegistrationScreen
          initialError={registrationError}
          onRegistered={handleMerchantAuthenticated}
          onExpiredDevice={(locked) => setExpiredDeviceSession(locked)}
          onOpenAdminLogin={() => setShowAdminModal(true)}
          onOpenGuide={() => setShowUserGuide(true)}
          onOpenInstall={!isInstalled ? () => setShowWelcomeInstall(true) : undefined}
        />
        {showAdminModal && (
          <AdminLoginModal
            onClose={() => setShowAdminModal(false)}
            onAdminAuthenticated={(token) => {
              setShowAdminModal(false);
              setAdminToken(token);
            }}
          />
        )}
        {showWelcomeInstall && !isInstalled && !showAdminModal && !showUserGuide && (
          <WelcomeInstallModal
            onContinue={handleCloseWelcomeInstall}
            onOpenGuide={() => setShowUserGuide(true)}
          />
        )}
        {showUserGuide && <UserGuideModal onClose={() => setShowUserGuide(false)} />}
      </>
    );
  }

  // 4. Subscription Screen (when period expired, pending payment, or manual upgrade)
  if (!isMerchantUnlocked || showUpgradeScreen) {
    return (
      <>
        <SubscriptionScreen
          session={session}
          canReturnToShop={isMerchantUnlocked}
          onReturnToShop={() => setShowUpgradeScreen(false)}
          onSessionUpdated={(updated) => {
            const normalized: MerchantSession = {
              ...updated,
              deviceId: updated.deviceId || currentDeviceId,
              deviceFingerprint: updated.deviceFingerprint || currentFingerprint || null,
            };
            saveMerchantSession(normalized);
            setSession(normalized);
            if (!isSessionExpired(normalized)) {
              setShowUpgradeScreen(false);
            }
          }}
          onSwitchAccount={() => {
            clearMerchantSession();
            setIsPinLocked(false);
            setSession(null);
            setExpiredDeviceSession(null);
            setRegistrationError(null);
          }}
          onOpenAdminLogin={() => setShowAdminModal(true)}
        />
        {showAdminModal && (
          <AdminLoginModal
            onClose={() => setShowAdminModal(false)}
            onAdminAuthenticated={(token) => {
              setShowAdminModal(false);
              setAdminToken(token);
            }}
          />
        )}
        {showWelcomeInstall && !isInstalled && !showAdminModal && !showUserGuide && (
          <WelcomeInstallModal
            onContinue={handleCloseWelcomeInstall}
            onOpenGuide={() => setShowUserGuide(true)}
          />
        )}
        {showUserGuide && <UserGuideModal onClose={() => setShowUserGuide(false)} />}
      </>
    );
  }

  const merchantId = session.merchantId;

  const applyAccountantMode = (enabled: boolean) => {
    setIsAccountantMode(enabled);
    setSavedAccountantMode(merchantId, enabled);
  };

  const syncAfterLocalUpdate = (
    col: SyncQueueItem['collection'],
    docId: string,
    action: 'upsert' | 'delete',
    payload?: Record<string, unknown>,
    clientUpdatedAt?: string
  ) => {
    enqueueSync(merchantId, {
      collection: col,
      docId,
      action,
      payload,
      clientUpdatedAt:
        clientUpdatedAt ||
        (typeof payload?.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString()),
    });
    if (navigator.onLine) {
      void flushSyncQueue(merchantId);
    }
  };

  const handleAddCustomer = (name: string, phone: string): Customer => {
    const now = new Date().toISOString();
    const newCustomer: Customer = {
      id: makeSafeId('cust'),
      name,
      phone,
      totalDebt: 0,
      lastPaymentDate: null,
      isBlocked: false,
      isArchived: false,
      updatedAt: now,
    };
    setState((prev) => ({
      ...prev,
      customers: [newCustomer, ...prev.customers],
    }));
    syncAfterLocalUpdate('customers', newCustomer.id, 'upsert', newCustomer as unknown as Record<string, unknown>);
    return newCustomer;
  };

  const handleSaveSale = (sale: Sale) => {
    const now = new Date().toISOString();
    const soldQtyByProductId = new Map<string, number>();
    for (const item of sale.itemsList) {
      if (item.productId && item.quantity > 0) {
        soldQtyByProductId.set(
          item.productId,
          (soldQtyByProductId.get(item.productId) ?? 0) + item.quantity
        );
      }
    }

    const updatedProductsToSync: Product[] = [];
    setState((prev) => {
      const nextProducts =
        soldQtyByProductId.size > 0
          ? prev.products.map((p) => {
              const soldQty = soldQtyByProductId.get(p.id);
              if (!soldQty || p.stock === null) return p;
              const updated: Product = {
                ...p,
                stock: Math.max(0, p.stock - soldQty),
                updatedAt: now,
              };
              updatedProductsToSync.push(updated);
              return updated;
            })
          : prev.products;

      const nextSales = [sale, ...prev.sales];
      let updatedCustomers = prev.customers;
      if (sale.customerId) {
        const nextLedger = computeCustomerDebtSummary(
          sale.customerId,
          nextSales,
          prev.payments,
          prev.repairs,
          prev.receiptVouchers
        );
        updatedCustomers = prev.customers.map((c) => {
          if (c.id !== sale.customerId) return c;
          const nextCustomer: Customer = {
            ...c,
            totalDebt: nextLedger.remainingDebt,
            lastPaymentDate: c.lastPaymentDate || sale.date,
            updatedAt: now,
          };
          syncAfterLocalUpdate(
            'customers',
            nextCustomer.id,
            'upsert',
            nextCustomer as unknown as Record<string, unknown>
          );
          return nextCustomer;
        });
      }

      return {
        ...prev,
        products: nextProducts,
        customers: updatedCustomers,
        sales: nextSales,
      };
    });

    for (const up of updatedProductsToSync) {
      syncAfterLocalUpdate('products', up.id, 'upsert', up as unknown as Record<string, unknown>);
    }
    syncAfterLocalUpdate('sales', sale.id, 'upsert', sale as unknown as Record<string, unknown>);
  };

  const handleRecordPayment = (
    customerId: string,
    amount: number,
    method: PaymentMethod,
    note: string
  ): { ok: boolean; error?: string } => {
    const ledger = computeCustomerDebtSummary(
      customerId,
      state.sales,
      state.payments,
      state.repairs,
      state.receiptVouchers
    );
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'أدخل مبلغ سداد صحيح أكبر من صفر' };
    }
    if (ledger.remainingDebt <= 0) {
      return { ok: false, error: 'هذا الزبون مسدد بالكامل ولا يوجد عليه دين متبقي' };
    }
    if (amount > ledger.remainingDebt) {
      return {
        ok: false,
        error: `المبلغ المدخل (${formatRiyal(amount)} ${currencyUnit}) أكبر من باقي الدين (${formatRiyal(
          ledger.remainingDebt
        )} ${currencyUnit}) — لا يسمح أن يكون باقي عليه بالسالب`,
      };
    }

    const now = new Date().toISOString();
    const payment: Payment = {
      id: makeSafeId('pay'),
      customerId,
      amount,
      paymentMethod: method,
      date: now,
      note,
      isForgiven: false,
      updatedAt: now,
    };

    setState((prev) => {
      const nextPayments = [payment, ...prev.payments];
      const nextLedger = computeCustomerDebtSummary(
        customerId,
        prev.sales,
        nextPayments,
        prev.repairs,
        prev.receiptVouchers
      );
      return {
        ...prev,
        payments: nextPayments,
        customers: prev.customers.map((c) => {
          if (c.id !== customerId) return c;
          const nextCustomer: Customer = {
            ...c,
            totalDebt: nextLedger.remainingDebt,
            lastPaymentDate: now,
            updatedAt: now,
          };
          syncAfterLocalUpdate(
            'customers',
            nextCustomer.id,
            'upsert',
            nextCustomer as unknown as Record<string, unknown>
          );
          return nextCustomer;
        }),
      };
    });

    syncAfterLocalUpdate('debts', payment.id, 'upsert', payment as unknown as Record<string, unknown>);
    return { ok: true };
  };

  const handleForgiveDebt = (customerId: string) => {
    const ledger = computeCustomerDebtSummary(
      customerId,
      state.sales,
      state.payments,
      state.repairs,
      state.receiptVouchers
    );
    if (!ledger.hasRemainingDebt) return;

    const now = new Date().toISOString();
    const currenciesToForgive: CurrencyCode[] = (['YER', 'SAR', 'USD'] as CurrencyCode[]).filter(
      (cur) => ledger.remainingByCurrency[cur] > 0
    );
    const forgivenPayments: Payment[] = currenciesToForgive.map((cur) => ({
      id: makeSafeId('pay'),
      customerId,
      amount: ledger.remainingByCurrency[cur],
      currency: cur,
      paymentMethod: 'other',
      date: now,
      note: 'سامحته لوجه الله',
      isForgiven: true,
      updatedAt: now,
    }));

    if (forgivenPayments.length === 0) return;

    setState((prev) => ({
      ...prev,
      payments: [...forgivenPayments, ...prev.payments],
      customers: prev.customers.map((c) => {
        if (c.id !== customerId) return c;
        const nextCustomer: Customer = {
          ...c,
          totalDebt: 0,
          lastPaymentDate: now,
          updatedAt: now,
        };
        syncAfterLocalUpdate(
          'customers',
          nextCustomer.id,
          'upsert',
          nextCustomer as unknown as Record<string, unknown>
        );
        return nextCustomer;
      }),
    }));

    for (const fp of forgivenPayments) {
      syncAfterLocalUpdate(
        'debts',
        fp.id,
        'upsert',
        fp as unknown as Record<string, unknown>
      );
    }
  };

  const handleArchiveCustomer = (customerId: string) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => {
        if (c.id !== customerId) return c;
        const nextCustomer: Customer = {
          ...c,
          isArchived: true,
          updatedAt: new Date().toISOString(),
        };
        syncAfterLocalUpdate(
          'customers',
          nextCustomer.id,
          'upsert',
          nextCustomer as unknown as Record<string, unknown>
        );
        return nextCustomer;
      }),
    }));
  };

  const handleToggleBlockCustomer = (customerId: string) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => {
        if (c.id !== customerId) return c;
        const nextCustomer: Customer = {
          ...c,
          isBlocked: !c.isBlocked,
          updatedAt: new Date().toISOString(),
        };
        syncAfterLocalUpdate(
          'customers',
          nextCustomer.id,
          'upsert',
          nextCustomer as unknown as Record<string, unknown>
        );
        return nextCustomer;
      }),
    }));
  };

  const handleUpsertProduct = (product: Product) => {
    if (isAccountantMode) return;
    setState((prev) => {
      const exists = prev.products.some((p) => p.id === product.id);
      const nextProducts = exists
        ? prev.products.map((p) => (p.id === product.id ? product : p))
        : [product, ...prev.products];
      return {
        ...prev,
        products: nextProducts,
        deletedProductIds: prev.deletedProductIds.filter((id) => id !== product.id),
      };
    });
    syncAfterLocalUpdate('products', product.id, 'upsert', product as unknown as Record<string, unknown>);
  };

  const handleDeleteProduct = (productId: string) => {
    if (isAccountantMode) return;
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
      deletedProductIds: prev.deletedProductIds.includes(productId)
        ? prev.deletedProductIds
        : [...prev.deletedProductIds, productId],
    }));
    syncAfterLocalUpdate('products', productId, 'delete');
  };

  const handleUpsertCategory = (category: RepairDeviceCategory) => {
    setState((prev) => {
      const exists = prev.repairCategories.some((c) => c.id === category.id);
      const nextCats = exists
        ? prev.repairCategories.map((c) => (c.id === category.id ? category : c))
        : [...prev.repairCategories, category];
      return { ...prev, repairCategories: nextCats };
    });
    syncAfterLocalUpdate(
      'repair_categories',
      category.id,
      'upsert',
      category as unknown as Record<string, unknown>
    );
  };

  const handleDeleteCategory = (categoryId: string) => {
    setState((prev) => ({
      ...prev,
      repairCategories: prev.repairCategories.filter((c) => c.id !== categoryId),
    }));
    syncAfterLocalUpdate('repair_categories', categoryId, 'delete');
  };

  const handleCreateRepair = (payload: CreateRepairPayload): RepairOrder => {
    const now = new Date().toISOString();
    const partsUsed: RepairPartUsage[] = payload.parts.map((sel) => {
      const costUnit = sel.product.costPrice;
      const totalSelling = sel.appliedSellPrice * sel.quantity;
      const totalCost = (costUnit ?? 0) * sel.quantity;
      return {
        id: makeSafeId('rpart'),
        productId: sel.product.id,
        partName: sel.product.name,
        unit: sel.product.unit,
        quantity: sel.quantity,
        costPriceAtTime: costUnit,
        suggestedSellPrice: sel.product.sellingPrice,
        appliedSellPrice: sel.appliedSellPrice,
        totalSelling,
        totalCost,
        originalCurrency: sel.originalCurrency,
        originalUnitPrice: sel.originalUnitPrice,
        exchangeRate: sel.exchangeRate,
        addedAt: now,
      };
    });

    const partsTotal = partsUsed.reduce((sum, p) => sum + p.totalSelling, 0);
    const totalCost = partsTotal + Math.max(0, payload.repairFee);

    const newRepair: RepairOrder = {
      id: makeSafeId('rep'),
      trackingNumber: nextTrackingNumber,
      customerId: payload.customerId,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      deviceCategory: payload.deviceCategory,
      model: payload.model,
      power: payload.power,
      faultDescription: payload.faultDescription,
      receivedAt: payload.receivedAt || now,
      hasWarranty: payload.hasWarranty,
      warrantyDuration: payload.warrantyDuration,
      partsUsed,
      partsTotal,
      repairFee: Math.max(0, payload.repairFee),
      feeCurrency: payload.feeCurrency,
      feeOriginalAmount: payload.feeOriginalAmount,
      feeExchangeRate: payload.feeExchangeRate,
      totalCost,
      status: 'under_repair',
      repairedAt: null,
      deliveredAt: null,
      notes: payload.notes,
      updatedAt: now,
    };

    const partQtyByProdId = new Map<string, number>();
    for (const sel of payload.parts) {
      partQtyByProdId.set(
        sel.product.id,
        (partQtyByProdId.get(sel.product.id) ?? 0) + sel.quantity
      );
    }

    const updatedProductsToSync: Product[] = [];
    setState((prev) => {
      const nextProducts =
        partQtyByProdId.size > 0
          ? prev.products.map((p) => {
              const used = partQtyByProdId.get(p.id);
              if (!used || p.stock === null) return p;
              const updated: Product = {
                ...p,
                stock: Math.max(0, p.stock - used),
                updatedAt: now,
              };
              updatedProductsToSync.push(updated);
              return updated;
            })
          : prev.products;

      const nextRepairs = [newRepair, ...prev.repairs];
      const nextLedger = computeCustomerDebtSummary(
        newRepair.customerId,
        prev.sales,
        prev.payments,
        nextRepairs,
        prev.receiptVouchers
      );
      const nextCustomers = prev.customers.map((c) => {
        if (c.id !== newRepair.customerId) return c;
        const updatedCust: Customer = {
          ...c,
          totalDebt: nextLedger.remainingDebt,
          lastPaymentDate: c.lastPaymentDate || newRepair.receivedAt,
          updatedAt: now,
        };
        syncAfterLocalUpdate(
          'customers',
          updatedCust.id,
          'upsert',
          updatedCust as unknown as Record<string, unknown>
        );
        return updatedCust;
      });

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        customers: nextCustomers,
      };
    });

    for (const up of updatedProductsToSync) {
      syncAfterLocalUpdate('products', up.id, 'upsert', up as unknown as Record<string, unknown>);
    }
    syncAfterLocalUpdate('repairs', newRepair.id, 'upsert', newRepair as unknown as Record<string, unknown>);
    return newRepair;
  };

  const handleUpdateRepair = (updatedRepair: RepairOrder) => {
    const now = new Date().toISOString();
    const normalizedRepair: RepairOrder = {
      ...updatedRepair,
      totalCost: Math.max(0, updatedRepair.partsTotal + updatedRepair.repairFee),
      updatedAt: now,
    };

    setState((prev) => {
      const nextRepairs = prev.repairs.map((r) =>
        r.id === normalizedRepair.id ? normalizedRepair : r
      );
      const nextLedger = computeCustomerDebtSummary(
        normalizedRepair.customerId,
        prev.sales,
        prev.payments,
        nextRepairs,
        prev.receiptVouchers
      );
      const nextCustomers = prev.customers.map((c) => {
        if (c.id !== normalizedRepair.customerId) return c;
        const updatedCust: Customer = {
          ...c,
          totalDebt: nextLedger.remainingDebt,
          updatedAt: now,
        };
        syncAfterLocalUpdate(
          'customers',
          updatedCust.id,
          'upsert',
          updatedCust as unknown as Record<string, unknown>
        );
        return updatedCust;
      });

      return {
        ...prev,
        repairs: nextRepairs,
        customers: nextCustomers,
      };
    });

    syncAfterLocalUpdate(
      'repairs',
      normalizedRepair.id,
      'upsert',
      normalizedRepair as unknown as Record<string, unknown>
    );
  };

  const handleAddPartToRepair = (
    repairId: string,
    selection: ConfirmedPartSelection
  ) => {
    const now = new Date().toISOString();
    const partUsage: RepairPartUsage = {
      id: makeSafeId('rpart'),
      productId: selection.product.id,
      partName: selection.product.name,
      unit: selection.product.unit,
      quantity: selection.quantity,
      costPriceAtTime: selection.product.costPrice,
      suggestedSellPrice: selection.product.sellingPrice,
      appliedSellPrice: selection.appliedSellPrice,
      totalSelling: selection.appliedSellPrice * selection.quantity,
      totalCost: (selection.product.costPrice ?? 0) * selection.quantity,
      originalCurrency: selection.originalCurrency,
      originalUnitPrice: selection.originalUnitPrice,
      exchangeRate: selection.exchangeRate,
      addedAt: now,
    };

    let syncedProduct: Product | null = null;
    let syncedRepair: RepairOrder | null = null;

    setState((prev) => {
      const nextProducts = prev.products.map((p) => {
        if (p.id !== selection.product.id || p.stock === null) return p;
        const updatedProd: Product = {
          ...p,
          stock: Math.max(0, p.stock - selection.quantity),
          updatedAt: now,
        };
        syncedProduct = updatedProd;
        return updatedProd;
      });

      let targetCustomerId = '';
      const nextRepairs = prev.repairs.map((r) => {
        if (r.id !== repairId) return r;
        targetCustomerId = r.customerId;
        const nextParts = [...r.partsUsed, partUsage];
        const nextPartsTotal = nextParts.reduce((sum, pu) => sum + pu.totalSelling, 0);
        const updatedRep: RepairOrder = {
          ...r,
          partsUsed: nextParts,
          partsTotal: nextPartsTotal,
          totalCost: nextPartsTotal + r.repairFee,
          updatedAt: now,
        };
        syncedRepair = updatedRep;
        return updatedRep;
      });

      const nextCustomers = targetCustomerId
        ? prev.customers.map((c) => {
            if (c.id !== targetCustomerId) return c;
            const nextLedger = computeCustomerDebtSummary(
              targetCustomerId,
              prev.sales,
              prev.payments,
              nextRepairs,
              prev.receiptVouchers
            );
            const updatedCust: Customer = {
              ...c,
              totalDebt: nextLedger.remainingDebt,
              updatedAt: now,
            };
            syncAfterLocalUpdate(
              'customers',
              updatedCust.id,
              'upsert',
              updatedCust as unknown as Record<string, unknown>
            );
            return updatedCust;
          })
        : prev.customers;

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        customers: nextCustomers,
      };
    });

    if (syncedProduct) {
      syncAfterLocalUpdate(
        'products',
        (syncedProduct as Product).id,
        'upsert',
        syncedProduct as unknown as Record<string, unknown>
      );
    }
    if (syncedRepair) {
      syncAfterLocalUpdate(
        'repairs',
        (syncedRepair as RepairOrder).id,
        'upsert',
        syncedRepair as unknown as Record<string, unknown>
      );
    }
  };

  const handleCreateVoucher = (input: CreateVoucherInput): CreateVoucherResult => {
    const ledger = computeCustomerDebtSummary(
      input.customerId,
      state.sales,
      state.payments,
      state.repairs,
      state.receiptVouchers
    );
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { ok: false, error: 'أدخل مبلغاً صحيحاً أكبر من صفر' };
    }
    if (!ledger.hasRemainingDebt) {
      return { ok: false, error: 'هذا الزبون مسدد بالكامل ولا يوجد عليه رصيد متبقي' };
    }

    const targetCurrency: CurrencyCode = input.invoiceCurrency ?? 'YER';
    const remainingInTarget = ledger.remainingByCurrency[targetCurrency];

    if (targetCurrency !== 'YER') {
      const origAmt = Number(input.originalAmount) || 0;
      if (remainingInTarget <= 0) {
        return {
          ok: false,
          error: `لا يوجد رصيد متبقي بعملة ${getCurrencyUnit(targetCurrency)} على هذا الزبون`,
        };
      }
      if (origAmt <= 0) {
        return { ok: false, error: `أدخل المبلغ بعملة ${getCurrencyUnit(targetCurrency)} بشكل صحيح` };
      }
      if (origAmt > remainingInTarget + 0.005) {
        return {
          ok: false,
          error: `المبلغ المدخل (${formatRiyal(origAmt, targetCurrency)} ${getCurrencyUnit(
            targetCurrency
          )}) أكبر من المتبقي (${formatRiyal(remainingInTarget, targetCurrency)} ${getCurrencyUnit(
            targetCurrency
          )}) — لا يسمح بالرصيد السالب`,
        };
      }
    } else if (input.amount > remainingInTarget + 0.01) {
      return {
        ok: false,
        error: `المبلغ المدخل (${formatRiyal(input.amount)} ${currencyUnit}) أكبر من المتبقي (${formatRiyal(
          remainingInTarget
        )} ${currencyUnit}) — لا يسمح بالرصيد السالب`,
      };
    }

    const now = new Date().toISOString();
    const foreignCur =
      input.invoiceCurrency && input.invoiceCurrency !== 'YER'
        ? input.invoiceCurrency
        : input.paidCurrency && input.paidCurrency !== 'YER'
          ? input.paidCurrency
          : undefined;
    const lockedRateNote =
      foreignCur &&
      typeof input.originalAmount === 'number' &&
      input.originalAmount > 0 &&
      typeof input.exchangeRate === 'number' &&
      input.exchangeRate > 0
        ? `[${formatRiyal(input.originalAmount, foreignCur)} ${getCurrencyUnit(
            foreignCur
          )} × ${formatRiyal(input.exchangeRate, 'YER')} · ${
            input.paidCurrency === 'YER' ? 'دفع يمني' : `دفع ${getCurrencyUnit(foreignCur)}`
          }]`
        : '';
    const mergedNote = [input.note.trim(), lockedRateNote].filter(Boolean).join(' ');

    const voucher: ReceiptVoucher = {
      id: makeSafeId('vch'),
      voucherNumber: nextVoucherNumber,
      customerId: input.customerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      repairId: input.repairId,
      amount: Math.abs(input.amount),
      paymentMethod: input.paymentMethod,
      paymentDate: input.paymentDate || now,
      reasonLabel: input.reasonLabel || 'سداد حساب',
      note: mergedNote,
      invoiceCurrency: input.invoiceCurrency ?? 'YER',
      paidCurrency: input.paidCurrency ?? 'YER',
      originalAmount: input.originalAmount,
      exchangeRate: input.exchangeRate,
      isReversal: false,
      reversesVoucherId: null,
      reversesVoucherNumber: null,
      reversedByVoucherId: null,
      reversedByVoucherNumber: null,
      createdAt: now,
      updatedAt: now,
    };

    const nextVouchersPreview = [voucher, ...state.receiptVouchers];
    const previewNextLedger = computeCustomerDebtSummary(
      input.customerId,
      state.sales,
      state.payments,
      state.repairs,
      nextVouchersPreview
    );
    const remainingAfter = previewNextLedger.remainingDebt;
    const remainingByCurrencyAfter: CurrencyTotals = previewNextLedger.remainingByCurrency;

    setState((prev) => {
      const nextVouchers = [voucher, ...prev.receiptVouchers];
      const nextLedger = computeCustomerDebtSummary(
        input.customerId,
        prev.sales,
        prev.payments,
        prev.repairs,
        nextVouchers
      );
      return {
        ...prev,
        receiptVouchers: nextVouchers,
        customers: prev.customers.map((c) => {
          if (c.id !== input.customerId) return c;
          const updatedCust: Customer = {
            ...c,
            totalDebt: nextLedger.remainingDebt,
            lastPaymentDate: now,
            updatedAt: now,
          };
          syncAfterLocalUpdate(
            'customers',
            updatedCust.id,
            'upsert',
            updatedCust as unknown as Record<string, unknown>
          );
          return updatedCust;
        }),
      };
    });

    syncAfterLocalUpdate(
      'receipt_vouchers',
      voucher.id,
      'upsert',
      voucher as unknown as Record<string, unknown>
    );

    return { ok: true, voucher, remainingAfter, remainingByCurrencyAfter };
  };

  const handleReverseVoucher = (
    voucherId: string
  ): { ok: boolean; error?: string; reversalVoucher?: ReceiptVoucher } => {
    const orig = state.receiptVouchers.find((v) => v.id === voucherId);
    if (!orig) {
      return { ok: false, error: 'لم يتم العثور على السند' };
    }
    if (orig.isReversal) {
      return { ok: false, error: 'لا يمكن عكس قيد عكسي' };
    }
    if (orig.reversedByVoucherId) {
      return { ok: false, error: 'تم عكس هذا السند مسبقاً' };
    }

    const now = new Date().toISOString();
    const reversalVoucher: ReceiptVoucher = {
      id: makeSafeId('vch'),
      voucherNumber: nextVoucherNumber,
      customerId: orig.customerId,
      customerName: orig.customerName,
      customerPhone: orig.customerPhone,
      repairId: orig.repairId,
      amount: -Math.abs(orig.amount),
      paymentMethod: orig.paymentMethod,
      paymentDate: now,
      reasonLabel: `قيد عكسي لإلغاء سند #${orig.voucherNumber}`,
      note: orig.note,
      invoiceCurrency: orig.invoiceCurrency,
      paidCurrency: orig.paidCurrency,
      originalAmount:
        typeof orig.originalAmount === 'number' ? -Math.abs(orig.originalAmount) : undefined,
      exchangeRate: orig.exchangeRate,
      isReversal: true,
      reversesVoucherId: orig.id,
      reversesVoucherNumber: orig.voucherNumber,
      reversedByVoucherId: null,
      reversedByVoucherNumber: null,
      createdAt: now,
      updatedAt: now,
    };

    const updatedOriginal: ReceiptVoucher = {
      ...orig,
      reversedByVoucherId: reversalVoucher.id,
      reversedByVoucherNumber: reversalVoucher.voucherNumber,
      updatedAt: now,
    };

    setState((prev) => {
      const nextVouchers = [
        reversalVoucher,
        ...prev.receiptVouchers.map((v) =>
          v.id === orig.id ? updatedOriginal : v
        ),
      ];
      const nextLedger = computeCustomerDebtSummary(
        orig.customerId,
        prev.sales,
        prev.payments,
        prev.repairs,
        nextVouchers
      );
      return {
        ...prev,
        receiptVouchers: nextVouchers,
        customers: prev.customers.map((c) => {
          if (c.id !== orig.customerId) return c;
          const updatedCust: Customer = {
            ...c,
            totalDebt: nextLedger.remainingDebt,
            updatedAt: now,
          };
          syncAfterLocalUpdate(
            'customers',
            updatedCust.id,
            'upsert',
            updatedCust as unknown as Record<string, unknown>
          );
          return updatedCust;
        }),
      };
    });

    syncAfterLocalUpdate(
      'receipt_vouchers',
      updatedOriginal.id,
      'upsert',
      updatedOriginal as unknown as Record<string, unknown>
    );
    syncAfterLocalUpdate(
      'receipt_vouchers',
      reversalVoucher.id,
      'upsert',
      reversalVoucher as unknown as Record<string, unknown>
    );

    return { ok: true, reversalVoucher };
  };

  const handleAddPurchase = (payload: {
    amount: number;
    note: string;
    existingAdjustments: { productId: string; name: string; quantity: number }[];
    newProducts: { name: string; quantity: number }[];
    ignoredItems: string[];
  }) => {
    if (isAccountantMode) return;
    const now = new Date().toISOString();
    const { amount, note, existingAdjustments, newProducts, ignoredItems } = payload;

    const qtyByProductId = new Map<string, number>();
    for (const adj of existingAdjustments) {
      qtyByProductId.set(adj.productId, (qtyByProductId.get(adj.productId) ?? 0) + adj.quantity);
    }

    const createdProducts: Product[] = newProducts
      .map((np) => ({
        name: np.name.trim(),
        quantity: np.quantity,
      }))
      .filter((np) => np.name.length > 0 && np.quantity > 0)
      .map((np) => ({
        id: makeSafeId('spare'),
        name: np.name,
        unit: 'قطعة',
        note: 'أُضيفت من المشتريات — أضف السعر والتكلفة لاحقاً',
        costPrice: null,
        sellingPrice: null,
        stock: np.quantity,
        inventoryCategory: 'spare_part' as const,
        isCustom: true,
        updatedAt: now,
      }));

    const adjustedItems: PurchaseAdjustment[] = [
      ...existingAdjustments.map((adj) => ({
        productId: adj.productId,
        name: adj.name,
        quantity: adj.quantity,
        isNew: false,
      })),
      ...createdProducts.map((cp) => ({
        productId: cp.id,
        name: cp.name,
        quantity: cp.stock ?? 0,
        isNew: true,
      })),
    ];

    const productMap = new Map(state.products.map((p) => [p.id, p]));
    const isSparePurchase =
      existingAdjustments.length > 0 &&
      existingAdjustments.every((adj) => {
        const prod = productMap.get(adj.productId);
        return prod?.inventoryCategory === 'spare_part' || adj.productId.startsWith('spare_');
      });

    const purchase: Purchase = {
      id: makeSafeId('pur'),
      amount,
      note,
      adjustedItems,
      ignoredItems,
      department: isSparePurchase ? 'repair' : 'direct_parts',
      date: now,
      updatedAt: now,
    };

    const updatedProductSnapshots: Product[] = state.products
      .filter((p) => (qtyByProductId.get(p.id) ?? 0) > 0)
      .map((p) => ({
        ...p,
        stock: (p.stock ?? 0) + (qtyByProductId.get(p.id) ?? 0),
        updatedAt: now,
      }));

    setState((prev) => {
      const updatedExisting = prev.products.map((p) => {
        const addedQty = qtyByProductId.get(p.id);
        if (!addedQty || addedQty <= 0) return p;
        return {
          ...p,
          stock: (p.stock ?? 0) + addedQty,
          updatedAt: now,
        };
      });

      return {
        ...prev,
        products: [...createdProducts, ...updatedExisting],
        purchases: [purchase, ...prev.purchases],
      };
    });

    for (const mp of updatedProductSnapshots) {
      syncAfterLocalUpdate('products', mp.id, 'upsert', mp as unknown as Record<string, unknown>);
    }
    for (const cp of createdProducts) {
      syncAfterLocalUpdate('products', cp.id, 'upsert', cp as unknown as Record<string, unknown>);
    }
    syncAfterLocalUpdate('purchases', purchase.id, 'upsert', purchase as unknown as Record<string, unknown>);
  };

  const handleSaveExchangeRates = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveExchangeRates({
      USD: Number(usdRateDraft),
      SAR: Number(sarRateDraft),
    });
    setUsdRateDraft(String(saved.USD));
    setSarRateDraft(String(saved.SAR));
    setRatesSavedMsg(true);
    window.setTimeout(() => setRatesSavedMsg(false), 2000);
  };

  const handleSaveShopName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = shopNameDraft.trim() || session.shopName || 'ورشة الإصلاح';
    const nextProfile = { ...state.profile, merchantName: clean, shopName: clean };
    setState((prev) => ({ ...prev, profile: nextProfile }));
    const updatedSession = { ...session, shopName: clean };
    saveMerchantSession(updatedSession);
    setSession(updatedSession);
    void syncMerchantAccountToFirestore(updatedSession, currentFingerprint);
    syncAfterLocalUpdate('profile', 'profile', 'upsert', nextProfile as unknown as Record<string, unknown>);
    setShowShopModal(false);
  };

  const handleCloseDay = () => {
    const closedRecord = buildClosedDayRecord(
      makeSafeId('day'),
      openDayContext,
      new Date().toISOString(),
      state.customers
    );
    setState((prev) => ({
      ...prev,
      closedDays: [closedRecord, ...prev.closedDays],
    }));
    syncAfterLocalUpdate(
      'closed_days',
      closedRecord.id,
      'upsert',
      closedRecord as unknown as Record<string, unknown>
    );
    if (activeMerchantId && navigator.onLine) {
      void flushSyncQueue(activeMerchantId);
    }
    const backupRes = saveDailyDeviceBackup({
      merchantId: activeMerchantId || 'default',
      shopName: session?.shopName || state.profile.merchantName || 'ورشة الإصلاح',
      closedRecord,
      state,
      isAccountantMode,
    });
    setBackupNotice({
      fileName: backupRes.fileName,
      dayDate: backupRes.dayDate,
    });
    setConfirmedUnclosedKey(null);
  };

  const screenTitles: Record<ActiveView, string> = {
    home: 'الرئيسية',
    customers: 'الزبائن',
    new_sale: 'بيع قطعة غيار',
    products: 'قطع الغيار',
    debts: 'الديون والسندات',
    history: 'السجل والتقارير',
    repairs: 'أوامر التصليح',
  };

  const navItems: { id: ActiveView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'repairs', label: 'التصليح', icon: Wrench },
    { id: 'products', label: 'قطع الغيار', icon: Package },
    { id: 'customers', label: 'الزبائن', icon: Users },
    { id: 'debts', label: 'الديون', icon: ReceiptText },
    { id: 'history', label: 'السجل', icon: CalendarCheck2 },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F5] pb-24 overflow-x-hidden" dir="rtl">
      {/* Top AppBar */}
      <header className="sticky top-0 z-30 bg-[#1A7F4B] text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex-1 flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleAppBarLogoTap}
              aria-label="شعار ورشة الإصلاح"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden bg-[#0B7449] ring-1 ring-white/25 flex items-center justify-center shrink-0 select-none active:scale-95 transition-transform"
            >
              <YemeniShopIcon className="w-full h-full" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-[15px] sm:text-lg font-extrabold leading-snug text-white truncate">
                {session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
              </h1>
              <p className="text-[11px] sm:text-xs text-white/85 font-semibold truncate">
                <span>{screenTitles[activeScreen]}</span>
                <span aria-hidden="true"> · </span>
                <span>{isAccountantMode ? 'وضع المحاسب' : session.ownerName}</span>
                {!isAccountantMode && (
                  <span className="hidden sm:inline"> · {session.businessType}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowUserGuide(true)}
              aria-label="دليل الاستخدام"
              title="دليل الاستخدام بالصور"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            >
              <BookOpen className="w-5 h-5 text-white" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShopNameDraft(session.shopName || state.profile.merchantName);
                setShowShopModal(true);
              }}
              aria-label="إعدادات الورشة"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            >
              <Settings className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3">
        {backupNotice && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-3.5 flex items-start justify-between gap-2.5 shadow-[0_2px_10px_rgba(26,127,75,0.08)]">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[#1A7F4B] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs sm:text-sm font-extrabold text-emerald-950">
                  تم إقفال اليوم وحفظ نسخة احتياطية (باك أب) في جهازك بنجاح
                </p>
                <p className="text-[11px] font-bold text-[#1A7F4B] truncate" dir="ltr">
                  {backupNotice.fileName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBackupNotice(null)}
              aria-label="إغلاق إشعار النسخة الاحتياطية"
              className="text-emerald-700 hover:text-emerald-950 p-1 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!isAccountantMode && !pinEnabled && showPinAdvice && (
          <div className="rounded-[18px] bg-white/85 backdrop-blur-md border border-[#1A7F4B]/20 shadow-[0_4px_16px_rgba(26,127,75,0.08)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                  ننصح بتفعيل شاشة إغلاق رقمية زجاجية
                </p>
                <p className="text-[11px] font-semibold text-slate-500">
                  تحمي حسابات ورشتك وتظهر تلقائياً عند العودة إلى التطبيق
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPinSetupRole('owner');
                  setShowPinSetup(true);
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#1A7F4B] text-white text-xs font-extrabold active:scale-95 transition-transform"
              >
                تفعيل القفل
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissPinAdvice(merchantId);
                  setShowPinAdvice(false);
                }}
                aria-label="تجاهل"
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
              >
                لاحقاً
              </button>
            </div>
          </div>
        )}

        {activeScreen === 'home' && (
          <HomeScreen
            isAccountantMode={isAccountantMode}
            sales={state.sales}
            customers={customersWithLedger}
            products={state.products}
            purchases={state.purchases}
            openDayContext={openDayContext}
            closedDaysCount={state.closedDays.length}
            openRepairsCount={openRepairsCount}
            repairs={state.repairs}
            debtLedgers={debtLedgers}
            onGoNewSale={() => setActiveScreen('new_sale')}
            onGoRepairs={() => setActiveScreen('repairs')}
            onGoDebts={() => setActiveScreen('debts')}
            onGoProducts={() => setActiveScreen('products')}
            onGoHistory={() => setActiveScreen('history')}
            onCloseDay={handleCloseDay}
            onAddPurchase={handleAddPurchase}
          />
        )}

        {activeScreen === 'repairs' && (
          <RepairScreen
            shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
            isAccountantMode={isAccountantMode}
            repairs={state.repairs}
            repairCategories={state.repairCategories}
            customers={customersWithLedger}
            products={state.products}
            receiptVouchers={state.receiptVouchers}
            debtLedgers={debtLedgers}
            nextTrackingNumber={nextTrackingNumber}
            nextVoucherNumber={nextVoucherNumber}
            initialRepairId={selectedRepairId}
            onClearInitialRepair={() => setSelectedRepairId(null)}
            onBackHome={() => setActiveScreen('home')}
            onAddCustomer={handleAddCustomer}
            onUpsertProduct={handleUpsertProduct}
            onUpsertCategory={handleUpsertCategory}
            onDeleteCategory={handleDeleteCategory}
            onCreateRepair={handleCreateRepair}
            onUpdateRepair={handleUpdateRepair}
            onAddPartToRepair={handleAddPartToRepair}
            onCreateVoucher={handleCreateVoucher}
            onReverseVoucher={handleReverseVoucher}
          />
        )}

        {activeScreen === 'customers' && (
          <CustomersScreen
            shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
            isAccountantMode={isAccountantMode}
            customers={customersWithLedger}
            sales={state.sales}
            payments={state.payments}
            repairs={state.repairs}
            receiptVouchers={state.receiptVouchers}
            debtLedgers={debtLedgers}
            nextVoucherNumber={nextVoucherNumber}
            onAddCustomer={handleAddCustomer}
            onRecordPayment={handleRecordPayment}
            onCreateVoucher={handleCreateVoucher}
            onReverseVoucher={handleReverseVoucher}
            onOpenRepair={(repairId) => {
              setSelectedRepairId(repairId);
              setActiveScreen('repairs');
            }}
          />
        )}

        {activeScreen === 'new_sale' && (
          <NewSaleScreen
            isAccountantMode={isAccountantMode}
            products={state.products}
            customers={customersWithLedger}
            debtLedgers={debtLedgers}
            onSaveSale={handleSaveSale}
            onAddCustomer={handleAddCustomer}
          />
        )}

        {activeScreen === 'products' && (
          <ProductsScreen
            isAccountantMode={isAccountantMode}
            products={state.products}
            onUpsertProduct={handleUpsertProduct}
            onDeleteProduct={handleDeleteProduct}
          />
        )}

        {activeScreen === 'debts' && (
          <DebtsScreen
            shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
            isAccountantMode={isAccountantMode}
            customers={customersWithLedger}
            sales={state.sales}
            payments={state.payments}
            repairs={state.repairs}
            receiptVouchers={state.receiptVouchers}
            debtLedgers={debtLedgers}
            nextVoucherNumber={nextVoucherNumber}
            onRecordPayment={handleRecordPayment}
            onCreateVoucher={handleCreateVoucher}
            onReverseVoucher={handleReverseVoucher}
            onForgiveDebt={handleForgiveDebt}
            onArchiveCustomer={handleArchiveCustomer}
            onToggleBlockCustomer={handleToggleBlockCustomer}
          />
        )}

        {activeScreen === 'history' && (
          <HistoryScreen
            isAccountantMode={isAccountantMode}
            closedDays={state.closedDays}
            openDayContext={openDayContext}
            sales={state.sales}
            purchases={state.purchases}
            repairs={state.repairs}
            receiptVouchers={state.receiptVouchers}
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
      >
        <div className="max-w-5xl mx-auto grid grid-cols-6 min-h-[64px] pb-[env(safe-area-inset-bottom)]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 px-0.5 min-h-[48px] transition-colors min-w-0 ${
                  active ? 'text-[#1A7F4B]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-5 h-5 sm:w-6 sm:h-6 shrink-0 ${active ? 'stroke-[2.5]' : 'stroke-2'}`} />
                <span className="text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Shop Settings Modal */}
      {showShopModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[16px] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {isAccountantMode ? 'إعدادات وضع المحاسب' : 'إعدادات الورشة'}
              </h3>
              <button
                type="button"
                onClick={() => setShowShopModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {isAccountantMode ? (
              <div className="bg-amber-50 border border-amber-200 rounded-[16px] p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">
                    أنت الآن في وضع المحاسب
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowShopModal(false);
                    if (pinEnabled) {
                      setShowOwnerUnlockModal(true);
                    } else {
                      applyAccountantMode(false);
                    }
                  }}
                  className="w-full min-h-[48px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {pinEnabled
                      ? 'الدخول كصاحب الورشة'
                      : 'العودة إلى وضع صاحب الورشة'}
                  </span>
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={handleSaveShopName} className="space-y-2.5">
                  <label className="block text-sm font-bold text-slate-700">اسم الورشة</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={shopNameDraft}
                      onChange={(e) => setShopNameDraft(e.target.value)}
                      className="flex-1 min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-bold focus:outline-none focus:border-[#1A7F4B]"
                    />
                    <button
                      type="submit"
                      className="min-h-[50px] px-5 rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm whitespace-nowrap"
                    >
                      حفظ
                    </button>
                  </div>
                </form>

                <form onSubmit={handleSaveExchangeRates} className="border-t border-slate-100 pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-bold text-slate-700">أسعار الصرف الافتراضية لسندات القبض</label>
                    <span className="text-[11px] font-semibold text-slate-500">تستخدم عند القبض فقط</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-slate-50 border border-slate-200 rounded-[12px] p-2.5 space-y-1">
                      <span className="block text-[11px] font-bold text-slate-600">1 دولار (ريال يمني)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={1}
                        step="any"
                        value={usdRateDraft}
                        onChange={(e) => setUsdRateDraft(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-white text-sm font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                      />
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-[12px] p-2.5 space-y-1">
                      <span className="block text-[11px] font-bold text-slate-600">1 سعودي (ريال يمني)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={1}
                        step="any"
                        value={sarRateDraft}
                        onChange={(e) => setSarRateDraft(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-white text-sm font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] rounded-[12px] bg-slate-900 text-white font-extrabold text-xs"
                  >
                    {ratesSavedMsg ? 'تم حفظ أسعار الصرف الافتراضية ✓' : 'حفظ أسعار الصرف'}
                  </button>
                </form>

                {session.status !== 'trial' && (
                  <div className="border-t border-slate-100 pt-4 space-y-2.5">
                    <p className="text-sm font-extrabold text-slate-800">الاشتراك</p>
                    <div
                      className={`rounded-[14px] p-3.5 space-y-1 ${
                        session.status === 'pending_payment' ? 'bg-amber-50' : 'bg-emerald-50'
                      }`}
                    >
                      <p
                        className={`text-xs font-extrabold ${
                          session.status === 'pending_payment' ? 'text-amber-900' : 'text-[#1A7F4B]'
                        }`}
                      >
                        {session.status === 'pending_payment'
                          ? `طلب اشتراك (${session.pendingPlan || 90} يوم) بانتظار التفعيل`
                          : `اشتراك مفعل (${session.planDays} يوم)`}
                      </p>
                      {session.status === 'active' ? (
                        <p className="text-[11px] font-semibold text-slate-600">
                          ينتهي بتاريخ {formatArabicDate(session.expiresAt)}
                        </p>
                      ) : (
                        <p className="text-[11px] font-semibold text-slate-600">
                          للتواصل عبر الواتس {WHATSAPP_SUPPORT_DISPLAY}-أ. نبيل الزريقي
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowShopModal(false);
                        setShowUpgradeScreen(true);
                      }}
                      className="w-full min-h-[48px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>تجديد الاشتراك</span>
                    </button>

                    <a
                      href={buildSupportWhatsAppUrl({
                        ownerName: session.ownerName,
                        shopName: session.shopName,
                        phoneNumber: session.phoneNumber,
                        reason: 'دعم فني / اشتراك',
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[46px] rounded-[14px] bg-emerald-50 text-[#1A7F4B] font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>تواصل واتساب ({WHATSAPP_SUPPORT_DISPLAY})</span>
                    </a>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-4 space-y-2.5">
                  <p className="text-sm font-extrabold text-slate-800">
                    القفل الرقمي لصاحب الورشة
                  </p>
                  {pinEnabled ? (
                    <div className="bg-emerald-50 rounded-[14px] p-3.5 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[#1A7F4B]">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>القفل الرقمي الزجاجي مفعّل تلقائياً عند العودة للتطبيق</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowShopModal(false);
                            setPinSetupRole('owner');
                            setShowPinSetup(true);
                          }}
                          className="min-h-[42px] rounded-[12px] bg-white text-[#1A7F4B] border border-[#1A7F4B]/20 text-xs font-extrabold"
                        >
                          تغيير الرمز
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const disabledCfg = disableMerchantPin(merchantId);
                            void syncSecurityConfigToFirestore(merchantId, 'owner_pin', disabledCfg);
                            setPinEnabled(false);
                            if (!accountantPinEnabled) {
                              setIsPinLocked(false);
                            }
                          }}
                          className="min-h-[42px] rounded-[12px] bg-red-50 text-red-700 text-xs font-extrabold"
                        >
                          إيقاف القفل
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50 rounded-[14px] p-3.5 space-y-2.5">
                      <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                        ننصح بتفعيل شاشة إغلاق رقمية زجاجية لحماية حسابات ورشتك عند العودة إلى التطبيق.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowShopModal(false);
                          setPinSetupRole('owner');
                          setShowPinSetup(true);
                        }}
                        className="w-full min-h-[44px] rounded-[12px] bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center gap-2"
                      >
                        <Lock className="w-4 h-4" />
                        <span>تفعيل القفل الرقمي (4 أرقام)</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Accountant PIN Setup */}
                <div className="border-t border-slate-100 pt-4 space-y-2.5">
                  <p className="text-sm font-extrabold text-slate-800">
                    كود المحاسب
                  </p>

                  {!pinEnabled && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[11px] font-bold text-amber-900">
                      فعّل رمز قفل صاحب الورشة أولاً
                    </div>
                  )}

                  {(() => {
                    const acctCfg = getAccountantPinConfig(merchantId);
                    const linkedPhoneDisplay = acctCfg?.linkedPhone || session.phoneNumber;
                    const acctAuth = isAccountantDeviceAuthorized(
                      merchantId,
                      currentDeviceId,
                      currentFingerprint,
                      acctCfg
                    );

                    return accountantPinEnabled ? (
                      <div className="bg-emerald-50 rounded-[14px] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#1A7F4B]">
                          <span className="flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 shrink-0" />
                            <span>كود المحاسب مفعّل</span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-700 tabular-nums" dir="ltr">
                            {linkedPhoneDisplay}
                          </span>
                        </div>

                        {isDesktopDevice ? (
                          acctAuth.allowed ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (acctAuth.needsBinding) {
                                  const boundCfg = updateAccountantDeviceBinding(
                                    merchantId,
                                    currentDeviceId,
                                    currentFingerprint || null,
                                    session.phoneNumber
                                  );
                                  if (boundCfg) {
                                    void syncSecurityConfigToFirestore(
                                      merchantId,
                                      'accountant_cfg',
                                      boundCfg
                                    );
                                  }
                                }
                                applyAccountantMode(true);
                                setShowShopModal(false);
                              }}
                              className="w-full min-h-[44px] rounded-[12px] bg-[#1A7F4B] text-white text-xs font-extrabold flex items-center justify-center gap-2"
                            >
                              <UserCheck className="w-4 h-4" />
                              <span>
                                {acctAuth.needsBinding
                                  ? 'ربط هذا الكمبيوتر والدخول بوضع المحاسب'
                                  : 'الدخول الآن بوضع المحاسب'}
                              </span>
                            </button>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2">
                                مرتبط بكمبيوتر آخر حالياً
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  const boundCfg = updateAccountantDeviceBinding(
                                    merchantId,
                                    currentDeviceId,
                                    currentFingerprint || null,
                                    session.phoneNumber
                                  );
                                  if (boundCfg) {
                                    void syncSecurityConfigToFirestore(
                                      merchantId,
                                      'accountant_cfg',
                                      boundCfg
                                    );
                                  }
                                  applyAccountantMode(true);
                                  setShowShopModal(false);
                                }}
                                className="w-full min-h-[42px] rounded-[12px] bg-[#1A7F4B] text-white text-xs font-extrabold"
                              >
                                ربط هذا الكمبيوتر للمحاسب
                              </button>
                            </div>
                          )
                        ) : (
                          <div className="rounded-xl bg-white/80 border border-emerald-200 px-3 py-2 text-[11px] font-bold text-slate-700">
                            دخول المحاسب متاح فقط من جهاز الكمبيوتر المثبت فيه التطبيق
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowShopModal(false);
                              setPinSetupRole('accountant');
                              setShowPinSetup(true);
                            }}
                            className="min-h-[42px] rounded-[12px] bg-white text-[#1A7F4B] border border-[#1A7F4B]/20 text-xs font-extrabold"
                          >
                            تغيير كود المحاسب
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const disabledCfg = disableAccountantPin(merchantId);
                              void syncSecurityConfigToFirestore(
                                merchantId,
                                'accountant_cfg',
                                disabledCfg
                              );
                              setAccountantPinEnabled(false);
                              applyAccountantMode(false);
                            }}
                            className="min-h-[42px] rounded-[12px] bg-red-50 text-red-700 text-xs font-extrabold"
                          >
                            إيقاف كود المحاسب
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowShopModal(false);
                          setPinSetupRole('accountant');
                          setShowPinSetup(true);
                        }}
                        className="w-full min-h-[46px] rounded-[12px] bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/25 text-xs font-extrabold flex items-center justify-center gap-2"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>تفعيل كود المحاسب (4 أرقام)</span>
                      </button>
                    );
                  })()}
                </div>
              </>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setShowShopModal(false);
                  setShowUserGuide(true);
                }}
                className="w-full min-h-[46px] rounded-[14px] bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20 font-extrabold text-xs flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>دليل الاستخدام بالصور والفيديو</span>
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    setShowShopModal(false);
                    setShowWelcomeInstall(true);
                  }}
                  className="w-full min-h-[46px] rounded-[14px] bg-slate-900 text-white font-extrabold text-xs flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>تثبيت التطبيق كأيقونة على الشاشة</span>
                </button>
              )}

              {!isAccountantMode && (
                <button
                  type="button"
                  onClick={() => {
                    setShowShopModal(false);
                    clearMerchantSession();
                    setIsPinLocked(false);
                    applyAccountantMode(false);
                    setSession(null);
                    setRegistrationError(null);
                  }}
                  className="w-full min-h-[46px] rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تبديل الحساب</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showPinSetup && (
        <GlassPinLockModal
          mode="setup"
          merchantId={merchantId}
          targetRole={pinSetupRole}
          linkedPhone={session.phoneNumber}
          currentDeviceId={currentDeviceId}
          currentDeviceFingerprint={currentFingerprint}
          shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
          onPinConfigSaved={(role, cfg) => {
            void syncSecurityConfigToFirestore(
              merchantId,
              role === 'owner' ? 'owner_pin' : 'accountant_cfg',
              cfg
            );
          }}
          onSuccess={() => {
            if (pinSetupRole === 'accountant') {
              setAccountantPinEnabled(true);
            } else {
              setPinEnabled(true);
              setShowPinAdvice(false);
            }
            setShowPinSetup(false);
            setIsPinLocked(false);
          }}
          onCancel={() => setShowPinSetup(false)}
        />
      )}

      {isPinLocked && (pinEnabled || accountantPinEnabled) && !showAdminModal && (
        <GlassPinLockModal
          mode="unlock"
          merchantId={merchantId}
          allowAccountantUnlock={
            isAccountantDeviceAuthorized(merchantId, currentDeviceId, currentFingerprint).allowed
          }
          shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
          onUnlockSuccess={(role) => {
            if (role === 'accountant') {
              const authCheck = isAccountantDeviceAuthorized(
                merchantId,
                currentDeviceId,
                currentFingerprint
              );
              if (authCheck.needsBinding) {
                const boundCfg = updateAccountantDeviceBinding(
                  merchantId,
                  currentDeviceId,
                  currentFingerprint || null,
                  session.phoneNumber
                );
                if (boundCfg) {
                  void syncSecurityConfigToFirestore(merchantId, 'accountant_cfg', boundCfg);
                }
              }
            }
            applyAccountantMode(role === 'accountant');
          }}
          onSuccess={() => setIsPinLocked(false)}
          onSwitchAccount={
            isAccountantMode
              ? undefined
              : () => {
                  clearMerchantSession();
                  setIsPinLocked(false);
                  applyAccountantMode(false);
                  setSession(null);
                  setRegistrationError(null);
                }
          }
        />
      )}

      {showOwnerUnlockModal && (
        <GlassPinLockModal
          mode="unlock"
          merchantId={merchantId}
          requireOwnerOnly={true}
          shopName={session.shopName || state.profile.merchantName || 'ورشة الإصلاح'}
          onUnlockSuccess={() => {
            applyAccountantMode(false);
          }}
          onSuccess={() => setShowOwnerUnlockModal(false)}
          onCancel={() => setShowOwnerUnlockModal(false)}
        />
      )}

      {showUnclosedDayGate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                  عندك يوم سابق لسه مفتوح، هل تريد اقفاله أولاً؟
                </h3>
                <p className="text-xs font-bold text-slate-500">
                  تاريخ اليوم المفتوح: {formatArabicFullDate(openDayContext.openDayDate)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {!isAccountantMode && (
                <>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <p className="text-[11px] font-bold text-slate-500">إجمالي البيع</p>
                    <p className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatRiyal(openDayContext.totalSales)} {currencyUnit}
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                    <p className="text-[11px] font-bold text-[#1A7F4B]">إجمالي الربح</p>
                    <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                      {formatRiyal(openDayContext.totalProfit)} {currencyUnit}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <p className="text-[11px] font-bold text-slate-500">إجمالي المشتريات</p>
                    <p className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatRiyal(openDayContext.totalPurchases)} {currencyUnit}
                    </p>
                  </div>
                </>
              )}
              <div
                className={`bg-slate-50 border border-slate-200 rounded-2xl p-3 ${
                  isAccountantMode ? 'col-span-2' : ''
                }`}
              >
                <p className="text-[11px] font-bold text-slate-500">عدد عمليات البيع</p>
                <p className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {openDayContext.salesCount} عملية
                </p>
              </div>
              <div className="col-span-2 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-[#1A7F4B]">حصلت ديون اليوم</p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {openDayContext.paymentsCount} دفعة وسند قبض
                  </p>
                </div>
                <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums">
                  {formatRiyal(openDayContext.totalDebtCollected)} {currencyUnit}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                <p className="text-[11px] font-bold text-slate-500">رصيد الصندوق الافتتاحي</p>
                <p className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatRiyal(openDayContext.openingCashBalance)} {currencyUnit}
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                <p className="text-[11px] font-bold text-[#1A7F4B]">رصيد الصندوق المرحّل</p>
                <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                  {formatRiyal(openDayContext.closingCashBalance)} {currencyUnit}
                </p>
              </div>
            </div>

            <p className="text-xs font-semibold text-slate-600 leading-relaxed">
              لا تبدأ يوم جديد إلا بعد إقفال اليوم السابق أو تأكيد المتابعة عليه. عند الإقفال تُحفظ الحسابات وتُحفظ نسخة احتياطية (باك أب) في جهازك ويُرحّل رصيد الصندوق لليوم التالي وتبقى كميات &quot;قطع الغيار&quot; وأجهزة التصليح المفتوحة كما هي.
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleCloseDay}
                className="w-full min-h-[52px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm active:scale-[0.98]"
              >
                نعم، اقفل واحفظ اليوم السابق
              </button>
              <button
                type="button"
                onClick={() => setConfirmedUnclosedKey(unclosedDayGateKey)}
                className="w-full min-h-[48px] rounded-[14px] bg-slate-100 text-slate-800 font-extrabold text-sm active:scale-[0.98]"
              >
                تأكيد المتابعة على نفس اليوم المفتوح
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdminModal && (
        <AdminLoginModal
          onClose={() => setShowAdminModal(false)}
          onAdminAuthenticated={(token) => {
            setShowAdminModal(false);
            setAdminToken(token);
          }}
        />
      )}

      {showWelcomeInstall &&
        !isInstalled &&
        !showAdminModal &&
        !isPinLocked &&
        !showUnclosedDayGate &&
        !showUserGuide && (
          <WelcomeInstallModal
            onContinue={handleCloseWelcomeInstall}
            onOpenGuide={() => setShowUserGuide(true)}
          />
        )}

      {showUserGuide && <UserGuideModal onClose={() => setShowUserGuide(false)} />}
    </div>
  );
}
