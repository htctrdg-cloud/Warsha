import {
  Customer,
  Payment,
  ReceiptVoucher,
  RepairOrder,
  Sale,
  formatRiyal,
  getPaymentMethodShort,
} from '../types';

export interface CustomerDebtSummary {
  customerId: string;
  /** مجموع كل عمليات الآجل + أوامر التصليح المسجلة على الزبون */
  totalDebt: number;
  /** صافي المدفوع (دفعات + سندات قبض مطروحاً منها القيود العكسية + المسامحة) */
  totalPaid: number;
  /** مجموع السداد الفعلي (بدون المسامحة) */
  totalCashPaid: number;
  /** مجموع المبالغ المسامح بها */
  totalForgiven: number;
  /** الرصيد المتبقي على الزبون = max(0, totalDebt - totalPaid) */
  remainingDebt: number;
  /** حالة السداد: true فقط إذا كان باقي عليه === 0 تماماً */
  isSettled: boolean;
  /** هل لدى الزبون سجل ديون أو تصليح أو دفعات أو سندات سابقة */
  hasDebtHistory: boolean;
  /** آخر تاريخ حركة */
  lastActivityDate: string | null;
}

export interface BankStatementRow {
  id: string;
  date: string;
  type: 'sale' | 'repair' | 'payment' | 'voucher' | 'reversal';
  referenceNumber: string | null;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  sourceId: string;
  isReversedOriginal?: boolean;
  reversedByVoucherNumber?: number | null;
  reversesVoucherNumber?: number | null;
}

export interface CustomerBankStatement {
  rows: BankStatementRow[];
  totalDebit: number;
  totalCredit: number;
  finalBalance: number;
}

export function computeCustomerDebtSummary(
  customerId: string,
  sales: Sale[],
  payments: Payment[],
  repairs: RepairOrder[] = [],
  receiptVouchers: ReceiptVoucher[] = [],
  fallbackLastPaymentDate: string | null = null
): CustomerDebtSummary {
  let totalDebt = 0;
  let totalCashPaidRaw = 0;
  let totalForgiven = 0;
  let hasAnyVoucher = false;
  let latestMs = fallbackLastPaymentDate ? Date.parse(fallbackLastPaymentDate) : 0;
  if (Number.isNaN(latestMs)) latestMs = 0;
  let latestIso = latestMs > 0 ? fallbackLastPaymentDate : null;

  const trackDate = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = iso;
    }
  };

  for (const s of sales) {
    if (s.customerId !== customerId) continue;
    const credit = Math.max(0, Number(s.remaining) || 0);
    if (credit > 0) {
      totalDebt += credit;
      trackDate(s.date);
    }
  }

  for (const r of repairs) {
    if (r.customerId !== customerId) continue;
    if (r.status === 'cancelled') continue;
    const cost = Math.max(0, Number(r.totalCost) || 0);
    if (cost > 0) {
      totalDebt += cost;
      trackDate(r.receivedAt);
    }
  }

  for (const p of payments) {
    if (p.customerId !== customerId) continue;
    const amt = Math.max(0, Number(p.amount) || 0);
    if (amt <= 0) continue;
    if (p.isForgiven) {
      totalForgiven += amt;
    } else {
      totalCashPaidRaw += amt;
    }
    trackDate(p.date);
  }

  for (const v of receiptVouchers) {
    if (v.customerId !== customerId) continue;
    hasAnyVoucher = true;
    const amt = Number(v.amount) || 0;
    if (amt !== 0) {
      totalCashPaidRaw += amt;
      trackDate(v.paymentDate || v.createdAt);
    }
  }

  const totalCashPaid = Math.max(0, totalCashPaidRaw);
  const totalPaid = Math.max(0, totalCashPaid + totalForgiven);
  const remainingDebt = Math.max(0, totalDebt - totalPaid);
  const hasDebtHistory = totalDebt > 0 || totalPaid > 0 || hasAnyVoucher;

  return {
    customerId,
    totalDebt,
    totalPaid,
    totalCashPaid,
    totalForgiven,
    remainingDebt,
    isSettled: remainingDebt === 0,
    hasDebtHistory,
    lastActivityDate: latestIso,
  };
}

export function computeCustomerDebtMap(
  customers: Customer[],
  sales: Sale[],
  payments: Payment[],
  repairs: RepairOrder[] = [],
  receiptVouchers: ReceiptVoucher[] = []
): Map<string, CustomerDebtSummary> {
  const map = new Map<string, CustomerDebtSummary>();
  for (const c of customers) {
    map.set(
      c.id,
      computeCustomerDebtSummary(
        c.id,
        sales,
        payments,
        repairs,
        receiptVouchers,
        c.lastPaymentDate
      )
    );
  }
  return map;
}

export function buildCustomerBankStatement(
  customerId: string,
  sales: Sale[],
  payments: Payment[],
  repairs: RepairOrder[],
  receiptVouchers: ReceiptVoucher[]
): CustomerBankStatement {
  interface RawEntry {
    id: string;
    date: string;
    sortMs: number;
    type: BankStatementRow['type'];
    referenceNumber: string | null;
    description: string;
    debit: number;
    credit: number;
    sourceId: string;
    isReversedOriginal?: boolean;
    reversedByVoucherNumber?: number | null;
    reversesVoucherNumber?: number | null;
  }

  const entries: RawEntry[] = [];

  for (const s of sales) {
    if (s.customerId !== customerId) continue;
    const debtAmt = Math.max(0, Number(s.remaining) || 0);
    if (debtAmt <= 0) continue;
    const summary = s.itemsSummary || s.manualNote || 'مبيعات آجل';
    const paidPart = s.paid > 0 ? ` (دفع ${formatRiyal(s.paid)} عند الشراء)` : '';
    entries.push({
      id: `stmt_sale_${s.id}`,
      date: s.date,
      sortMs: Date.parse(s.date) || 0,
      type: 'sale',
      referenceNumber: null,
      description: `بضاعة آجل: ${summary}${paidPart}`,
      debit: debtAmt,
      credit: 0,
      sourceId: s.id,
    });
  }

  for (const r of repairs) {
    if (r.customerId !== customerId) continue;
    if (r.status === 'cancelled') continue;
    const cost = Math.max(0, Number(r.totalCost) || 0);
    if (cost <= 0) continue;
    const deviceLabel = [r.deviceCategory, r.model, r.power].filter(Boolean).join(' ');
    entries.push({
      id: `stmt_repair_${r.id}`,
      date: r.receivedAt,
      sortMs: Date.parse(r.receivedAt) || 0,
      type: 'repair',
      referenceNumber: `#${r.trackingNumber}`,
      description: `تصليح #${r.trackingNumber}: ${deviceLabel} (قطع ${formatRiyal(r.partsTotal)} + أجرة الإصلاح ${formatRiyal(r.repairFee)})`,
      debit: cost,
      credit: 0,
      sourceId: r.id,
    });
  }

  for (const p of payments) {
    if (p.customerId !== customerId) continue;
    const amt = Math.max(0, Number(p.amount) || 0);
    if (amt <= 0) continue;
    entries.push({
      id: `stmt_pay_${p.id}`,
      date: p.date,
      sortMs: Date.parse(p.date) || 0,
      type: 'payment',
      referenceNumber: null,
      description: p.isForgiven
        ? 'سامحته لوجه الله'
        : `سداد (${getPaymentMethodShort(p.paymentMethod)})${p.note ? ` · ${p.note}` : ''}`,
      debit: 0,
      credit: amt,
      sourceId: p.id,
    });
  }

  for (const v of receiptVouchers) {
    if (v.customerId !== customerId) continue;
    const dateIso = v.paymentDate || v.createdAt;
    const methodLabel = getPaymentMethodShort(v.paymentMethod);
    if (v.isReversal) {
      entries.push({
        id: `stmt_voucher_${v.id}`,
        date: v.createdAt || dateIso,
        sortMs: Date.parse(v.createdAt || dateIso) || 0,
        type: 'reversal',
        referenceNumber: `سند #${v.voucherNumber}`,
        description: `قيد عكسي #${v.voucherNumber} لإلغاء سند #${v.reversesVoucherNumber ?? ''}`,
        debit: 0,
        credit: -Math.abs(Number(v.amount) || 0),
        sourceId: v.id,
        reversesVoucherNumber: v.reversesVoucherNumber,
      });
    } else {
      entries.push({
        id: `stmt_voucher_${v.id}`,
        date: v.createdAt || dateIso,
        sortMs: Date.parse(v.createdAt || dateIso) || 0,
        type: 'voucher',
        referenceNumber: `سند #${v.voucherNumber}`,
        description: `سند قبض #${v.voucherNumber} (${methodLabel}) — ${v.reasonLabel || 'سداد'}`,
        debit: 0,
        credit: Math.abs(Number(v.amount) || 0),
        sourceId: v.id,
        isReversedOriginal: Boolean(v.reversedByVoucherId),
        reversedByVoucherNumber: v.reversedByVoucherNumber,
      });
    }
  }

  // Chronological oldest -> newest
  entries.sort((a, b) => {
    if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs;
    return a.id.localeCompare(b.id);
  });

  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: BankStatementRow[] = entries.map((e) => {
    totalDebit += e.debit;
    totalCredit += e.credit;
    running = running + e.debit - e.credit;
    return {
      id: e.id,
      date: e.date,
      type: e.type,
      referenceNumber: e.referenceNumber,
      description: e.description,
      debit: e.debit,
      credit: e.credit,
      runningBalance: Math.max(0, running),
      sourceId: e.sourceId,
      isReversedOriginal: e.isReversedOriginal,
      reversedByVoucherNumber: e.reversedByVoucherNumber,
      reversesVoucherNumber: e.reversesVoucherNumber,
    };
  });

  return {
    rows,
    totalDebit,
    totalCredit: Math.max(0, totalCredit),
    finalBalance: Math.max(0, totalDebit - Math.max(0, totalCredit)),
  };
}
