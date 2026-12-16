import {
  ClosedDayPaymentSnapshot,
  ClosedDayPurchaseSnapshot,
  ClosedDayRecord,
  ClosedDaySaleSnapshot,
  ClosedDayVoucherSnapshot,
  Customer,
  Payment,
  Purchase,
  ReceiptVoucher,
  Sale,
} from '../types';

export interface OpenDayContext {
  openSales: Sale[];
  openPurchases: Purchase[];
  openPayments: Payment[];
  openVouchers: ReceiptVoucher[];
  openDayDate: string;
  hasOpenOperations: boolean;
  isPreviousDayUnclosed: boolean;
  totalSales: number;
  totalProfit: number;
  totalPurchases: number;
  totalDebtCollected: number;
  openingCashBalance: number;
  cashInToday: number;
  cashOutToday: number;
  closingCashBalance: number;
  salesCount: number;
  purchasesCount: number;
  paymentsCount: number;
  vouchersCount: number;
}

export function isCalendarDayBeforeToday(isoDate: string, now: Date = new Date()): boolean {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return startOfTarget < startOfToday;
}

export function getLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOpenDayContext(
  sales: Sale[],
  purchases: Purchase[],
  payments: Payment[],
  closedDays: ClosedDayRecord[],
  receiptVouchers: ReceiptVoucher[] = [],
  now: Date = new Date()
): OpenDayContext {
  const closedSaleIds = new Set<string>();
  const closedPurchaseIds = new Set<string>();
  const closedPaymentIds = new Set<string>();
  const closedVoucherIds = new Set<string>();
  let latestClosedMs = 0;
  let latestClosedDay: ClosedDayRecord | null = null;

  for (const day of closedDays) {
    const closedMs = Date.parse(day.closedAt);
    if (!Number.isNaN(closedMs) && closedMs > latestClosedMs) {
      latestClosedMs = closedMs;
      latestClosedDay = day;
    }
    for (const id of day.saleIds ?? []) closedSaleIds.add(id);
    for (const id of day.purchaseIds ?? []) closedPurchaseIds.add(id);
    for (const id of day.paymentIds ?? []) closedPaymentIds.add(id);
    for (const id of day.voucherIds ?? []) closedVoucherIds.add(id);
    for (const s of day.salesSnapshot ?? []) closedSaleIds.add(s.id);
    for (const p of day.purchasesSnapshot ?? []) closedPurchaseIds.add(p.id);
    for (const pay of day.paymentsSnapshot ?? []) closedPaymentIds.add(pay.id);
    for (const v of day.vouchersSnapshot ?? []) closedVoucherIds.add(v.id);
  }

  const isAfterCutoff = (iso: string): boolean => {
    if (latestClosedMs === 0) return true;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? false : ms > latestClosedMs;
  };

  const openSales = sales.filter(
    (s) => !closedSaleIds.has(s.id) && isAfterCutoff(s.date)
  );
  const openPurchases = purchases.filter(
    (p) => !closedPurchaseIds.has(p.id) && isAfterCutoff(p.date)
  );
  const openPayments = payments.filter(
    (pay) => !pay.isForgiven && !closedPaymentIds.has(pay.id) && isAfterCutoff(pay.date)
  );
  const openVouchers = receiptVouchers.filter(
    (v) =>
      !closedVoucherIds.has(v.id) && isAfterCutoff(v.createdAt || v.paymentDate)
  );

  const allOpenDates = [
    ...openSales.map((s) => s.date),
    ...openPurchases.map((p) => p.date),
    ...openPayments.map((pay) => pay.date),
    ...openVouchers.map((v) => v.createdAt || v.paymentDate),
  ]
    .map((iso) => ({ iso, ms: Date.parse(iso) }))
    .filter((entry) => !Number.isNaN(entry.ms))
    .sort((a, b) => a.ms - b.ms);

  const openDayDate = allOpenDates[0]?.iso ?? now.toISOString();
  const hasOpenOperations =
    openSales.length > 0 ||
    openPurchases.length > 0 ||
    openPayments.length > 0 ||
    openVouchers.length > 0;
  const isPreviousDayUnclosed =
    hasOpenOperations && isCalendarDayBeforeToday(openDayDate, now);

  const totalSales = openSales.reduce((sum, s) => sum + s.totalSelling, 0);
  const totalProfit = openSales.reduce((sum, s) => sum + s.totalProfit, 0);
  const totalPurchases = openPurchases.reduce((sum, p) => sum + p.amount, 0);

  const legacyCollected = openPayments.reduce(
    (sum, pay) => sum + Math.max(0, Number(pay.amount) || 0),
    0
  );
  const vouchersCollected = openVouchers.reduce(
    (sum, v) => sum + (Number(v.amount) || 0),
    0
  );
  const totalDebtCollected = legacyCollected + vouchersCollected;

  // Cashbox carry-forward calculation: openingCashBalance comes from previous closed day
  const openingCashBalance =
    typeof latestClosedDay?.closingCashBalance === 'number' &&
    Number.isFinite(latestClosedDay.closingCashBalance)
      ? latestClosedDay.closingCashBalance
      : 0;

  const cashSalesIn = openSales
    .filter((s) => s.paymentMethod === 'cash')
    .reduce((sum, s) => sum + Math.max(0, Number(s.paid) || 0), 0);
  const cashPaymentsIn = openPayments
    .filter((p) => p.paymentMethod === 'cash')
    .reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0);
  const cashVouchersIn = openVouchers
    .filter((v) => v.paymentMethod === 'cash')
    .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

  const cashInToday = cashSalesIn + cashPaymentsIn + cashVouchersIn;
  const cashOutToday = totalPurchases;
  const closingCashBalance = openingCashBalance + cashInToday - cashOutToday;

  return {
    openSales,
    openPurchases,
    openPayments,
    openVouchers,
    openDayDate,
    hasOpenOperations,
    isPreviousDayUnclosed,
    totalSales,
    totalProfit,
    totalPurchases,
    totalDebtCollected,
    openingCashBalance,
    cashInToday,
    cashOutToday,
    closingCashBalance,
    salesCount: openSales.length,
    purchasesCount: openPurchases.length,
    paymentsCount: openPayments.length + openVouchers.length,
    vouchersCount: openVouchers.length,
  };
}

export function buildClosedDayRecord(
  id: string,
  context: OpenDayContext,
  nowIso: string = new Date().toISOString(),
  customers: Customer[] = []
): ClosedDayRecord {
  const sortedSales = [...context.openSales].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  const sortedPurchases = [...context.openPurchases].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  const sortedPayments = [...context.openPayments].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  const sortedVouchers = [...context.openVouchers].sort(
    (a, b) =>
      new Date(a.createdAt || a.paymentDate).getTime() -
      new Date(b.createdAt || b.paymentDate).getTime()
  );
  const customerNameById = new Map(customers.map((c) => [c.id, c.name]));

  const salesSnapshot: ClosedDaySaleSnapshot[] = sortedSales.map((s) => ({
    id: s.id,
    customerName: s.customerName,
    totalSelling: s.totalSelling,
    totalProfit: s.totalProfit,
    paid: s.paid,
    remaining: s.remaining,
    paymentMethod: s.paymentMethod,
    itemsSummary: s.itemsSummary,
    manualNote: s.manualNote,
    department: s.department,
    date: s.date,
  }));

  const purchasesSnapshot: ClosedDayPurchaseSnapshot[] = sortedPurchases.map((p) => ({
    id: p.id,
    amount: p.amount,
    note: p.note,
    adjustedItems: p.adjustedItems,
    ignoredItems: p.ignoredItems,
    department: p.department,
    date: p.date,
  }));

  const paymentsSnapshot: ClosedDayPaymentSnapshot[] = sortedPayments.map((pay) => ({
    id: pay.id,
    customerId: pay.customerId,
    customerName: customerNameById.get(pay.customerId) ?? 'زبون',
    amount: pay.amount,
    paymentMethod: pay.paymentMethod,
    note: pay.note,
    date: pay.date,
  }));

  const vouchersSnapshot: ClosedDayVoucherSnapshot[] = sortedVouchers.map((v) => ({
    id: v.id,
    voucherNumber: v.voucherNumber,
    customerId: v.customerId,
    customerName: v.customerName || customerNameById.get(v.customerId) || 'زبون',
    repairId: v.repairId,
    amount: v.amount,
    paymentMethod: v.paymentMethod,
    reasonLabel: v.reasonLabel,
    note: v.note,
    isReversal: v.isReversal,
    reversesVoucherNumber: v.reversesVoucherNumber,
    reversedByVoucherNumber: v.reversedByVoucherNumber,
    paymentDate: v.paymentDate,
  }));

  return {
    id,
    dayDate: context.openDayDate,
    openedAt: context.openDayDate,
    closedAt: nowIso,
    totalSales: context.totalSales,
    totalProfit: context.totalProfit,
    totalPurchases: context.totalPurchases,
    totalDebtCollected: context.totalDebtCollected,
    openingCashBalance: context.openingCashBalance,
    cashInToday: context.cashInToday,
    cashOutToday: context.cashOutToday,
    closingCashBalance: context.closingCashBalance,
    salesCount: context.salesCount,
    purchasesCount: context.purchasesCount,
    paymentsCount: context.paymentsCount,
    vouchersCount: context.vouchersCount,
    saleIds: sortedSales.map((s) => s.id),
    purchaseIds: sortedPurchases.map((p) => p.id),
    paymentIds: sortedPayments.map((pay) => pay.id),
    voucherIds: sortedVouchers.map((v) => v.id),
    salesSnapshot,
    purchasesSnapshot,
    paymentsSnapshot,
    vouchersSnapshot,
    isLocked: true,
    updatedAt: nowIso,
  };
}
