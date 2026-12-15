import {
  CurrencyCode,
  CurrencyTotals,
  Customer,
  Payment,
  ReceiptVoucher,
  RepairOrder,
  Sale,
  convertToYer,
  emptyCurrencyTotals,
  formatCurrencyTotals,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodShort,
  getRepairCurrencyBreakdown,
  getRepairFeeCurrency,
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
  /** الرصيد المتبقي على الزبون للترتيب والحفظ */
  remainingDebt: number;
  /** الرصيد المتبقي مفصلاً حسب كل عملة (يمني / سعودي / دولار) */
  debtByCurrency: CurrencyTotals;
  paidByCurrency: CurrencyTotals;
  remainingByCurrency: CurrencyTotals;
  hasRemainingDebt: boolean;
  /** حالة السداد: true فقط إذا كان باقي عليه === 0 في كل العملات */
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
  currency: CurrencyCode;
  foreignDisplay?: string;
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
  remainingByCurrency: CurrencyTotals;
}

export function computeCustomerDebtSummary(
  customerId: string,
  sales: Sale[],
  payments: Payment[],
  repairs: RepairOrder[] = [],
  receiptVouchers: ReceiptVoucher[] = [],
  fallbackLastPaymentDate: string | null = null
): CustomerDebtSummary {
  const debtByCurrency = emptyCurrencyTotals();
  const cashPaidByCurrency = emptyCurrencyTotals();
  const forgivenByCurrency = emptyCurrencyTotals();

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
      const cur: CurrencyCode = s.currency ?? 'YER';
      debtByCurrency[cur] += credit;
      trackDate(s.date);
    }
  }

  for (const r of repairs) {
    if (r.customerId !== customerId) continue;
    if (r.status === 'cancelled') continue;
    const breakdown = getRepairCurrencyBreakdown(r);
    const hasPositive =
      breakdown.total.YER > 0 || breakdown.total.SAR > 0 || breakdown.total.USD > 0;
    if (hasPositive) {
      debtByCurrency.YER += breakdown.total.YER;
      debtByCurrency.SAR += breakdown.total.SAR;
      debtByCurrency.USD += breakdown.total.USD;
      trackDate(r.receivedAt);
    }
  }

  for (const p of payments) {
    if (p.customerId !== customerId) continue;
    const amt = Math.max(0, Number(p.amount) || 0);
    if (amt <= 0) continue;
    const cur: CurrencyCode = p.currency ?? 'YER';
    if (p.isForgiven) {
      forgivenByCurrency[cur] += amt;
    } else {
      cashPaidByCurrency[cur] += amt;
    }
    trackDate(p.date);
  }

  for (const v of receiptVouchers) {
    if (v.customerId !== customerId) continue;
    hasAnyVoucher = true;
    const settledForeignCur =
      v.invoiceCurrency && v.invoiceCurrency !== 'YER' ? v.invoiceCurrency : null;
    if (
      settledForeignCur &&
      typeof v.originalAmount === 'number' &&
      v.originalAmount !== 0
    ) {
      cashPaidByCurrency[settledForeignCur] += Number(v.originalAmount) || 0;
      trackDate(v.paymentDate || v.createdAt);
    } else {
      const amt = Number(v.amount) || 0;
      if (amt !== 0) {
        cashPaidByCurrency.YER += amt;
        trackDate(v.paymentDate || v.createdAt);
      }
    }
  }

  const paidByCurrency: CurrencyTotals = {
    YER: Math.max(0, cashPaidByCurrency.YER + forgivenByCurrency.YER),
    SAR: Math.max(0, cashPaidByCurrency.SAR + forgivenByCurrency.SAR),
    USD: Math.max(0, cashPaidByCurrency.USD + forgivenByCurrency.USD),
  };

  const round2 = (n: number) => Math.max(0, Math.round(n * 100) / 100);
  const remainingByCurrency: CurrencyTotals = {
    YER: round2(debtByCurrency.YER - paidByCurrency.YER),
    SAR: round2(debtByCurrency.SAR - paidByCurrency.SAR),
    USD: round2(debtByCurrency.USD - paidByCurrency.USD),
  };

  const hasRemainingDebt =
    remainingByCurrency.YER > 0 ||
    remainingByCurrency.SAR > 0 ||
    remainingByCurrency.USD > 0;

  const totalDebt = debtByCurrency.YER;
  const totalCashPaid = Math.max(0, cashPaidByCurrency.YER);
  const totalForgiven = Math.max(0, forgivenByCurrency.YER);
  const totalPaid = paidByCurrency.YER;
  const remainingDebt =
    remainingByCurrency.SAR === 0 && remainingByCurrency.USD === 0
      ? remainingByCurrency.YER
      : round2(
          remainingByCurrency.YER +
            (remainingByCurrency.SAR > 0
              ? convertToYer(remainingByCurrency.SAR, 'SAR')
              : 0) +
            (remainingByCurrency.USD > 0
              ? convertToYer(remainingByCurrency.USD, 'USD')
              : 0)
        );

  const hasDebtHistory =
    debtByCurrency.YER > 0 ||
    debtByCurrency.SAR > 0 ||
    debtByCurrency.USD > 0 ||
    paidByCurrency.YER > 0 ||
    paidByCurrency.SAR > 0 ||
    paidByCurrency.USD > 0 ||
    hasAnyVoucher;

  return {
    customerId,
    totalDebt,
    totalPaid,
    totalCashPaid,
    totalForgiven,
    remainingDebt,
    debtByCurrency,
    paidByCurrency,
    remainingByCurrency,
    hasRemainingDebt,
    isSettled: !hasRemainingDebt,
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
  const summary = computeCustomerDebtSummary(
    customerId,
    sales,
    payments,
    repairs,
    receiptVouchers
  );

  interface RawEntry {
    id: string;
    date: string;
    sortMs: number;
    type: BankStatementRow['type'];
    referenceNumber: string | null;
    description: string;
    debit: number;
    credit: number;
    currency: CurrencyCode;
    foreignDisplay?: string;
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
    const saleCur: CurrencyCode = s.currency ?? 'YER';
    const summaryLabel = s.itemsSummary || s.manualNote || 'مبيعات آجل';
    const paidPart =
      s.paid > 0
        ? ` (دفع ${formatRiyal(s.paid, saleCur)} ${getCurrencyUnit(saleCur)} عند الشراء)`
        : '';
    entries.push({
      id: `stmt_sale_${s.id}`,
      date: s.date,
      sortMs: Date.parse(s.date) || 0,
      type: 'sale',
      referenceNumber: null,
      description: `بضاعة آجل: ${summaryLabel}${paidPart}`,
      debit: debtAmt,
      credit: 0,
      currency: saleCur,
      foreignDisplay:
        saleCur !== 'YER' ? `${formatRiyal(debtAmt, saleCur)} ${getCurrencyUnit(saleCur)}` : undefined,
      sourceId: s.id,
    });
  }

  for (const r of repairs) {
    if (r.customerId !== customerId) continue;
    if (r.status === 'cancelled') continue;
    const breakdown = getRepairCurrencyBreakdown(r);
    const feeInfo = getRepairFeeCurrency(r);
    const hasPositive =
      breakdown.total.YER > 0 || breakdown.total.SAR > 0 || breakdown.total.USD > 0;
    if (!hasPositive) continue;
    const deviceLabel = [r.deviceCategory, r.model, r.power].filter(Boolean).join(' ');
    const primaryCur = breakdown.primaryCurrency;
    const primaryDebit =
      breakdown.total.YER > 0 && breakdown.total.SAR === 0 && breakdown.total.USD === 0
        ? breakdown.total.YER
        : breakdown.total[primaryCur];

    entries.push({
      id: `stmt_repair_${r.id}`,
      date: r.receivedAt,
      sortMs: Date.parse(r.receivedAt) || 0,
      type: 'repair',
      referenceNumber: `#${r.trackingNumber}`,
      description: `تصليح #${r.trackingNumber}: ${deviceLabel} (قطع ${formatCurrencyTotals(
        breakdown.parts,
        primaryCur
      )} + أجرة الإصلاح ${formatCurrencyTotals(breakdown.fee, feeInfo.currency)})`,
      debit: primaryDebit,
      credit: 0,
      currency: primaryCur,
      foreignDisplay:
        primaryCur !== 'YER'
          ? formatCurrencyTotals(breakdown.total, primaryCur)
          : undefined,
      sourceId: r.id,
    });
  }

  for (const p of payments) {
    if (p.customerId !== customerId) continue;
    const amt = Math.max(0, Number(p.amount) || 0);
    if (amt <= 0) continue;
    const cur: CurrencyCode = p.currency ?? 'YER';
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
      currency: cur,
      foreignDisplay: cur !== 'YER' ? `${formatRiyal(amt, cur)} ${getCurrencyUnit(cur)}` : undefined,
      sourceId: p.id,
    });
  }

  for (const v of receiptVouchers) {
    if (v.customerId !== customerId) continue;
    const dateIso = v.paymentDate || v.createdAt;
    const methodLabel = getPaymentMethodShort(v.paymentMethod);
    const settledCur =
      v.invoiceCurrency && v.invoiceCurrency !== 'YER' ? v.invoiceCurrency : 'YER';
    const hasForeignSettlement =
      settledCur !== 'YER' && typeof v.originalAmount === 'number' && v.originalAmount !== 0;

    if (v.isReversal) {
      const creditVal = hasForeignSettlement
        ? -Math.abs(Number(v.originalAmount) || 0)
        : -Math.abs(Number(v.amount) || 0);
      entries.push({
        id: `stmt_voucher_${v.id}`,
        date: v.createdAt || dateIso,
        sortMs: Date.parse(v.createdAt || dateIso) || 0,
        type: 'reversal',
        referenceNumber: `سند #${v.voucherNumber}`,
        description: `قيد عكسي #${v.voucherNumber} لإلغاء سند #${v.reversesVoucherNumber ?? ''}`,
        debit: 0,
        credit: creditVal,
        currency: settledCur,
        foreignDisplay: hasForeignSettlement
          ? `${formatRiyal(Math.abs(Number(v.amount) || 0), 'YER')} ${getCurrencyUnit('YER')}`
          : undefined,
        sourceId: v.id,
        reversesVoucherNumber: v.reversesVoucherNumber,
      });
    } else {
      const creditVal = hasForeignSettlement
        ? Math.abs(Number(v.originalAmount) || 0)
        : Math.abs(Number(v.amount) || 0);
      const conversionTag =
        hasForeignSettlement && typeof v.exchangeRate === 'number' && v.exchangeRate > 0
          ? ` (${formatRiyal(Math.abs(Number(v.amount) || 0), 'YER')} ${getCurrencyUnit('YER')} × ${formatRiyal(
              v.exchangeRate,
              'YER'
            )})`
          : '';
      entries.push({
        id: `stmt_voucher_${v.id}`,
        date: v.createdAt || dateIso,
        sortMs: Date.parse(v.createdAt || dateIso) || 0,
        type: 'voucher',
        referenceNumber: `سند #${v.voucherNumber}`,
        description: `سند قبض #${v.voucherNumber} (${methodLabel}) — ${v.reasonLabel || 'سداد'}${conversionTag}`,
        debit: 0,
        credit: creditVal,
        currency: settledCur,
        foreignDisplay: hasForeignSettlement
          ? `${formatRiyal(Math.abs(Number(v.amount) || 0), 'YER')} ${getCurrencyUnit('YER')}`
          : undefined,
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

  const runningByCur = emptyCurrencyTotals();
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: BankStatementRow[] = entries.map((e) => {
    if (e.currency === 'YER') {
      totalDebit += e.debit;
      totalCredit += e.credit;
    }
    runningByCur[e.currency] = runningByCur[e.currency] + e.debit - e.credit;
    return {
      id: e.id,
      date: e.date,
      type: e.type,
      referenceNumber: e.referenceNumber,
      description: e.description,
      debit: e.debit,
      credit: e.credit,
      runningBalance: Math.max(0, runningByCur[e.currency]),
      currency: e.currency,
      foreignDisplay: e.foreignDisplay,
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
    finalBalance: summary.remainingDebt,
    remainingByCurrency: summary.remainingByCurrency,
  };
}
