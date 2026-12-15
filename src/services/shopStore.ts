import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { createPreloadedProducts, mergeMissingSpareParts } from '../data/products';
import { createPreloadedRepairCategories } from '../data/repairCatalog';
import { getSyncDeviceId } from '../lib/deviceIdentity';
import { deriveMerchantIdFromPhone, normalizePhoneNumber } from '../lib/merchantId';
import type { StoredPinConfig } from '../lib/pinLock';
import {
  ClosedDayPaymentSnapshot,
  ClosedDayPurchaseSnapshot,
  ClosedDayRecord,
  ClosedDaySaleSnapshot,
  ClosedDayVoucherSnapshot,
  Customer,
  Payment,
  PaymentMethod,
  Product,
  Purchase,
  ReceiptVoucher,
  RepairDeviceCategory,
  RepairOrder,
  RepairPartUsage,
  RepairStatus,
  Sale,
  ShopProfile,
} from '../types';

const STORAGE_KEYS = {
  session: 'warsha_v1_workshop_session',
  legacyActivation: 'warsha_v1_legacy_activation',
};

const TRIAL_DAYS = 15;
const TRIAL_DURATION_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;

function merchantStorageKey(merchantId: string, section: string): string {
  const safeMerchant = merchantId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return `warsha_v1_w_${safeMerchant}_${section}`;
}

export type MerchantSubscriptionStatus = 'trial' | 'pending_payment' | 'active' | 'suspended';
export type PaidPlanDays = 90 | 180;

export interface MerchantSession {
  id?: string;
  merchantId: string;
  ownerName: string;
  phoneNumber: string;
  shopName: string;
  businessType: string;
  deviceId: string;
  deviceFingerprint?: string | null;
  status: MerchantSubscriptionStatus;
  planDays: 15 | 30 | 90 | 180;
  registeredAt: string;
  expiresAt: string;
  remainingDays?: number;
  pendingPlan?: PaidPlanDays | null;
  pendingAmount?: 3500 | 5000 | null;
  paymentReportedAt?: string | null;
  activatedAt?: string | null;
}

export interface FirestoreDeviceTrialRecord {
  deviceKey: string;
  deviceId: string;
  deviceFingerprint?: string;
  merchantId: string;
  phoneNumber?: string;
  shopName?: string;
  trialStartedAt: string;
  trialExpiresAt: string;
}

export interface SyncQueueItem {
  id: string;
  collection:
    | 'profile'
    | 'products'
    | 'customers'
    | 'sales'
    | 'debts'
    | 'purchases'
    | 'repair_categories'
    | 'repairs'
    | 'receipt_vouchers'
    | 'closed_days';
  docId: string;
  action: 'upsert' | 'delete';
  clientUpdatedAt: string;
  payload?: Record<string, unknown>;
}

export interface ShopDataState {
  profile: ShopProfile;
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  payments: Payment[];
  purchases: Purchase[];
  repairCategories: RepairDeviceCategory[];
  repairs: RepairOrder[];
  receiptVouchers: ReceiptVoucher[];
  closedDays: ClosedDayRecord[];
  deletedProductIds: string[];
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or restricted
  }
}

export function getOrCreateDeviceId(): string {
  return getSyncDeviceId();
}

export function getRemainingDays(expiresAt: string, nowMs = Date.now()): number {
  const exp = new Date(expiresAt).getTime();
  if (Number.isNaN(exp)) return 0;
  const diff = exp - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function isSessionExpired(session: MerchantSession | null, nowMs = Date.now()): boolean {
  if (!session) return true;
  if (session.status === 'suspended') return true;
  const exp = new Date(session.expiresAt).getTime();
  return Number.isNaN(exp) || exp <= nowMs;
}

export function getSavedMerchantSession(): MerchantSession | null {
  const saved = safeReadJson<MerchantSession | null>(STORAGE_KEYS.session, null);
  if (saved && saved.merchantId && saved.expiresAt && saved.deviceId) {
    return saved;
  }
  return null;
}

export function saveMerchantSession(session: MerchantSession): void {
  safeWriteJson(STORAGE_KEYS.session, session);
}

export function clearMerchantSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.removeItem(STORAGE_KEYS.legacyActivation);
  } catch {
    // ignore
  }
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function loadInitialShopState(merchantId: string | null): ShopDataState {
  const saved = getSavedMerchantSession();
  const activeId = merchantId || saved?.merchantId || 'pending';
  const defaultProfile: ShopProfile = {
    merchantName: saved?.shopName || saved?.ownerName || 'ورشة الإصلاح',
    ownerName: saved?.ownerName || '',
    shopName: saved?.shopName || '',
    businessType: saved?.businessType || '',
    city: 'صنعاء',
    onboardingDone: true,
  };

  const deletedProductIds = safeReadJson<string[]>(
    merchantStorageKey(activeId, 'deleted_product_ids'),
    []
  );
  let products = safeReadJson<Product[]>(merchantStorageKey(activeId, 'products'), []).filter(
    (p) => !p.id.startsWith('ws_cfg_')
  );
  if (!Array.isArray(products) || products.length === 0) {
    products = createPreloadedProducts();
    if (merchantId) {
      safeWriteJson(merchantStorageKey(activeId, 'products'), products);
    }
  } else {
    const merged = mergeMissingSpareParts(products, deletedProductIds);
    if (merged.added.length > 0) {
      products = merged.products;
      if (merchantId) {
        safeWriteJson(merchantStorageKey(activeId, 'products'), products);
      }
    }
  }

  let repairCategories = safeReadJson<RepairDeviceCategory[]>(
    merchantStorageKey(activeId, 'repair_categories'),
    []
  );
  if (!Array.isArray(repairCategories) || repairCategories.length === 0) {
    repairCategories = createPreloadedRepairCategories();
    if (merchantId) {
      safeWriteJson(merchantStorageKey(activeId, 'repair_categories'), repairCategories);
    }
  }

  const profile = safeReadJson<ShopProfile>(merchantStorageKey(activeId, 'profile'), defaultProfile);
  const customers = safeReadJson<Customer[]>(merchantStorageKey(activeId, 'customers'), []);
  const sales = safeReadJson<Sale[]>(merchantStorageKey(activeId, 'sales'), []);
  const payments = safeReadJson<Payment[]>(merchantStorageKey(activeId, 'debts'), []);
  const purchases = safeReadJson<Purchase[]>(merchantStorageKey(activeId, 'purchases'), []);
  const repairs = safeReadJson<RepairOrder[]>(merchantStorageKey(activeId, 'repairs'), []);
  const receiptVouchers = safeReadJson<ReceiptVoucher[]>(
    merchantStorageKey(activeId, 'receipt_vouchers'),
    []
  );
  const closedDays = safeReadJson<ClosedDayRecord[]>(
    merchantStorageKey(activeId, 'closed_days'),
    []
  );

  return {
    profile,
    products,
    customers,
    sales,
    payments,
    purchases,
    repairCategories,
    repairs,
    receiptVouchers,
    closedDays,
    deletedProductIds,
  };
}

export function saveLocalState(merchantId: string | null, state: ShopDataState): void {
  if (!merchantId) return;
  safeWriteJson(merchantStorageKey(merchantId, 'profile'), state.profile);
  safeWriteJson(merchantStorageKey(merchantId, 'products'), state.products);
  safeWriteJson(merchantStorageKey(merchantId, 'customers'), state.customers);
  safeWriteJson(merchantStorageKey(merchantId, 'sales'), state.sales);
  safeWriteJson(merchantStorageKey(merchantId, 'debts'), state.payments);
  safeWriteJson(merchantStorageKey(merchantId, 'purchases'), state.purchases);
  safeWriteJson(merchantStorageKey(merchantId, 'repair_categories'), state.repairCategories);
  safeWriteJson(merchantStorageKey(merchantId, 'repairs'), state.repairs);
  safeWriteJson(merchantStorageKey(merchantId, 'receipt_vouchers'), state.receiptVouchers);
  safeWriteJson(merchantStorageKey(merchantId, 'closed_days'), state.closedDays);
  safeWriteJson(merchantStorageKey(merchantId, 'deleted_product_ids'), state.deletedProductIds);
}

export function enqueueSync(
  merchantId: string,
  item: Omit<SyncQueueItem, 'id' | 'clientUpdatedAt'> & { clientUpdatedAt?: string }
): void {
  const key = merchantStorageKey(merchantId, 'queue');
  const queue = safeReadJson<SyncQueueItem[]>(key, []);
  const filtered = queue.filter(
    (q) => !(q.collection === item.collection && q.docId === item.docId)
  );
  filtered.push({
    ...item,
    id: makeSafeId('sync'),
    clientUpdatedAt: item.clientUpdatedAt || new Date().toISOString(),
  });
  safeWriteJson(key, filtered);
}

export function mergeByTimestamp<T extends { id: string; updatedAt: string }>(
  localItems: T[],
  remoteItems: T[]
): T[] {
  const map = new Map<string, T>();
  for (const local of localItems) {
    map.set(local.id, local);
  }
  for (const remote of remoteItems) {
    const existing = map.get(remote.id);
    if (!existing) {
      map.set(remote.id, remote);
      continue;
    }
    const remoteMs = Date.parse(remote.updatedAt);
    const localMs = Date.parse(existing.updatedAt);
    if (Number.isNaN(localMs) || (!Number.isNaN(remoteMs) && remoteMs >= localMs)) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values());
}

function clampStr(value: string | undefined | null, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function resolveRemoteUpdatedAt(d: Record<string, unknown>): string {
  if (typeof d.clientUpdatedAt === 'string' && d.clientUpdatedAt.trim()) {
    return d.clientUpdatedAt;
  }
  const ts = d.updatedAt as { toDate?: () => Date } | undefined;
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return '1970-01-01T00:00:00.000Z';
}

function buildFirestorePayload(
  merchantId: string,
  col: SyncQueueItem['collection'],
  data: Record<string, unknown>,
  clientUpdatedAt: string
): Record<string, unknown> {
  const safeClientUpdatedAt = clampStr(clientUpdatedAt || new Date().toISOString(), 40);

  if (col === 'profile') {
    const p = data as unknown as ShopProfile;
    const savedSession = getSavedMerchantSession();
    const matchesSession = savedSession && savedSession.merchantId === merchantId;
    const payload: Record<string, unknown> = {
      merchantId,
      merchantName: clampStr(p.merchantName || 'ورشة الإصلاح', 100) || 'ورشة الإصلاح',
      city: clampStr(p.city || 'صنعاء', 60) || 'صنعاء',
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
    const ownerName = clampStr(p.ownerName || (matchesSession ? savedSession.ownerName : ''), 100);
    const shopName = clampStr(p.shopName || (matchesSession ? savedSession.shopName : ''), 100);
    const businessType = clampStr(
      p.businessType || (matchesSession ? savedSession.businessType : ''),
      60
    );
    if (ownerName) payload.ownerName = ownerName;
    if (shopName) payload.shopName = shopName;
    if (businessType) payload.businessType = businessType;

    if (matchesSession) {
      const phone = clampStr(savedSession.phoneNumber, 30);
      if (phone) payload.phoneNumber = phone;
      if (savedSession.deviceId) payload.deviceId = clampStr(savedSession.deviceId, 128);
      if (savedSession.deviceFingerprint) {
        payload.deviceFingerprint = clampStr(savedSession.deviceFingerprint, 128);
      }
      if (['trial', 'pending_payment', 'active', 'suspended'].includes(savedSession.status)) {
        payload.subscriptionStatus = savedSession.status;
      }
      if ([15, 30, 90, 180].includes(savedSession.planDays)) {
        payload.planDays = savedSession.planDays;
      }
      if (savedSession.registeredAt) {
        payload.registeredAt = clampStr(savedSession.registeredAt, 40);
      }
      if (savedSession.expiresAt) {
        payload.expiresAt = clampStr(savedSession.expiresAt, 40);
      }
      payload.pendingPlan =
        savedSession.pendingPlan === 90 || savedSession.pendingPlan === 180
          ? savedSession.pendingPlan
          : null;
      payload.pendingAmount =
        typeof savedSession.pendingAmount === 'number' && savedSession.pendingAmount >= 0
          ? savedSession.pendingAmount
          : null;
      payload.paymentReportedAt = savedSession.paymentReportedAt
        ? clampStr(savedSession.paymentReportedAt, 40)
        : null;
      payload.activatedAt = savedSession.activatedAt
        ? clampStr(savedSession.activatedAt, 40)
        : null;
    }
    return payload;
  }
  if (col === 'products') {
    const pr = data as unknown as Product;
    const cost =
      pr.costPrice !== null && Number.isFinite(pr.costPrice) && pr.costPrice >= 0
        ? pr.costPrice
        : null;
    const sell =
      pr.sellingPrice !== null && Number.isFinite(pr.sellingPrice) && pr.sellingPrice >= 0
        ? pr.sellingPrice
        : null;
    const profit = cost !== null && sell !== null ? sell - cost : null;
    const stock =
      pr.stock !== null && Number.isFinite(pr.stock) && pr.stock >= 0 ? pr.stock : null;
    return {
      merchantId,
      name: clampStr(pr.name || 'قطعة غيار', 120) || 'قطعة غيار',
      unit: clampStr(pr.unit || 'قطعة', 40) || 'قطعة',
      note: clampStr(pr.note, 300),
      costPrice: cost,
      sellingPrice: sell,
      profit,
      stock,
      inventoryCategory: 'spare_part',
      isCustom: Boolean(pr.isCustom),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'customers') {
    const c = data as unknown as Customer;
    return {
      merchantId,
      name: clampStr(c.name || 'زبون', 100) || 'زبون',
      phone: clampStr(c.phone, 30),
      totalDebt: Math.max(0, Number(c.totalDebt) || 0),
      lastPaymentDate: c.lastPaymentDate ? clampStr(c.lastPaymentDate, 40) : null,
      isBlocked: Boolean(c.isBlocked),
      isArchived: Boolean(c.isArchived),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'sales') {
    const s = data as unknown as Sale;
    const validMethod: PaymentMethod = (
      ['cash', 'jeeb', 'onecash', 'kuraimi', 'mfloos', 'bank', 'other'].includes(s.paymentMethod)
        ? s.paymentMethod
        : 'cash'
    ) as PaymentMethod;
    return {
      merchantId,
      customerId: s.customerId ? clampStr(s.customerId, 128) : null,
      customerName: clampStr(s.customerName || 'زبون نقدي', 100) || 'زبون نقدي',
      totalSelling: Math.max(0, Number(s.totalSelling) || 0),
      totalCost: Math.max(0, Number(s.totalCost) || 0),
      totalProfit: Number(s.totalProfit) || 0,
      paid: Math.max(0, Number(s.paid) || 0),
      remaining: Math.max(0, Number(s.remaining) || 0),
      paymentMethod: validMethod,
      transferNote: clampStr(s.transferNote, 200),
      manualNote: clampStr(s.manualNote, 300),
      itemsSummary: clampStr(s.itemsSummary, 500),
      department: s.department === 'repair' ? 'repair' : 'direct_parts',
      date: clampStr(s.date || new Date().toISOString(), 40),
      isDebt: Boolean(s.isDebt),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'debts') {
    const pay = data as unknown as Payment;
    const validMethod: PaymentMethod = (
      ['cash', 'jeeb', 'onecash', 'kuraimi', 'mfloos', 'bank', 'other'].includes(pay.paymentMethod)
        ? pay.paymentMethod
        : 'cash'
    ) as PaymentMethod;
    return {
      merchantId,
      customerId: clampStr(pay.customerId, 128),
      amount: Math.max(0, Number(pay.amount) || 0),
      paymentMethod: validMethod,
      date: clampStr(pay.date || new Date().toISOString(), 40),
      note: clampStr(pay.note, 200),
      isForgiven: Boolean(pay.isForgiven),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'repair_categories') {
    const cat = data as unknown as RepairDeviceCategory;
    return {
      merchantId,
      name: clampStr(cat.name || 'جهاز', 100) || 'جهاز',
      isDefault: Boolean(cat.isDefault),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'repairs') {
    const rep = data as unknown as RepairOrder;
    const partsUsedJson = JSON.stringify(rep.partsUsed ?? []).slice(0, 100000);
    const validStatus: RepairStatus = (
      ['under_repair', 'ready', 'delivered', 'cancelled'].includes(rep.status)
        ? rep.status
        : 'under_repair'
    ) as RepairStatus;
    return {
      merchantId,
      trackingNumber: Math.max(1, Math.round(Number(rep.trackingNumber) || 1)),
      customerId: clampStr(rep.customerId, 128),
      customerName: clampStr(rep.customerName || 'زبون', 100) || 'زبون',
      customerPhone: clampStr(rep.customerPhone, 30),
      deviceCategory: clampStr(rep.deviceCategory || 'جهاز', 100) || 'جهاز',
      model: clampStr(rep.model, 120),
      power: clampStr(rep.power, 100),
      faultDescription: clampStr(rep.faultDescription, 500),
      receivedAt: clampStr(rep.receivedAt || new Date().toISOString(), 40),
      hasWarranty: Boolean(rep.hasWarranty),
      warrantyDuration: clampStr(rep.warrantyDuration, 100),
      partsUsedJson,
      partsTotal: Math.max(0, Number(rep.partsTotal) || 0),
      repairFee: Math.max(0, Number(rep.repairFee) || 0),
      totalCost: Math.max(0, Number(rep.totalCost) || 0),
      status: validStatus,
      repairedAt: rep.repairedAt ? clampStr(rep.repairedAt, 40) : null,
      deliveredAt: rep.deliveredAt ? clampStr(rep.deliveredAt, 40) : null,
      notes: clampStr(rep.notes, 500),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'receipt_vouchers') {
    const v = data as unknown as ReceiptVoucher;
    const validMethod: PaymentMethod = (
      ['cash', 'jeeb', 'onecash', 'kuraimi', 'mfloos', 'bank', 'other'].includes(v.paymentMethod)
        ? v.paymentMethod
        : 'cash'
    ) as PaymentMethod;
    const isReversal = Boolean(v.isReversal);
    const rawAmt = Number(v.amount) || 0;
    const safeAmount = isReversal
      ? -Math.max(0.01, Math.abs(rawAmt))
      : Math.max(0.01, Math.abs(rawAmt));
    return {
      merchantId,
      voucherNumber: Math.max(1, Math.round(Number(v.voucherNumber) || 1)),
      customerId: clampStr(v.customerId, 128),
      customerName: clampStr(v.customerName || 'زبون', 100) || 'زبون',
      customerPhone: clampStr(v.customerPhone, 30),
      repairId: v.repairId ? clampStr(v.repairId, 128) : null,
      amount: safeAmount,
      paymentMethod: validMethod,
      paymentDate: clampStr(v.paymentDate || new Date().toISOString(), 40),
      reasonLabel: clampStr(v.reasonLabel, 200),
      note: clampStr(v.note, 300),
      isReversal,
      reversesVoucherId: v.reversesVoucherId ? clampStr(v.reversesVoucherId, 128) : null,
      reversesVoucherNumber:
        typeof v.reversesVoucherNumber === 'number' && v.reversesVoucherNumber >= 1
          ? Math.round(v.reversesVoucherNumber)
          : null,
      reversedByVoucherId: v.reversedByVoucherId ? clampStr(v.reversedByVoucherId, 128) : null,
      reversedByVoucherNumber:
        typeof v.reversedByVoucherNumber === 'number' && v.reversedByVoucherNumber >= 1
          ? Math.round(v.reversedByVoucherNumber)
          : null,
      createdAt: clampStr(v.createdAt || v.paymentDate || new Date().toISOString(), 40),
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  if (col === 'closed_days') {
    const cd = data as unknown as ClosedDayRecord;
    const rawDetails = JSON.stringify({
      totalDebtCollected: Number(cd.totalDebtCollected) || 0,
      openingCashBalance: Number(cd.openingCashBalance) || 0,
      cashInToday: Number(cd.cashInToday) || 0,
      cashOutToday: Number(cd.cashOutToday) || 0,
      closingCashBalance: Number(cd.closingCashBalance) || 0,
      paymentsCount: Math.max(0, Math.round(Number(cd.paymentsCount) || 0)),
      vouchersCount: Math.max(0, Math.round(Number(cd.vouchersCount) || 0)),
      saleIds: cd.saleIds ?? [],
      purchaseIds: cd.purchaseIds ?? [],
      paymentIds: cd.paymentIds ?? [],
      voucherIds: cd.voucherIds ?? [],
      salesSnapshot: cd.salesSnapshot ?? [],
      purchasesSnapshot: cd.purchasesSnapshot ?? [],
      paymentsSnapshot: cd.paymentsSnapshot ?? [],
      vouchersSnapshot: cd.vouchersSnapshot ?? [],
    });
    const detailsJson =
      rawDetails.length <= 200000
        ? rawDetails
        : JSON.stringify({
            totalDebtCollected: Number(cd.totalDebtCollected) || 0,
            openingCashBalance: Number(cd.openingCashBalance) || 0,
            cashInToday: Number(cd.cashInToday) || 0,
            cashOutToday: Number(cd.cashOutToday) || 0,
            closingCashBalance: Number(cd.closingCashBalance) || 0,
            paymentsCount: Math.max(0, Math.round(Number(cd.paymentsCount) || 0)),
            vouchersCount: Math.max(0, Math.round(Number(cd.vouchersCount) || 0)),
            saleIds: cd.saleIds ?? [],
            purchaseIds: cd.purchaseIds ?? [],
            paymentIds: cd.paymentIds ?? [],
            voucherIds: cd.voucherIds ?? [],
            salesSnapshot: (cd.salesSnapshot ?? []).slice(0, 150),
            purchasesSnapshot: (cd.purchasesSnapshot ?? []).slice(0, 150),
            paymentsSnapshot: (cd.paymentsSnapshot ?? []).slice(0, 150),
            vouchersSnapshot: (cd.vouchersSnapshot ?? []).slice(0, 150),
          }).slice(0, 200000);
    return {
      merchantId,
      dayDate: clampStr(cd.dayDate || new Date().toISOString(), 40),
      openedAt: clampStr(cd.openedAt || cd.dayDate || new Date().toISOString(), 40),
      closedAt: clampStr(cd.closedAt || new Date().toISOString(), 40),
      totalSales: Math.max(0, Number(cd.totalSales) || 0),
      totalProfit: Number(cd.totalProfit) || 0,
      totalPurchases: Math.max(0, Number(cd.totalPurchases) || 0),
      salesCount: Math.max(0, Math.round(Number(cd.salesCount) || 0)),
      purchasesCount: Math.max(0, Math.round(Number(cd.purchasesCount) || 0)),
      detailsJson,
      isLocked: true,
      clientUpdatedAt: safeClientUpdatedAt,
      updatedAt: serverTimestamp(),
    };
  }
  const pur = data as unknown as Purchase;
  return {
    merchantId,
    amount: Math.max(0, Number(pur.amount) || 0),
    note: clampStr(pur.note, 200),
    department: pur.department === 'repair' ? 'repair' : 'direct_parts',
    date: clampStr(pur.date || new Date().toISOString(), 40),
    clientUpdatedAt: safeClientUpdatedAt,
    updatedAt: serverTimestamp(),
  };
}

let isFlushing = false;

export async function flushSyncQueue(merchantId: string | null): Promise<void> {
  if (!merchantId || !navigator.onLine || isFlushing) {
    return;
  }

  const key = merchantStorageKey(merchantId, 'queue');
  const queue = safeReadJson<SyncQueueItem[]>(key, []);
  if (queue.length === 0) return;

  isFlushing = true;
  const remainingQueue: SyncQueueItem[] = [];

  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        const subCollection = item.collection === 'products' ? 'spare_parts' : item.collection;
        const ref =
          item.collection === 'profile'
            ? doc(db, 'workshops', merchantId)
            : doc(db, 'workshops', merchantId, subCollection, item.docId);

        if (item.action === 'delete') {
          await deleteDoc(ref);
        } else if (item.payload) {
          // Last-Write-Wins check against server before overwriting existing doc
          try {
            const remoteSnap = await getDocFromServer(ref);
            if (remoteSnap.exists()) {
              const remoteUpdatedAt = resolveRemoteUpdatedAt(
                remoteSnap.data() as Record<string, unknown>
              );
              const remoteMs = Date.parse(remoteUpdatedAt);
              const localMs = Date.parse(item.clientUpdatedAt);
              if (!Number.isNaN(remoteMs) && !Number.isNaN(localMs) && remoteMs > localMs) {
                continue;
              }
            }
          } catch {
            // Proceed or handle offline quietly below
          }

          const clean = buildFirestorePayload(
            merchantId,
            item.collection,
            item.payload,
            item.clientUpdatedAt
          );

          if (item.collection === 'profile') {
            try {
              const existingSnap = await getDocFromServer(ref);
              if (existingSnap.exists()) {
                const existing = existingSnap.data() as Record<string, unknown>;
                if (typeof existing.registeredAt === 'string' && existing.registeredAt) {
                  clean.registeredAt = clampStr(existing.registeredAt, 40);
                }
                const existingStatus = String(existing.subscriptionStatus ?? '');
                const cleanStatus = String(clean.subscriptionStatus ?? '');
                const existingExpMs = Date.parse(String(existing.expiresAt ?? ''));
                const cleanExpMs = Date.parse(String(clean.expiresAt ?? ''));
                const shouldKeepExistingSub =
                  existingStatus === 'suspended' ||
                  (existingStatus === 'active' &&
                    (cleanStatus !== 'active' ||
                      (Number.isFinite(existingExpMs) &&
                        (!Number.isFinite(cleanExpMs) || existingExpMs >= cleanExpMs)))) ||
                  (existingStatus === 'pending_payment' && cleanStatus === 'trial');

                if (shouldKeepExistingSub) {
                  clean.subscriptionStatus = existingStatus;
                  if (typeof existing.planDays === 'number') clean.planDays = existing.planDays;
                  if (typeof existing.expiresAt === 'string' && existing.expiresAt) {
                    clean.expiresAt = clampStr(existing.expiresAt, 40);
                  }
                  clean.pendingPlan =
                    existing.pendingPlan === 90 || existing.pendingPlan === 180
                      ? existing.pendingPlan
                      : null;
                  clean.pendingAmount =
                    typeof existing.pendingAmount === 'number' ? existing.pendingAmount : null;
                  clean.paymentReportedAt =
                    typeof existing.paymentReportedAt === 'string'
                      ? clampStr(existing.paymentReportedAt, 40)
                      : null;
                  clean.activatedAt =
                    typeof existing.activatedAt === 'string'
                      ? clampStr(existing.activatedAt, 40)
                      : null;
                } else if (
                  existingStatus === 'trial' &&
                  cleanStatus === 'trial' &&
                  typeof existing.expiresAt === 'string' &&
                  existing.expiresAt
                ) {
                  clean.expiresAt = clampStr(existing.expiresAt, 40);
                }
              }
            } catch {
              // ignore server read failure
            }
          }

          await setDoc(ref, clean, { merge: false });
        }
      } catch {
        // Silent background retry later when connectivity/permissions allow
        remainingQueue.push(...queue.slice(i));
        break;
      }
    }

    safeWriteJson(key, remainingQueue);
  } finally {
    isFlushing = false;
  }
}

function isValidDeviceKey(key: string | undefined | null): key is string {
  return typeof key === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(key.trim());
}

export async function lookupFirestoreDeviceTrial(
  deviceId: string,
  deviceFingerprint?: string | null
): Promise<FirestoreDeviceTrialRecord | null> {
  const keys = Array.from(
    new Set([deviceFingerprint, deviceId].filter((k): k is string => isValidDeviceKey(k)))
  );
  if (keys.length === 0) return null;

  for (const key of keys) {
    try {
      const ref = doc(db, 'workshop_device_trials', key);
      let snap;
      try {
        snap = await getDocFromServer(ref);
      } catch {
        snap = await getDoc(ref);
      }
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        if (typeof d.trialExpiresAt === 'string' && typeof d.merchantId === 'string') {
          return {
            deviceKey: String(d.deviceKey ?? key),
            deviceId: String(d.deviceId ?? key),
            deviceFingerprint:
              typeof d.deviceFingerprint === 'string' ? d.deviceFingerprint : undefined,
            merchantId: d.merchantId,
            phoneNumber: typeof d.phoneNumber === 'string' ? d.phoneNumber : undefined,
            shopName: typeof d.shopName === 'string' ? d.shopName : undefined,
            trialStartedAt:
              typeof d.trialStartedAt === 'string' ? d.trialStartedAt : new Date().toISOString(),
            trialExpiresAt: d.trialExpiresAt,
          };
        }
      }
    } catch {
      // ignore read failure silently
    }
  }
  return null;
}

function parseMerchantDocToSession(
  merchantId: string,
  d: Record<string, unknown>,
  fallbackPhone?: string,
  fallbackDeviceId?: string,
  fallbackFingerprint?: string | null
): MerchantSession | null {
  if (typeof d.expiresAt !== 'string' || typeof d.registeredAt !== 'string') {
    return null;
  }

  const status = (
    ['trial', 'pending_payment', 'active', 'suspended'].includes(String(d.subscriptionStatus))
      ? String(d.subscriptionStatus)
      : 'trial'
  ) as MerchantSubscriptionStatus;
  const rawPlan = Number(d.planDays);
  const planDays: 15 | 30 | 90 | 180 =
    rawPlan === 180 ? 180 : rawPlan === 90 ? 90 : rawPlan === 30 ? 30 : 15;
  const pendingPlan: PaidPlanDays | null =
    d.pendingPlan === 180 ? 180 : d.pendingPlan === 90 ? 90 : null;

  return {
    id: merchantId,
    merchantId,
    ownerName: typeof d.ownerName === 'string' && d.ownerName ? d.ownerName : 'فني',
    phoneNumber:
      typeof d.phoneNumber === 'string' && d.phoneNumber ? d.phoneNumber : fallbackPhone || '',
    shopName:
      typeof d.shopName === 'string' && d.shopName
        ? d.shopName
        : typeof d.merchantName === 'string' && d.merchantName
          ? d.merchantName
          : 'ورشة الإصلاح',
    businessType: typeof d.businessType === 'string' && d.businessType ? d.businessType : 'صيانة عامة',
    deviceId:
      typeof d.deviceId === 'string' && d.deviceId
        ? d.deviceId
        : fallbackDeviceId !== undefined
          ? fallbackDeviceId
          : '',
    deviceFingerprint:
      typeof d.deviceFingerprint === 'string'
        ? d.deviceFingerprint
        : fallbackFingerprint ?? null,
    status,
    planDays,
    registeredAt: d.registeredAt,
    expiresAt: d.expiresAt,
    pendingPlan,
    pendingAmount: typeof d.pendingAmount === 'number' ? (d.pendingAmount as 3500 | 5000) : null,
    paymentReportedAt: typeof d.paymentReportedAt === 'string' ? d.paymentReportedAt : null,
    activatedAt: typeof d.activatedAt === 'string' ? d.activatedAt : null,
  };
}

export async function lookupFirestoreMerchantById(
  merchantId: string,
  fallbackDeviceId?: string,
  fallbackFingerprint?: string | null
): Promise<MerchantSession | null> {
  if (!merchantId || !/^[a-zA-Z0-9_-]{32,128}$/.test(merchantId)) return null;
  try {
    const ref = doc(db, 'workshops', merchantId);
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return null;
    return parseMerchantDocToSession(
      merchantId,
      snap.data() as Record<string, unknown>,
      undefined,
      fallbackDeviceId,
      fallbackFingerprint
    );
  } catch {
    return null;
  }
}

export async function lookupFirestoreMerchantByPhone(
  rawPhone: string,
  fallbackDeviceId?: string,
  fallbackFingerprint?: string | null
): Promise<MerchantSession | null> {
  const normalizedPhone = normalizePhoneNumber(rawPhone);
  if (!normalizedPhone || normalizedPhone.length < 8) return null;

  try {
    const merchantId = await deriveMerchantIdFromPhone(normalizedPhone);
    const ref = doc(db, 'workshops', merchantId);
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return null;

    return parseMerchantDocToSession(
      merchantId,
      snap.data() as Record<string, unknown>,
      normalizedPhone,
      fallbackDeviceId ?? getSyncDeviceId(),
      fallbackFingerprint
    );
  } catch {
    return null;
  }
}

export async function syncMerchantAccountToFirestore(
  session: MerchantSession,
  deviceFingerprint?: string | null,
  options?: { strict?: boolean }
): Promise<MerchantSession> {
  if (!session.merchantId || typeof navigator === 'undefined' || !navigator.onLine) {
    if (options?.strict) {
      throw new Error('OFFLINE');
    }
    return session;
  }

  const nowIso = new Date().toISOString();
  const effectiveFingerprint = deviceFingerprint || session.deviceFingerprint || null;
  let mergedSession: MerchantSession = {
    ...session,
    deviceFingerprint: effectiveFingerprint,
  };

  // 1. Persist full workshop profile + phone + device + subscription status to /workshops/{merchantId}
  const profilePath = `workshops/${session.merchantId}`;
  try {
    const profileRef = doc(db, 'workshops', session.merchantId);
    let existingProfile: Record<string, unknown> | null = null;
    try {
      const snap = await getDocFromServer(profileRef);
      if (snap.exists()) existingProfile = snap.data() as Record<string, unknown>;
    } catch {
      // ignore if offline or missing
    }

    const lockedRegisteredAt =
      existingProfile && typeof existingProfile.registeredAt === 'string' && existingProfile.registeredAt
        ? clampStr(existingProfile.registeredAt, 40)
        : clampStr(session.registeredAt || nowIso, 40);

    const existingParsed = existingProfile
      ? parseMerchantDocToSession(
          session.merchantId,
          existingProfile,
          session.phoneNumber,
          session.deviceId,
          effectiveFingerprint
        )
      : null;

    // Never allow a stale local session to overwrite an authoritative Firestore active/suspended state
    let effectiveStatus: MerchantSubscriptionStatus = session.status;
    let effectivePlanDays: 15 | 30 | 90 | 180 = [15, 30, 90, 180].includes(session.planDays)
      ? session.planDays
      : TRIAL_DAYS;
    let effectiveExpiresAt = clampStr(session.expiresAt || nowIso, 40);
    let effectivePendingPlan: PaidPlanDays | null =
      session.pendingPlan === 90 || session.pendingPlan === 180 ? session.pendingPlan : null;
    let effectivePendingAmount: 3500 | 5000 | null =
      typeof session.pendingAmount === 'number' && session.pendingAmount >= 0
        ? (session.pendingAmount as 3500 | 5000)
        : null;
    let effectivePaymentReportedAt: string | null = session.paymentReportedAt
      ? clampStr(session.paymentReportedAt, 40)
      : null;
    let effectiveActivatedAt: string | null = session.activatedAt
      ? clampStr(session.activatedAt, 40)
      : null;

    if (existingParsed) {
      const existingExpMs = Date.parse(existingParsed.expiresAt);
      const localExpMs = Date.parse(session.expiresAt);
      const existingActMs = Date.parse(existingParsed.activatedAt || '');
      const localPayMs = Date.parse(session.paymentReportedAt || '');

      const shouldAdoptExistingActive =
        existingParsed.status === 'active' &&
        (session.status === 'trial' ||
          (session.status === 'active' &&
            Number.isFinite(existingExpMs) &&
            (!Number.isFinite(localExpMs) || existingExpMs >= localExpMs)) ||
          (session.status === 'pending_payment' &&
            Number.isFinite(existingActMs) &&
            (!Number.isFinite(localPayMs) || existingActMs > localPayMs)));

      const shouldAdoptExistingPending =
        existingParsed.status === 'pending_payment' && session.status === 'trial';

      if (existingParsed.status === 'suspended' && session.status !== 'suspended') {
        effectiveStatus = 'suspended';
        effectivePlanDays = existingParsed.planDays;
        effectiveExpiresAt = clampStr(existingParsed.expiresAt, 40);
        effectivePendingPlan = existingParsed.pendingPlan ?? null;
        effectivePendingAmount = existingParsed.pendingAmount ?? null;
        effectivePaymentReportedAt = existingParsed.paymentReportedAt ?? null;
        effectiveActivatedAt = existingParsed.activatedAt ?? null;
      } else if (shouldAdoptExistingActive || shouldAdoptExistingPending) {
        effectiveStatus = existingParsed.status;
        effectivePlanDays = existingParsed.planDays;
        effectiveExpiresAt = clampStr(existingParsed.expiresAt, 40);
        effectivePendingPlan = existingParsed.pendingPlan ?? null;
        effectivePendingAmount = existingParsed.pendingAmount ?? null;
        effectivePaymentReportedAt = existingParsed.paymentReportedAt ?? null;
        effectiveActivatedAt = existingParsed.activatedAt ?? null;
      } else if (
        existingParsed.status === 'trial' &&
        session.status === 'trial' &&
        Number.isFinite(existingExpMs) &&
        (!Number.isFinite(localExpMs) || existingExpMs < localExpMs)
      ) {
        effectiveExpiresAt = clampStr(existingParsed.expiresAt, 40);
      }
    }

    const existingCity =
      existingProfile && typeof existingProfile.city === 'string' && existingProfile.city
        ? existingProfile.city
        : 'صنعاء';

    const profileDoc: Record<string, unknown> = {
      merchantId: session.merchantId,
      merchantName: clampStr(session.shopName || session.ownerName || 'ورشة الإصلاح', 100) || 'ورشة الإصلاح',
      city: clampStr(existingCity, 60) || 'صنعاء',
      ownerName: clampStr(session.ownerName || 'فني', 100),
      shopName: clampStr(session.shopName || 'ورشة الإصلاح', 100),
      businessType: clampStr(session.businessType || 'صيانة عامة', 60),
      phoneNumber: clampStr(session.phoneNumber, 30),
      deviceId: session.deviceId ? clampStr(session.deviceId, 128) : null,
      deviceFingerprint: effectiveFingerprint ? clampStr(effectiveFingerprint, 128) : null,
      subscriptionStatus: effectiveStatus,
      planDays: effectivePlanDays,
      registeredAt: lockedRegisteredAt,
      expiresAt: effectiveExpiresAt,
      pendingPlan: effectivePendingPlan,
      pendingAmount: effectivePendingAmount,
      paymentReportedAt: effectivePaymentReportedAt,
      activatedAt: effectiveActivatedAt,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    };

    await setDoc(profileRef, profileDoc, { merge: false });
    mergedSession = {
      ...session,
      deviceFingerprint: effectiveFingerprint,
      status: effectiveStatus,
      planDays: effectivePlanDays,
      registeredAt: lockedRegisteredAt,
      expiresAt: effectiveExpiresAt,
      pendingPlan: effectivePendingPlan,
      pendingAmount: effectivePendingAmount,
      paymentReportedAt: effectivePaymentReportedAt,
      activatedAt: effectiveActivatedAt,
    };
  } catch (err) {
    if (options?.strict) {
      handleFirestoreError(err, OperationType.WRITE, profilePath);
    }
  }

  // 2. Persist immutable per-device trial lock to /workshop_device_trials/{deviceKey}
  const keysToBind = Array.from(
    new Set([session.deviceId, effectiveFingerprint].filter((k): k is string => isValidDeviceKey(k)))
  );
  const regMs = Date.parse(mergedSession.registeredAt);
  const safeStartedAt = Number.isFinite(regMs) ? new Date(regMs).toISOString() : nowIso;
  const maxTrialExpMs = (Number.isFinite(regMs) ? regMs : Date.now()) + TRIAL_DURATION_MS;
  const sessExpMs = Date.parse(mergedSession.expiresAt);
  const candidateTrialExpiresAt =
    mergedSession.status === 'active'
      ? new Date(maxTrialExpMs).toISOString()
      : Number.isFinite(sessExpMs)
        ? new Date(Math.min(sessExpMs, maxTrialExpMs)).toISOString()
        : new Date(maxTrialExpMs).toISOString();

  for (const deviceKey of keysToBind) {
    try {
      const trialRef = doc(db, 'workshop_device_trials', deviceKey);
      let existingTrial: Record<string, unknown> | null = null;
      try {
        const snap = await getDocFromServer(trialRef);
        if (snap.exists()) existingTrial = snap.data() as Record<string, unknown>;
      } catch {
        // ignore
      }

      const trialStartedAt =
        existingTrial && typeof existingTrial.trialStartedAt === 'string'
          ? clampStr(existingTrial.trialStartedAt, 40)
          : clampStr(safeStartedAt, 40);
      const trialExpiresAt =
        existingTrial && typeof existingTrial.trialExpiresAt === 'string'
          ? clampStr(existingTrial.trialExpiresAt, 40)
          : clampStr(candidateTrialExpiresAt, 40);

      const trialPayload: Record<string, unknown> = {
        deviceKey,
        deviceId: clampStr(mergedSession.deviceId || deviceKey, 128),
        merchantId: mergedSession.merchantId,
        phoneNumber: clampStr(mergedSession.phoneNumber, 30),
        shopName: clampStr(mergedSession.shopName || 'ورشة الإصلاح', 100),
        trialStartedAt,
        trialExpiresAt,
        clientUpdatedAt: nowIso,
        updatedAt: serverTimestamp(),
      };
      if (effectiveFingerprint) {
        trialPayload.deviceFingerprint = clampStr(effectiveFingerprint, 128);
      }

      await setDoc(trialRef, trialPayload, { merge: false });
    } catch {
      // Silent background persistence
    }
  }

  return mergedSession;
}

export async function adminUpdateMerchantInFirestore(
  merchant: MerchantSession
): Promise<MerchantSession> {
  if (!merchant.merchantId) {
    throw new Error('Missing merchantId');
  }
  const nowIso = new Date().toISOString();
  const profilePath = `workshops/${merchant.merchantId}`;
  const profileRef = doc(db, 'workshops', merchant.merchantId);

  let existingProfile: Record<string, unknown> | null = null;
  try {
    const snap = await getDocFromServer(profileRef);
    if (snap.exists()) existingProfile = snap.data() as Record<string, unknown>;
  } catch {
    // ignore if creating new doc or offline read
  }

  const lockedRegisteredAt =
    existingProfile && typeof existingProfile.registeredAt === 'string' && existingProfile.registeredAt
      ? clampStr(existingProfile.registeredAt, 40)
      : clampStr(merchant.registeredAt || nowIso, 40);
  const existingCity =
    existingProfile && typeof existingProfile.city === 'string' && existingProfile.city
      ? existingProfile.city
      : 'صنعاء';

  const profileDoc: Record<string, unknown> = {
    merchantId: merchant.merchantId,
    merchantName: clampStr(merchant.shopName || merchant.ownerName || 'ورشة الإصلاح', 100) || 'ورشة الإصلاح',
    city: clampStr(existingCity, 60) || 'صنعاء',
    ownerName: clampStr(merchant.ownerName || 'فني', 100),
    shopName: clampStr(merchant.shopName || 'ورشة الإصلاح', 100),
    businessType: clampStr(merchant.businessType || 'صيانة عامة', 60),
    phoneNumber: clampStr(merchant.phoneNumber, 30),
    deviceId: merchant.deviceId ? clampStr(merchant.deviceId, 128) : null,
    deviceFingerprint: merchant.deviceFingerprint
      ? clampStr(merchant.deviceFingerprint, 128)
      : null,
    subscriptionStatus: merchant.status,
    planDays: [15, 30, 90, 180].includes(merchant.planDays) ? merchant.planDays : TRIAL_DAYS,
    registeredAt: lockedRegisteredAt,
    expiresAt: clampStr(merchant.expiresAt || nowIso, 40),
    pendingPlan:
      merchant.pendingPlan === 90 || merchant.pendingPlan === 180 ? merchant.pendingPlan : null,
    pendingAmount:
      typeof merchant.pendingAmount === 'number' && merchant.pendingAmount >= 0
        ? merchant.pendingAmount
        : null,
    paymentReportedAt: merchant.paymentReportedAt
      ? clampStr(merchant.paymentReportedAt, 40)
      : null,
    activatedAt: merchant.activatedAt ? clampStr(merchant.activatedAt, 40) : null,
    clientUpdatedAt: nowIso,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(profileRef, profileDoc, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  return {
    ...merchant,
    registeredAt: lockedRegisteredAt,
  };
}

export async function adminListFirestoreWorkshops(
  maxCount = 200
): Promise<MerchantSession[]> {
  try {
    const q = query(collection(db, 'workshops'), limit(maxCount));
    const snap = await getDocs(q);
    const items: MerchantSession[] = [];
    const nowIso = new Date().toISOString();

    for (const docSnap of snap.docs) {
      const d = docSnap.data() as Record<string, unknown>;
      const parsed = parseMerchantDocToSession(
        docSnap.id,
        d,
        typeof d.phoneNumber === 'string' ? d.phoneNumber : '',
        undefined,
        null
      );

      if (parsed) {
        items.push({
          ...parsed,
          remainingDays: getRemainingDays(parsed.expiresAt),
        });
        continue;
      }

      if (typeof d.merchantName === 'string' || typeof d.phoneNumber === 'string') {
        const regIso =
          typeof d.registeredAt === 'string' && d.registeredAt
            ? d.registeredAt
            : typeof d.clientUpdatedAt === 'string' && d.clientUpdatedAt
              ? d.clientUpdatedAt
              : nowIso;
        const expIso =
          typeof d.expiresAt === 'string' && d.expiresAt
            ? d.expiresAt
            : new Date(Date.parse(regIso) + TRIAL_DURATION_MS).toISOString();
        const fallbackParsed = parseMerchantDocToSession(
          docSnap.id,
          {
            ...d,
            registeredAt: regIso,
            expiresAt: expIso,
          },
          typeof d.phoneNumber === 'string' ? d.phoneNumber : '',
          undefined,
          null
        );
        if (fallbackParsed) {
          items.push({
            ...fallbackParsed,
            remainingDays: getRemainingDays(fallbackParsed.expiresAt),
          });
        }
      }
    }

    const rank: Record<MerchantSubscriptionStatus, number> = {
      pending_payment: 0,
      trial: 1,
      active: 2,
      suspended: 3,
    };

    items.sort((a, b) => {
      const rDiff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (rDiff !== 0) return rDiff;
      if (a.status === 'pending_payment' && b.status === 'pending_payment') {
        const aPay = Date.parse(a.paymentReportedAt || '') || 0;
        const bPay = Date.parse(b.paymentReportedAt || '') || 0;
        if (aPay !== bPay) return bPay - aPay;
      }
      const aReg = Date.parse(a.registeredAt) || 0;
      const bReg = Date.parse(b.registeredAt) || 0;
      return bReg - aReg;
    });

    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'workshops');
  }
}

const SECURITY_DOC_PREFIX = 'ws_cfg_';
const OWNER_PIN_DOC_ID = 'ws_cfg_owner_pin';
const ACCOUNTANT_CFG_DOC_ID = 'ws_cfg_accountant';

function encodeSecurityNote(cfg: StoredPinConfig): string {
  const boundId = clampStr(cfg.boundDeviceId, 64);
  const boundFp = clampStr(cfg.boundDeviceFingerprint, 64);
  const compact: Record<string, unknown> = {
    e: cfg.enabled ? 1 : 0,
    s: clampStr(cfg.salt, 40),
    h: clampStr(cfg.hash, 80),
  };
  if (cfg.linkedPhone) compact.p = clampStr(normalizePhoneNumber(cfg.linkedPhone), 20);
  if (boundId) compact.d = boundId;
  if (boundFp && boundFp !== boundId) compact.f = boundFp;
  return JSON.stringify(compact).slice(0, 300);
}

function decodeSecurityNote(noteRaw: unknown, updatedAt?: string): StoredPinConfig | null {
  if (typeof noteRaw !== 'string' || !noteRaw.trim()) return null;
  try {
    const parsed = JSON.parse(noteRaw) as {
      e?: number;
      s?: string;
      h?: string;
      p?: string;
      d?: string;
      f?: string;
    };
    const enabled = parsed.e === 1 && typeof parsed.s === 'string' && typeof parsed.h === 'string';
    return {
      enabled,
      salt: enabled ? String(parsed.s) : '',
      hash: enabled ? String(parsed.h) : '',
      dismissedAdvice: true,
      linkedPhone: typeof parsed.p === 'string' ? normalizePhoneNumber(parsed.p) : '',
      boundDeviceId: typeof parsed.d === 'string' && parsed.d ? parsed.d : null,
      boundDeviceFingerprint: typeof parsed.f === 'string' && parsed.f ? parsed.f : null,
      updatedAt: updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function syncSecurityConfigToFirestore(
  merchantId: string,
  type: 'owner_pin' | 'accountant_cfg',
  cfg: StoredPinConfig
): Promise<void> {
  if (!merchantId || typeof navigator === 'undefined' || !navigator.onLine) return;
  const docId = type === 'owner_pin' ? OWNER_PIN_DOC_ID : ACCOUNTANT_CFG_DOC_ID;
  const nowIso = cfg.updatedAt || new Date().toISOString();
  try {
    const ref = doc(db, 'workshops', merchantId, 'spare_parts', docId);
    await setDoc(
      ref,
      {
        merchantId,
        name: docId,
        unit: 'cfg',
        note: encodeSecurityNote(cfg),
        costPrice: null,
        sellingPrice: null,
        profit: null,
        stock: null,
        inventoryCategory: 'spare_part',
        isCustom: false,
        clientUpdatedAt: clampStr(nowIso, 40),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch {
    // Silent background sync
  }
}

export async function fetchSecurityConfigsFromFirestore(merchantId: string): Promise<{
  ownerPin: StoredPinConfig | null;
  accountantCfg: StoredPinConfig | null;
}> {
  if (!merchantId || !/^[a-zA-Z0-9_-]{32,128}$/.test(merchantId)) {
    return { ownerPin: null, accountantCfg: null };
  }
  const readOne = async (docId: string): Promise<StoredPinConfig | null> => {
    try {
      const ref = doc(db, 'workshops', merchantId, 'spare_parts', docId);
      let snap;
      try {
        snap = await getDocFromServer(ref);
      } catch {
        snap = await getDoc(ref);
      }
      if (!snap.exists()) return null;
      const d = snap.data() as Record<string, unknown>;
      return decodeSecurityNote(d.note, resolveRemoteUpdatedAt(d));
    } catch {
      return null;
    }
  };
  const [ownerPin, accountantCfg] = await Promise.all([
    readOne(OWNER_PIN_DOC_ID),
    readOne(ACCOUNTANT_CFG_DOC_ID),
  ]);
  return { ownerPin, accountantCfg };
}

export function subscribeShopData(
  merchantId: string,
  callbacks: {
    onProducts: (items: Product[]) => void;
    onCustomers: (items: Customer[]) => void;
    onSales: (items: Sale[]) => void;
    onDebts: (items: Payment[]) => void;
    onPurchases: (items: Purchase[]) => void;
    onRepairCategories: (items: RepairDeviceCategory[]) => void;
    onRepairs: (items: RepairOrder[]) => void;
    onReceiptVouchers: (items: ReceiptVoucher[]) => void;
    onClosedDays: (items: ClosedDayRecord[]) => void;
    onProfile: (profile: Partial<ShopProfile>) => void;
    onOwnerPinConfig?: (cfg: StoredPinConfig) => void;
    onAccountantConfig?: (cfg: StoredPinConfig) => void;
  }
): () => void {
  const unsubProfile = onSnapshot(
    doc(db, 'workshops', merchantId),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onProfile({
          merchantName: typeof d.merchantName === 'string' ? d.merchantName : 'ورشة الإصلاح',
          ownerName: typeof d.ownerName === 'string' ? d.ownerName : undefined,
          shopName: typeof d.shopName === 'string' ? d.shopName : undefined,
          businessType: typeof d.businessType === 'string' ? d.businessType : undefined,
          city: typeof d.city === 'string' ? d.city : 'صنعاء',
          onboardingDone: true,
        });
      }
    },
    () => {
      // Silent offline/background listener handling
    }
  );

  const unsubProducts = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'spare_parts'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: Product[] = [];
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Record<string, unknown>;
        if (docSnap.id === OWNER_PIN_DOC_ID) {
          const parsed = decodeSecurityNote(d.note, resolveRemoteUpdatedAt(d));
          if (parsed) callbacks.onOwnerPinConfig?.(parsed);
          continue;
        }
        if (docSnap.id === ACCOUNTANT_CFG_DOC_ID) {
          const parsed = decodeSecurityNote(d.note, resolveRemoteUpdatedAt(d));
          if (parsed) callbacks.onAccountantConfig?.(parsed);
          continue;
        }
        if (docSnap.id.startsWith(SECURITY_DOC_PREFIX)) {
          continue;
        }
        items.push({
          id: docSnap.id,
          name: String(d.name ?? ''),
          unit: String(d.unit ?? 'قطعة'),
          note: String(d.note ?? ''),
          costPrice: typeof d.costPrice === 'number' ? d.costPrice : null,
          sellingPrice: typeof d.sellingPrice === 'number' ? d.sellingPrice : null,
          stock: typeof d.stock === 'number' ? d.stock : null,
          inventoryCategory: 'spare_part',
          isCustom: Boolean(d.isCustom),
          updatedAt: resolveRemoteUpdatedAt(d),
        });
      }
      if (items.length > 0) {
        callbacks.onProducts(items);
      }
    },
    () => {}
  );

  const unsubCustomers = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'customers'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: Customer[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          name: String(d.name ?? ''),
          phone: String(d.phone ?? ''),
          totalDebt: Number(d.totalDebt ?? 0),
          lastPaymentDate: typeof d.lastPaymentDate === 'string' ? d.lastPaymentDate : null,
          isBlocked: Boolean(d.isBlocked),
          isArchived: Boolean(d.isArchived),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onCustomers(items);
    },
    () => {}
  );

  const unsubSales = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'sales'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: Sale[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          customerId: typeof d.customerId === 'string' ? d.customerId : null,
          customerName: String(d.customerName ?? 'زبون نقدي'),
          totalSelling: Number(d.totalSelling ?? 0),
          totalCost: Number(d.totalCost ?? 0),
          totalProfit: Number(d.totalProfit ?? 0),
          paid: Number(d.paid ?? 0),
          remaining: Number(d.remaining ?? 0),
          paymentMethod: (d.paymentMethod as PaymentMethod) ?? 'cash',
          transferNote: String(d.transferNote ?? ''),
          manualNote: String(d.manualNote ?? ''),
          itemsSummary: String(d.itemsSummary ?? ''),
          itemsList: [],
          department: d.department === 'repair' ? 'repair' : 'direct_parts',
          date: String(d.date ?? new Date().toISOString()),
          isDebt: Boolean(d.isDebt),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onSales(items);
    },
    () => {}
  );

  const unsubDebts = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'debts'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: Payment[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          customerId: String(d.customerId ?? ''),
          amount: Number(d.amount ?? 0),
          paymentMethod: (d.paymentMethod as PaymentMethod) ?? 'cash',
          date: String(d.date ?? new Date().toISOString()),
          note: String(d.note ?? ''),
          isForgiven: Boolean(d.isForgiven),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onDebts(items);
    },
    () => {}
  );

  const unsubPurchases = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'purchases'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: Purchase[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          amount: Number(d.amount ?? 0),
          note: String(d.note ?? ''),
          department: d.department === 'repair' ? 'repair' : 'direct_parts',
          date: String(d.date ?? new Date().toISOString()),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onPurchases(items);
    },
    () => {}
  );

  const unsubRepairCategories = onSnapshot(
    query(
      collection(db, 'workshops', merchantId, 'repair_categories'),
      where('merchantId', '==', merchantId)
    ),
    (snap) => {
      if (snap.empty) return;
      const items: RepairDeviceCategory[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          name: String(d.name ?? ''),
          isDefault: Boolean(d.isDefault),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onRepairCategories(items);
    },
    () => {}
  );

  const unsubRepairs = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'repairs'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: RepairOrder[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        let partsUsed: RepairPartUsage[] = [];
        if (typeof d.partsUsedJson === 'string' && d.partsUsedJson.trim()) {
          try {
            const parsed = JSON.parse(d.partsUsedJson);
            if (Array.isArray(parsed)) partsUsed = parsed;
          } catch {
            partsUsed = [];
          }
        }
        return {
          id: docSnap.id,
          trackingNumber: Number(d.trackingNumber ?? 1001),
          customerId: String(d.customerId ?? ''),
          customerName: String(d.customerName ?? ''),
          customerPhone: String(d.customerPhone ?? ''),
          deviceCategory: String(d.deviceCategory ?? ''),
          model: String(d.model ?? ''),
          power: String(d.power ?? ''),
          faultDescription: String(d.faultDescription ?? ''),
          receivedAt: String(d.receivedAt ?? new Date().toISOString()),
          hasWarranty: Boolean(d.hasWarranty),
          warrantyDuration: String(d.warrantyDuration ?? ''),
          partsUsed,
          partsTotal: Number(d.partsTotal ?? 0),
          repairFee: Number(d.repairFee ?? 0),
          totalCost: Number(d.totalCost ?? 0),
          status: (d.status as RepairStatus) ?? 'under_repair',
          repairedAt: typeof d.repairedAt === 'string' ? d.repairedAt : null,
          deliveredAt: typeof d.deliveredAt === 'string' ? d.deliveredAt : null,
          notes: String(d.notes ?? ''),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onRepairs(items);
    },
    () => {}
  );

  const unsubReceiptVouchers = onSnapshot(
    query(
      collection(db, 'workshops', merchantId, 'receipt_vouchers'),
      where('merchantId', '==', merchantId)
    ),
    (snap) => {
      if (snap.empty) return;
      const items: ReceiptVoucher[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          voucherNumber: Number(d.voucherNumber ?? 101),
          customerId: String(d.customerId ?? ''),
          customerName: String(d.customerName ?? ''),
          customerPhone: String(d.customerPhone ?? ''),
          repairId: typeof d.repairId === 'string' ? d.repairId : null,
          amount: Number(d.amount ?? 0),
          paymentMethod: (d.paymentMethod as PaymentMethod) ?? 'cash',
          paymentDate: String(d.paymentDate ?? new Date().toISOString()),
          reasonLabel: String(d.reasonLabel ?? ''),
          note: String(d.note ?? ''),
          isReversal: Boolean(d.isReversal),
          reversesVoucherId: typeof d.reversesVoucherId === 'string' ? d.reversesVoucherId : null,
          reversesVoucherNumber:
            typeof d.reversesVoucherNumber === 'number' ? d.reversesVoucherNumber : null,
          reversedByVoucherId:
            typeof d.reversedByVoucherId === 'string' ? d.reversedByVoucherId : null,
          reversedByVoucherNumber:
            typeof d.reversedByVoucherNumber === 'number' ? d.reversedByVoucherNumber : null,
          createdAt: String(d.createdAt ?? d.paymentDate ?? new Date().toISOString()),
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onReceiptVouchers(items);
    },
    () => {}
  );

  const unsubClosedDays = onSnapshot(
    query(collection(db, 'workshops', merchantId, 'closed_days'), where('merchantId', '==', merchantId)),
    (snap) => {
      if (snap.empty) return;
      const items: ClosedDayRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        let parsedDetails: {
          totalDebtCollected?: number;
          openingCashBalance?: number;
          cashInToday?: number;
          cashOutToday?: number;
          closingCashBalance?: number;
          paymentsCount?: number;
          vouchersCount?: number;
          saleIds?: string[];
          purchaseIds?: string[];
          paymentIds?: string[];
          voucherIds?: string[];
          salesSnapshot?: ClosedDaySaleSnapshot[];
          purchasesSnapshot?: ClosedDayPurchaseSnapshot[];
          paymentsSnapshot?: ClosedDayPaymentSnapshot[];
          vouchersSnapshot?: ClosedDayVoucherSnapshot[];
        } = {};
        if (typeof d.detailsJson === 'string' && d.detailsJson.trim()) {
          try {
            parsedDetails = JSON.parse(d.detailsJson);
          } catch {
            parsedDetails = {};
          }
        }
        const paymentsSnapshot = Array.isArray(parsedDetails.paymentsSnapshot)
          ? parsedDetails.paymentsSnapshot
          : [];
        const vouchersSnapshot = Array.isArray(parsedDetails.vouchersSnapshot)
          ? parsedDetails.vouchersSnapshot
          : [];
        const totalDebtCollected =
          typeof parsedDetails.totalDebtCollected === 'number'
            ? parsedDetails.totalDebtCollected
            : paymentsSnapshot.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) +
              vouchersSnapshot.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
        const paymentsCount =
          typeof parsedDetails.paymentsCount === 'number'
            ? parsedDetails.paymentsCount
            : paymentsSnapshot.length + vouchersSnapshot.length;
        return {
          id: docSnap.id,
          dayDate: String(d.dayDate ?? new Date().toISOString()),
          openedAt: String(d.openedAt ?? d.dayDate ?? new Date().toISOString()),
          closedAt: String(d.closedAt ?? new Date().toISOString()),
          totalSales: Number(d.totalSales ?? 0),
          totalProfit: Number(d.totalProfit ?? 0),
          totalPurchases: Number(d.totalPurchases ?? 0),
          totalDebtCollected,
          openingCashBalance: Number(parsedDetails.openingCashBalance ?? 0),
          cashInToday: Number(parsedDetails.cashInToday ?? 0),
          cashOutToday: Number(parsedDetails.cashOutToday ?? 0),
          closingCashBalance: Number(parsedDetails.closingCashBalance ?? 0),
          salesCount: Number(d.salesCount ?? 0),
          purchasesCount: Number(d.purchasesCount ?? 0),
          paymentsCount,
          vouchersCount:
            typeof parsedDetails.vouchersCount === 'number'
              ? parsedDetails.vouchersCount
              : vouchersSnapshot.length,
          saleIds: Array.isArray(parsedDetails.saleIds) ? parsedDetails.saleIds : [],
          purchaseIds: Array.isArray(parsedDetails.purchaseIds) ? parsedDetails.purchaseIds : [],
          paymentIds: Array.isArray(parsedDetails.paymentIds) ? parsedDetails.paymentIds : [],
          voucherIds: Array.isArray(parsedDetails.voucherIds) ? parsedDetails.voucherIds : [],
          salesSnapshot: Array.isArray(parsedDetails.salesSnapshot)
            ? parsedDetails.salesSnapshot
            : [],
          purchasesSnapshot: Array.isArray(parsedDetails.purchasesSnapshot)
            ? parsedDetails.purchasesSnapshot
            : [],
          paymentsSnapshot,
          vouchersSnapshot,
          isLocked: true,
          updatedAt: resolveRemoteUpdatedAt(d),
        };
      });
      callbacks.onClosedDays(items);
    },
    () => {}
  );

  return () => {
    unsubProfile();
    unsubProducts();
    unsubCustomers();
    unsubSales();
    unsubDebts();
    unsubPurchases();
    unsubRepairCategories();
    unsubRepairs();
    unsubReceiptVouchers();
    unsubClosedDays();
  };
}
