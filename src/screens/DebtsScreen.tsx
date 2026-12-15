import React, { useMemo, useState } from 'react';
import {
  Wallet,
  MessageCircle,
  HeartHandshake,
  Archive,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CurrencyTotals,
  Customer,
  Payment,
  PaymentMethod,
  ReceiptVoucher,
  RepairOrder,
  Sale,
  buildWhatsAppUrl,
  daysSince,
  emptyCurrencyTotals,
  formatArabicDate,
  formatArabicTime,
  formatCurrencyTotals,
  formatRepairTotal,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodLabel,
  isWalletPayment,
} from '../types';
import { PaymentSheet, RecordPaymentResult } from './CustomersScreen';
import { computeCustomerDebtSummary, CustomerDebtSummary } from '../lib/debtLedger';
import {
  CreateVoucherInput,
  CreateVoucherResult,
  ReceiptVoucherModal,
} from '../components/ReceiptVoucherModal';

interface DebtsScreenProps {
  shopName?: string;
  isAccountantMode?: boolean;
  customers: Customer[];
  sales: Sale[];
  payments: Payment[];
  repairs?: RepairOrder[];
  receiptVouchers?: ReceiptVoucher[];
  debtLedgers?: Map<string, CustomerDebtSummary>;
  nextVoucherNumber?: number;
  onRecordPayment: (
    customerId: string,
    amount: number,
    method: PaymentMethod,
    note: string
  ) => RecordPaymentResult | void;
  onCreateVoucher?: (input: CreateVoucherInput) => CreateVoucherResult;
  onReverseVoucher?: (voucherId: string) => {
    ok: boolean;
    error?: string;
    reversalVoucher?: ReceiptVoucher;
  };
  onForgiveDebt: (customerId: string) => void;
  onArchiveCustomer: (customerId: string) => void;
  onToggleBlockCustomer: (customerId: string) => void;
}

type DebtFilter = 'all' | 'late' | 'cash' | 'wallet' | 'settled';

export const DebtsScreen: React.FC<DebtsScreenProps> = ({
  shopName = 'ورشة الإصلاح',
  isAccountantMode = false,
  customers,
  sales,
  payments,
  repairs = [],
  receiptVouchers = [],
  debtLedgers,
  nextVoucherNumber = 101,
  onRecordPayment,
  onCreateVoucher,
  onReverseVoucher,
  onForgiveDebt,
  onArchiveCustomer,
  onToggleBlockCustomer,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [filter, setFilter] = useState<DebtFilter>('all');
  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [voucherTarget, setVoucherTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const [forgiveTarget, setForgiveTarget] = useState<Customer | null>(null);
  const [expandedSettledId, setExpandedSettledId] = useState<string | null>(null);

  const getLedger = (c: Customer): CustomerDebtSummary =>
    debtLedgers?.get(c.id) ??
    computeCustomerDebtSummary(c.id, sales, payments, repairs, receiptVouchers, c.lastPaymentDate);

  const debtors = useMemo(() => {
    return customers
      .filter((c) => !c.isArchived && getLedger(c).hasRemainingDebt)
      .sort((a, b) => getLedger(b).remainingDebt - getLedger(a).remainingDebt);
  }, [customers, debtLedgers, sales, payments, repairs, receiptVouchers]);

  const settledCustomers = useMemo(() => {
    return customers
      .filter((c) => {
        if (c.isArchived) return false;
        const ledger = getLedger(c);
        return !ledger.hasRemainingDebt && ledger.hasDebtHistory;
      })
      .sort((a, b) => {
        const da = getLedger(a).lastActivityDate;
        const db = getLedger(b).lastActivityDate;
        return (db ? Date.parse(db) : 0) - (da ? Date.parse(da) : 0);
      });
  }, [customers, debtLedgers, sales, payments, repairs, receiptVouchers]);

  const totals = useMemo(() => {
    const totalDebtByCurrency: CurrencyTotals = emptyCurrencyTotals();
    for (const c of debtors) {
      const rem = getLedger(c).remainingByCurrency;
      totalDebtByCurrency.YER += rem.YER;
      totalDebtByCurrency.SAR += rem.SAR;
      totalDebtByCurrency.USD += rem.USD;
    }
    const totalDebtSum = debtors.reduce((sum, c) => sum + getLedger(c).remainingDebt, 0);
    // Estimate expected profit locked in current debts from each debtor's sales & repair profit ratio
    let expectedProfitFromDebts = 0;
    for (const c of debtors) {
      const remainingDebt = getLedger(c).remainingDebt;
      const custDebtSales = sales.filter((s) => s.customerId === c.id && s.totalSelling > 0);
      const custRepairs = repairs.filter(
        (r) => r.customerId === c.id && r.status !== 'cancelled' && r.totalCost > 0
      );
      const sumSell =
        custDebtSales.reduce((acc, s) => acc + s.totalSelling, 0) +
        custRepairs.reduce((acc, r) => acc + r.totalCost, 0);
      if (sumSell <= 0) continue;
      const repairsProfit = custRepairs.reduce((acc, r) => {
        const partsCost = r.partsUsed.reduce((pSum, pu) => pSum + (pu.totalCost || 0), 0);
        return acc + (r.totalCost - partsCost);
      }, 0);
      const sumProfit =
        custDebtSales.reduce((acc, s) => acc + s.totalProfit, 0) + repairsProfit;
      const ratio = sumSell > 0 ? sumProfit / sumSell : 0;
      expectedProfitFromDebts += remainingDebt * ratio;
    }
    return { totalDebtSum, totalDebtByCurrency, expectedProfitFromDebts };
  }, [debtors, debtLedgers, sales, payments, repairs, receiptVouchers]);

  const filteredDebtors = useMemo(() => {
    if (filter === 'settled') return [];
    if (filter === 'late') {
      return debtors.filter((c) => daysSince(getLedger(c).lastActivityDate) >= 7);
    }
    if (filter === 'cash') {
      return debtors.filter((c) =>
        sales.some((s) => s.customerId === c.id && s.paymentMethod === 'cash')
      );
    }
    if (filter === 'wallet') {
      return debtors.filter((c) =>
        sales.some((s) => s.customerId === c.id && isWalletPayment(s.paymentMethod))
      );
    }
    return debtors;
  }, [debtors, filter, sales, debtLedgers, payments]);

  const openPay = (c: Customer) => {
    if (onCreateVoucher && onReverseVoucher) {
      setVoucherTarget(c);
      return;
    }
    const remainingDebt = getLedger(c).remainingDebt;
    setPayTarget({ ...c, totalDebt: remainingDebt });
    setPayAmount(remainingDebt > 0 ? String(remainingDebt) : '');
    setPayMethod('cash');
    setPayNote('');
    setPayError(null);
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const remainingDebt = getLedger(payTarget).remainingDebt;
    if (remainingDebt <= 0) {
      setPayError('هذا الزبون مسدد بالكامل ولا يوجد عليه دين متبقي');
      return;
    }
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('أدخل مبلغ سداد صحيح أكبر من صفر');
      return;
    }
    if (amt > remainingDebt) {
      setPayError(
        `المبلغ المدخل (${formatRiyal(amt)} ${currencyUnit}) أكبر من باقي الدين (${formatRiyal(
          remainingDebt
        )} ${currencyUnit}) — لا يسمح أن يكون باقي عليه بالسالب`
      );
      return;
    }
    const result = onRecordPayment(payTarget.id, amt, payMethod, payNote.trim());
    if (result && !result.ok) {
      setPayError(result.error || 'تعذر تسجيل الدفعة');
      return;
    }
    setPayError(null);
    setPayTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-1 ${isAccountantMode ? '' : 'sm:grid-cols-2'} gap-3`}>
        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">إجمالي الديون عليك</p>
          <p className="text-lg sm:text-xl font-extrabold text-red-600 tabular-nums mt-1">
            {formatCurrencyTotals(totals.totalDebtByCurrency)}
          </p>
        </div>

        {!isAccountantMode && (
          <div className="bg-[#1A7F4B] text-white rounded-[16px] p-4 shadow-[0_2px_12px_rgba(26,127,75,0.2)]">
            <p className="text-xs font-bold text-white/90">لو سددوا كلهم، ربحك بيكون</p>
            <p className="text-2xl font-extrabold tabular-nums mt-1">
              {formatRiyal(totals.expectedProfitFromDebts)} <span className="text-sm font-bold">{currencyUnit}</span>
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
        {[
          { id: 'all', label: `النشطة (${debtors.length})` },
          { id: 'late', label: 'المتأخرين' },
          { id: 'cash', label: 'نقدي' },
          { id: 'wallet', label: 'محفظة' },
          { id: 'settled', label: `مسددة (${settledCustomers.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as DebtFilter)}
            className={`min-h-[44px] px-2 rounded-[12px] text-xs font-extrabold transition-colors whitespace-nowrap truncate ${
              filter === tab.id
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filter === 'settled' ? (
        settledCustomers.length === 0 ? (
          <div className="bg-white rounded-[16px] p-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
            <p className="text-base font-bold text-slate-700">لا توجد ديون مسددة بعد</p>
            <p className="text-sm text-slate-500">
              أي زبون يصبح رصيده المتبقي صفراً ينتقل هنا تلقائياً مع حفظ كامل سجله
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {settledCustomers.map((customer) => {
              const ledger = getLedger(customer);
              const isExpanded = expandedSettledId === customer.id;
              const custPayments = payments
                .filter((p) => p.customerId === customer.id)
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
              const custVouchers = receiptVouchers
                .filter((v) => v.customerId === customer.id)
                .sort(
                  (a, b) =>
                    new Date(b.createdAt || b.paymentDate).getTime() -
                    new Date(a.createdAt || a.paymentDate).getTime()
                );
              const custSales = sales
                .filter((s) => s.customerId === customer.id && s.remaining > 0)
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
              const custRepairs = repairs
                .filter((r) => r.customerId === customer.id && r.status !== 'cancelled' && r.totalCost > 0)
                .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());

              return (
                <div
                  key={customer.id}
                  className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] border border-emerald-100 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#1A7F4B] font-extrabold text-lg flex items-center justify-center shrink-0">
                        {customer.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-extrabold text-slate-900 truncate">
                          {customer.name}
                        </p>
                        <p className="text-xs font-semibold text-slate-500 tabular-nums">
                          {customer.phone || 'بدون رقم'}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-emerald-50 text-[#1A7F4B] text-xs font-extrabold shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      مسدد
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-50 rounded-xl p-2">
                      <p className="text-[11px] font-bold text-slate-500">إجمالي الدين</p>
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                        {formatCurrencyTotals(ledger.debtByCurrency)}
                      </p>
                    </div>
                    <div className="bg-emerald-50 rounded-xl p-2">
                      <p className="text-[11px] font-bold text-[#1A7F4B]">إجمالي المدفوع</p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                        {formatCurrencyTotals(ledger.paidByCurrency)}
                      </p>
                    </div>
                    <div className="bg-emerald-50 rounded-xl p-2">
                      <p className="text-[11px] font-bold text-[#1A7F4B]">باقي عليه</p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                        0 {currencyUnit}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedSettledId(isExpanded ? null : customer.id)}
                    className="w-full min-h-[42px] rounded-[12px] bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {isExpanded
                        ? 'إخفاء السجل'
                        : `عرض السجل (${custPayments.length + custVouchers.length} دفعة وسند · ${custSales.length + custRepairs.length} حركة دين)`}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-100 pt-3 space-y-3">
                      <div className="space-y-1.5">
                        <p className="text-xs font-extrabold text-slate-700">سجل الدفعات والسندات</p>
                        {custPayments.length === 0 && custVouchers.length === 0 ? (
                          <p className="text-xs text-slate-500">لا توجد دفعات</p>
                        ) : (
                          <>
                            {custVouchers.map((v) => (
                              <div
                                key={v.id}
                                className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                  v.isReversal ? 'bg-red-50/70' : 'bg-emerald-50/60'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className={`font-extrabold ${v.isReversal ? 'text-red-700' : 'text-[#1A7F4B]'}`}>
                                    {v.isReversal
                                      ? `قيد عكسي #${v.voucherNumber}`
                                      : `سند قبض #${v.voucherNumber} (${getPaymentMethodLabel(v.paymentMethod)})`}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-semibold">
                                    {formatArabicDate(v.paymentDate)} · {v.reasonLabel || 'سداد'}
                                  </p>
                                </div>
                                <span className={`font-extrabold tabular-nums shrink-0 ${v.amount < 0 ? 'text-red-600' : 'text-[#1A7F4B]'}`}>
                                  {formatRiyal(v.amount)} {currencyUnit}
                                </span>
                              </div>
                            ))}
                            {custPayments.map((pay) => (
                              <div
                                key={pay.id}
                                className="bg-emerald-50/60 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-extrabold text-[#1A7F4B]">
                                    {pay.isForgiven
                                      ? 'سامحته لوجه الله'
                                      : getPaymentMethodLabel(pay.paymentMethod)}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-semibold">
                                    {formatArabicDate(pay.date)} · {formatArabicTime(pay.date)}
                                    {pay.note ? ` · ${pay.note}` : ''}
                                  </p>
                                </div>
                                <span className="font-extrabold text-[#1A7F4B] tabular-nums shrink-0">
                                  {formatRiyal(pay.amount)} {currencyUnit}
                                </span>
                              </div>
                            ))}
                          </>
                        )}
                      </div>

                      {(custSales.length > 0 || custRepairs.length > 0) && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-extrabold text-slate-700">عمليات الدين والتصليح</p>
                          {custRepairs.map((r) => (
                            <div
                              key={r.id}
                              className="bg-slate-50 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 truncate">
                                  تصليح #{r.trackingNumber}: {r.deviceCategory} {r.power}
                                </p>
                                <p className="text-[11px] text-slate-500 font-semibold">
                                  {formatArabicDate(r.receivedAt)}
                                </p>
                              </div>
                              <span className="font-extrabold text-slate-700 tabular-nums shrink-0">
                                {formatRepairTotal(r)}
                              </span>
                            </div>
                          ))}
                          {custSales.map((s) => {
                            const sCur = s.currency ?? 'YER';
                            return (
                              <div
                                key={s.id}
                                className="bg-slate-50 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-800 truncate">
                                    {s.itemsSummary || s.manualNote || 'مبيعات آجل'}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-semibold">
                                    {formatArabicDate(s.date)}
                                  </p>
                                </div>
                                <span className="font-extrabold text-slate-700 tabular-nums shrink-0">
                                  {formatRiyal(s.remaining, sCur)} {getCurrencyUnit(sCur)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredDebtors.length === 0 ? (
        <div className="bg-white rounded-[16px] p-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
          <p className="text-base font-bold text-slate-700">ما في ديون نشطة مطابقة حالياً</p>
          <p className="text-sm text-slate-500">كل الزبائن مسددين أو ما في زبائن في هذا التصنيف</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDebtors.map((customer) => {
            const ledger = getLedger(customer);
            const remainingDebt = ledger.remainingDebt;
            const days = daysSince(ledger.lastActivityDate);
            const late14 = days >= 14;
            const late7 = !late14 && days >= 7;

            return (
              <div
                key={customer.id}
                className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 font-extrabold text-lg flex items-center justify-center shrink-0">
                      {customer.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-extrabold text-slate-900 truncate">
                        {customer.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        {late14 && <span className="text-red-600">تأخر 14 يوم</span>}
                        {late7 && <span className="text-amber-600">تأخر 7 أيام</span>}
                        {customer.isBlocked && (
                          <span className="text-red-600">محظور - نقد فقط</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-left shrink-0">
                    <p className="text-base sm:text-lg font-extrabold text-red-600 tabular-nums">
                      {formatCurrencyTotals(ledger.remainingByCurrency)}
                    </p>
                    <span className="text-xs font-bold text-slate-500">باقي عليه</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-500 font-bold">إجمالي الدين:</span>
                    <span className="font-extrabold text-slate-900 tabular-nums">
                      {formatCurrencyTotals(ledger.debtByCurrency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#1A7F4B] font-bold">المدفوع:</span>
                    <span className="font-extrabold text-[#1A7F4B] tabular-nums">
                      {formatCurrencyTotals(ledger.paidByCurrency)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openPay(customer)}
                    className="min-h-[50px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <Wallet className="w-4 h-4" />
                    <span>{onCreateVoucher ? 'سند قبض / سداد' : 'سدد'}</span>
                  </button>

                  <a
                    href={buildWhatsAppUrl(
                      customer.phone,
                      customer.name,
                      remainingDebt,
                      formatCurrencyTotals(ledger.remainingByCurrency)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[50px] rounded-[16px] bg-emerald-50 text-[#1A7F4B] font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>ذكره بالواتساب</span>
                  </a>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setForgiveTarget({ ...customer, totalDebt: remainingDebt })}
                    className="min-h-[44px] rounded-[12px] bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <HeartHandshake className="w-4 h-4 text-[#1A7F4B]" />
                    <span>سامح</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onArchiveCustomer(customer.id)}
                    className="min-h-[44px] rounded-[12px] bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <Archive className="w-4 h-4 text-slate-600" />
                    <span>أرشيف</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleBlockCustomer(customer.id)}
                    className={`min-h-[44px] rounded-[12px] font-bold text-xs flex items-center justify-center gap-1 ${
                      customer.isBlocked
                        ? 'bg-red-600 text-white'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                    <span>{customer.isBlocked ? 'فك الحظر' : 'حظر - بيع نقد فقط'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {payTarget && (
        <PaymentSheet
          customer={payTarget}
          remainingDebt={getLedger(payTarget).remainingDebt}
          payAmount={payAmount}
          setPayAmount={(val) => {
            setPayError(null);
            setPayAmount(val);
          }}
          payMethod={payMethod}
          setPayMethod={setPayMethod}
          payNote={payNote}
          setPayNote={setPayNote}
          errorMessage={payError}
          onClose={() => {
            setPayError(null);
            setPayTarget(null);
          }}
          onSubmit={handleConfirmPay}
        />
      )}

      {voucherTarget && onCreateVoucher && onReverseVoucher && (
        <ReceiptVoucherModal
          mode="create"
          shopName={shopName}
          nextVoucherNumber={nextVoucherNumber}
          customer={voucherTarget}
          customerRemainingDebt={getLedger(voucherTarget).remainingDebt}
          customerRemainingByCurrency={getLedger(voucherTarget).remainingByCurrency}
          onCreateVoucher={onCreateVoucher}
          onReverseVoucher={onReverseVoucher}
          onClose={() => setVoucherTarget(null)}
        />
      )}

      {forgiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[16px] p-6 max-w-sm w-full space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900">مسامحة الدين</h3>
            <p className="text-base font-bold text-slate-700 leading-relaxed">
              هل تريد تصفير دين <span className="text-[#1A7F4B]">{forgiveTarget.name}</span> (
              {formatCurrencyTotals(getLedger(forgiveTarget).remainingByCurrency)}) وتسجيله &quot;سامحته لوجه الله&quot;؟
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onForgiveDebt(forgiveTarget.id);
                  setForgiveTarget(null);
                }}
                className="min-h-[50px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base"
              >
                نعم، سامحته
              </button>
              <button
                type="button"
                onClick={() => setForgiveTarget(null)}
                className="min-h-[50px] rounded-[16px] bg-slate-100 text-slate-800 font-extrabold text-base"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
