import React, { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  MessageCircle,
  Wallet,
  X,
  ArrowRight,
  Ban,
  AlertTriangle,
  CheckCircle2,
  ReceiptText,
  Wrench,
  ShoppingBag,
  FileSpreadsheet,
} from 'lucide-react';
import {
  Customer,
  PAYMENT_METHODS,
  Payment,
  PaymentMethod,
  ReceiptVoucher,
  RepairOrder,
  Sale,
  buildCustomerStatementWhatsAppUrl,
  buildWhatsAppUrl,
  formatArabicDate,
  formatArabicFullDate,
  formatArabicTime,
  formatCurrencyTotals,
  formatRepairTotal,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodLabel,
  getPaymentMethodShort,
  isWalletPayment,
} from '../types';
import { REPAIR_STATUS_META } from '../data/repairCatalog';
import {
  BankStatementRow,
  CustomerDebtSummary,
  buildCustomerBankStatement,
  computeCustomerDebtSummary,
} from '../lib/debtLedger';
import {
  CreateVoucherInput,
  CreateVoucherResult,
  ReceiptVoucherModal,
} from '../components/ReceiptVoucherModal';

export interface RecordPaymentResult {
  ok: boolean;
  error?: string;
}

interface CustomersScreenProps {
  shopName?: string;
  isAccountantMode?: boolean;
  customers: Customer[];
  sales: Sale[];
  payments: Payment[];
  repairs?: RepairOrder[];
  receiptVouchers?: ReceiptVoucher[];
  debtLedgers?: Map<string, CustomerDebtSummary>;
  nextVoucherNumber?: number;
  onAddCustomer: (name: string, phone: string) => Customer;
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
  onOpenRepair?: (repairId: string) => void;
}

export const CustomersScreen: React.FC<CustomersScreenProps> = ({
  shopName = 'ورشة الإصلاح',
  isAccountantMode = false,
  customers,
  sales,
  payments,
  repairs = [],
  receiptVouchers = [],
  debtLedgers,
  nextVoucherNumber = 101,
  onAddCustomer,
  onRecordPayment,
  onCreateVoucher,
  onReverseVoucher,
  onOpenRepair,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [query, setQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'statement' | 'vouchers' | 'operations'>(
    isAccountantMode ? 'vouchers' : 'statement'
  );
  const effectiveTab: 'statement' | 'vouchers' | 'operations' =
    isAccountantMode && detailTab === 'statement' ? 'vouchers' : detailTab;

  // Legacy payment modal (fallback)
  const [payModalCustomer, setPayModalCustomer] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  // Receipt Voucher Modal
  const [voucherModal, setVoucherModal] = useState<{
    mode: 'create' | 'view';
    voucher?: ReceiptVoucher;
  } | null>(null);

  // Read-only sale preview modal from Bank Statement click
  const [previewSale, setPreviewSale] = useState<Sale | null>(null);

  const getLedger = (c: Customer): CustomerDebtSummary =>
    debtLedgers?.get(c.id) ??
    computeCustomerDebtSummary(
      c.id,
      sales,
      payments,
      repairs,
      receiptVouchers,
      c.lastPaymentDate
    );

  const filteredCustomers = useMemo(() => {
    const q = query.trim();
    return customers
      .filter((c) => !c.isArchived)
      .filter((c) => !q || c.name.includes(q) || c.phone.includes(q))
      .sort((a, b) => getLedger(b).remainingDebt - getLedger(a).remainingDebt);
  }, [customers, query, debtLedgers, sales, payments, repairs, receiptVouchers]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) ?? null,
    [customers, selectedId]
  );

  const selectedLedger = useMemo(
    () => (selectedCustomer ? getLedger(selectedCustomer) : null),
    [selectedCustomer, debtLedgers, sales, payments, repairs, receiptVouchers]
  );

  const bankStatement = useMemo(() => {
    if (!selectedCustomer) return null;
    return buildCustomerBankStatement(
      selectedCustomer.id,
      sales,
      payments,
      repairs,
      receiptVouchers
    );
  }, [selectedCustomer, sales, payments, repairs, receiptVouchers]);

  const customerHistory = useMemo(() => {
    if (!selectedCustomer)
      return {
        custSales: [],
        custPayments: [],
        custRepairs: [],
        custVouchers: [],
        totalProfitFromCustomer: 0,
      };
    const custSales = sales
      .filter((s) => s.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const custPayments = payments
      .filter((p) => p.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const custRepairs = repairs
      .filter((r) => r.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime());
    const custVouchers = receiptVouchers
      .filter((v) => v.customerId === selectedCustomer.id)
      .sort(
        (a, b) =>
          new Date(a.createdAt || a.paymentDate).getTime() -
          new Date(b.createdAt || b.paymentDate).getTime()
      );
    const salesProfit = custSales.reduce((sum, s) => sum + s.totalProfit, 0);
    const repairsProfit = custRepairs
      .filter((r) => r.status !== 'cancelled')
      .reduce((sum, r) => {
        const partsCost = r.partsUsed.reduce((acc, pu) => acc + (pu.totalCost || 0), 0);
        return sum + (r.totalCost - partsCost);
      }, 0);
    return {
      custSales,
      custPayments,
      custRepairs,
      custVouchers,
      totalProfitFromCustomer: salesProfit + repairsProfit,
    };
  }, [selectedCustomer, sales, payments, repairs, receiptVouchers]);

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddCustomer(newName.trim(), newPhone.trim());
    setNewName('');
    setNewPhone('');
    setShowAddModal(false);
  };

  const openPayModal = (customer: Customer) => {
    if (onCreateVoucher && onReverseVoucher) {
      setVoucherModal({ mode: 'create' });
      return;
    }
    const ledger = getLedger(customer);
    setPayModalCustomer({ ...customer, totalDebt: ledger.remainingDebt });
    setPayAmount(ledger.remainingDebt > 0 ? String(ledger.remainingDebt) : '');
    setPayMethod('cash');
    setPayNote('');
    setPayError(null);
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalCustomer) return;
    const remainingDebt = getLedger(payModalCustomer).remainingDebt;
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
    const result = onRecordPayment(payModalCustomer.id, amt, payMethod, payNote.trim());
    if (result && !result.ok) {
      setPayError(result.error || 'تعذر تسجيل الدفعة');
      return;
    }
    setPayError(null);
    setPayModalCustomer(null);
  };

  const handleStatementRowClick = (row: BankStatementRow) => {
    if (row.type === 'voucher' || row.type === 'reversal') {
      const voucher = receiptVouchers.find((v) => v.id === row.sourceId);
      if (voucher) {
        setVoucherModal({ mode: 'view', voucher });
      }
      return;
    }
    if (row.type === 'repair') {
      onOpenRepair?.(row.sourceId);
      return;
    }
    if (row.type === 'sale') {
      const sale = sales.find((s) => s.id === row.sourceId);
      if (sale) setPreviewSale(sale);
    }
  };

  if (selectedCustomer && selectedLedger && bankStatement) {
    const remainingDebt = selectedLedger.remainingDebt;
    const hasRemainingDebt = selectedLedger.hasRemainingDebt;
    const remainingText = formatCurrencyTotals(selectedLedger.remainingByCurrency);
    const totalDebtText = formatCurrencyTotals(selectedLedger.debtByCurrency);
    const totalPaidText = formatCurrencyTotals(selectedLedger.paidByCurrency);
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="min-h-[44px] px-3 rounded-[12px] bg-white shadow-xs text-slate-700 font-extrabold text-sm inline-flex items-center gap-2"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع إلى زبائني</span>
        </button>

        <div className="bg-white rounded-[16px] p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-4">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#1A7F4B]/10 text-[#1A7F4B] font-extrabold text-xl flex items-center justify-center shrink-0">
                {selectedCustomer.name.charAt(0)}
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  {selectedCustomer.name}
                </h2>
                <p className="text-sm text-slate-500 font-semibold tabular-nums truncate">
                  {selectedCustomer.phone || 'بدون رقم جوال'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!hasRemainingDebt && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-[#1A7F4B] text-xs font-extrabold">
                  <CheckCircle2 className="w-4 h-4" />
                  مسدد
                </span>
              )}
              {selectedCustomer.isBlocked && (
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-red-600">
                  <Ban className="w-4 h-4" />
                  نقد فقط
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[14px] bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-xs font-bold text-slate-500">إجمالي الدين</p>
              <p className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                {totalDebtText}
              </p>
            </div>
            <div className="rounded-[14px] bg-emerald-50 border border-emerald-200 p-3.5">
              <p className="text-xs font-bold text-[#1A7F4B]">إجمالي المدفوع</p>
              <p className="text-base sm:text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                {totalPaidText}
              </p>
            </div>
            <div
              className={`rounded-[14px] p-3.5 border ${
                isAccountantMode ? 'col-span-2 ' : ''
              }${
                hasRemainingDebt
                  ? 'bg-red-50 border-red-200'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  hasRemainingDebt ? 'text-red-700' : 'text-[#1A7F4B]'
                }`}
              >
                باقي عليه
              </p>
              <p
                className={`text-base sm:text-lg font-extrabold tabular-nums mt-1 ${
                  hasRemainingDebt ? 'text-red-600' : 'text-[#1A7F4B]'
                }`}
              >
                {hasRemainingDebt
                  ? remainingText
                  : `0 ${currencyUnit} (مسدد)`}
              </p>
            </div>
            {!isAccountantMode && (
              <div className="rounded-[14px] bg-[#1A7F4B]/10 p-3.5">
                <p className="text-xs font-bold text-[#1A7F4B]">ربحت منه</p>
                <p className="text-base sm:text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(customerHistory.totalProfitFromCustomer)} {currencyUnit}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!hasRemainingDebt}
              onClick={() => openPayModal(selectedCustomer)}
              className="min-h-[52px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {onCreateVoucher ? (
                <>
                  <ReceiptText className="w-5 h-5 shrink-0" />
                  <span>{hasRemainingDebt ? 'سند قبض جديد' : 'مسدد بالكامل'}</span>
                </>
              ) : (
                <>
                  <Wallet className="w-5 h-5 shrink-0" />
                  <span>{hasRemainingDebt ? 'سدد' : 'مسدد بالكامل'}</span>
                </>
              )}
            </button>

            <a
              href={buildWhatsAppUrl(
                selectedCustomer.phone,
                selectedCustomer.name,
                remainingDebt,
                remainingText
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[52px] rounded-[16px] bg-emerald-50 text-[#1A7F4B] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <MessageCircle className="w-5 h-5 shrink-0" />
              <span>ذكره بالواتساب</span>
            </a>

            {!isAccountantMode && (
              <a
                href={buildCustomerStatementWhatsAppUrl(
                  shopName,
                  selectedCustomer.name,
                  selectedCustomer.phone,
                  bankStatement
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="col-span-2 min-h-[48px] rounded-[14px] bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>تصدير كشف الحساب واتساب</span>
              </a>
            )}
          </div>
        </div>

        {/* Detail Tabs */}
        <div
          className={`grid ${
            isAccountantMode ? 'grid-cols-2' : 'grid-cols-3'
          } gap-1.5 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]`}
        >
          {[
            ...(!isAccountantMode ? [{ id: 'statement', label: 'كشف حساب' }] : []),
            {
              id: 'vouchers',
              label: `السندات (${
                customerHistory.custVouchers.length + customerHistory.custPayments.length
              })`,
            },
            {
              id: 'operations',
              label: `العمليات (${
                customerHistory.custRepairs.length + customerHistory.custSales.length
              })`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setDetailTab(tab.id as 'statement' | 'vouchers' | 'operations')
              }
              className={`min-h-[42px] px-2 rounded-[12px] text-xs font-extrabold transition-colors whitespace-nowrap ${
                effectiveTab === tab.id
                  ? 'bg-[#1A7F4B] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Account Statement ("كشف حساب") — Owner Only */}
        {!isAccountantMode && effectiveTab === 'statement' && (
          <div className="bg-white rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)] overflow-hidden space-y-0">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#1A7F4B]" />
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    كشف حساب — {selectedCustomer.name}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500">
                    مرتب زمنياً من الأقدم إلى الأحدث · اضغط على أي صف للتفاصيل
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold tabular-nums">
                <span className="text-red-600">
                  عليه: {totalDebtText}
                </span>
                <span className="text-[#1A7F4B]">
                  له: {totalPaidText}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900">
                  الرصيد: {formatCurrencyTotals(bankStatement.remainingByCurrency)}
                </span>
                <a
                  href={buildCustomerStatementWhatsAppUrl(
                    shopName,
                    selectedCustomer.name,
                    selectedCustomer.phone,
                    bankStatement
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1A7F4B] text-white hover:bg-[#156a3e] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>تصدير واتساب</span>
                </a>
              </div>
            </div>

            {bankStatement.rows.length === 0 ? (
              <div className="p-6 text-center text-sm font-semibold text-slate-500">
                لا توجد حركات مسجلة في كشف حساب هذا الزبون بعد
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                      <th className="py-2.5 px-3">التاريخ</th>
                      <th className="py-2.5 px-3">البيان</th>
                      <th className="py-2.5 px-3 text-center">عليه (مدين)</th>
                      <th className="py-2.5 px-3 text-center">له (دائن)</th>
                      <th className="py-2.5 px-3 text-left">الرصيد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {bankStatement.rows.map((row) => {
                      const isClickable =
                        row.type === 'voucher' ||
                        row.type === 'reversal' ||
                        row.type === 'sale' ||
                        (row.type === 'repair' && Boolean(onOpenRepair));
                      return (
                        <tr
                          key={row.id}
                          onClick={() => isClickable && handleStatementRowClick(row)}
                          className={`${
                            isClickable
                              ? 'cursor-pointer hover:bg-emerald-50/40 active:bg-emerald-50'
                              : ''
                          } ${row.isReversedOriginal ? 'opacity-70' : ''}`}
                        >
                          <td className="py-3 px-3 whitespace-nowrap font-semibold text-slate-500">
                            {formatArabicDate(row.date)}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-extrabold text-slate-900 leading-snug">
                              {row.description}
                            </p>
                            {row.isReversedOriginal && row.reversedByVoucherNumber && (
                              <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-extrabold">
                                ملغي بقيد عكسي رقم {row.reversedByVoucherNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-extrabold text-red-600 tabular-nums whitespace-nowrap">
                            {row.debit > 0
                              ? `${formatRiyal(row.debit, row.currency)} ${getCurrencyUnit(row.currency)}`
                              : '—'}
                          </td>
                          <td
                            className={`py-3 px-3 text-center font-extrabold tabular-nums whitespace-nowrap ${
                              row.credit < 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                            }`}
                          >
                            {row.credit !== 0 ? (
                              <div>
                                <span>
                                  {formatRiyal(row.credit, row.currency)}{' '}
                                  {getCurrencyUnit(row.currency)}
                                </span>
                                {row.foreignDisplay && (
                                  <span className="block text-[10px] font-semibold text-slate-500">
                                    ({row.foreignDisplay})
                                  </span>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-left font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatRiyal(row.runningBalance, row.currency)}{' '}
                            {getCurrencyUnit(row.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Vouchers & Legacy Payments ("السندات والدفعات") — NO delete buttons ever */}
        {effectiveTab === 'vouchers' && (
          <div className="space-y-2.5">
            {customerHistory.custVouchers.length === 0 &&
            customerHistory.custPayments.length === 0 ? (
              <div className="bg-white rounded-[16px] p-5 text-sm text-slate-500 font-semibold text-center">
                ما في سندات قبض أو دفعات مسجلة لهذا الزبون بعد
              </div>
            ) : (
              <>
                {customerHistory.custVouchers.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVoucherModal({ mode: 'view', voucher: v })}
                    className={`w-full rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] border flex items-center justify-between gap-3 text-right ${
                      v.isReversal
                        ? 'bg-red-50/70 border-red-200'
                        : v.reversedByVoucherNumber
                          ? 'bg-slate-50 border-slate-200 opacity-85'
                          : 'bg-white border-slate-100'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p
                          className={`text-sm font-extrabold ${
                            v.isReversal ? 'text-red-700' : 'text-[#1A7F4B]'
                          }`}
                        >
                          {v.isReversal
                            ? `قيد عكسي #${v.voucherNumber} (لإلغاء سند #${v.reversesVoucherNumber})`
                            : `سند قبض #${v.voucherNumber} (${getPaymentMethodLabel(
                                v.paymentMethod
                              )})`}
                        </p>
                        {v.reversedByVoucherNumber && (
                          <span className="px-2 py-0.5 rounded-lg bg-red-100 text-red-700 text-[10px] font-extrabold">
                            ملغي بقيد عكسي رقم {v.reversedByVoucherNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-500">
                        {formatArabicFullDate(v.paymentDate)} ·{' '}
                        {formatArabicTime(v.createdAt)} · {v.reasonLabel || 'سداد'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums shrink-0 ${
                        v.amount < 0
                          ? 'bg-red-100 text-red-700'
                          : 'bg-emerald-50 text-[#1A7F4B]'
                      }`}
                    >
                      {v.amount > 0 ? '+' : ''}
                      {formatRiyal(v.amount)} {currencyUnit}
                    </span>
                  </button>
                ))}

                {customerHistory.custPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-extrabold text-[#1A7F4B]">
                        {pay.isForgiven
                          ? `سامحته بمبلغ ${formatRiyal(pay.amount)} ${currencyUnit}`
                          : `دفع ${formatRiyal(pay.amount)} ${currencyUnit} (${getPaymentMethodLabel(
                              pay.paymentMethod
                            )})`}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">
                        {formatArabicDate(pay.date)} · {formatArabicTime(pay.date)}
                      </p>
                      {pay.note && (
                        <p className="text-xs text-slate-500 font-semibold">{pay.note}</p>
                      )}
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-[#1A7F4B] text-xs font-extrabold tabular-nums shrink-0">
                      +{formatRiyal(pay.amount)} {currencyUnit}
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* TAB 3: Sales & Repairs ("المبيعات والتصليح") */}
        {effectiveTab === 'operations' && (
          <div className="space-y-4">
            {customerHistory.custRepairs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  أجهزة التصليح ({customerHistory.custRepairs.length})
                </h3>
                {customerHistory.custRepairs.map((r) => {
                  const meta = REPAIR_STATUS_META[r.status];
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onOpenRepair?.(r.id)}
                      className="w-full bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3 text-right"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
                          <Wrench className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-[#1A7F4B] tabular-nums">
                              #{r.trackingNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                            {[r.deviceCategory, r.model, r.power].filter(Boolean).join(' · ')}
                          </p>
                          <p className="text-xs text-slate-500 font-semibold">
                            {formatArabicFullDate(r.receivedAt)}
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
                        {formatRepairTotal(r)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                مشتريات الزبون ({customerHistory.custSales.length})
              </h3>
              {customerHistory.custSales.length === 0 ? (
                <div className="bg-white rounded-[16px] p-4 text-sm text-slate-500 font-semibold">
                  ما في مبيعات مسجلة لهذا الزبون بعد
                </div>
              ) : (
                customerHistory.custSales.map((s) => {
                  const sCur = s.currency ?? 'YER';
                  const sUnit = getCurrencyUnit(sCur);
                  return (
                    <div
                      key={s.id}
                      className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <ShoppingBag className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 truncate">
                            {s.itemsSummary || s.manualNote || 'مشتريات'}
                          </p>
                          <p className="text-xs text-slate-500 font-semibold">
                            {formatArabicDate(s.date)} · {getPaymentMethodShort(s.paymentMethod)}
                          </p>
                        </div>
                      </div>
                      <div className="text-left shrink-0 tabular-nums">
                        <p className="text-sm font-extrabold text-slate-900">
                          {formatRiyal(s.totalSelling)} {sUnit}
                        </p>
                        <p className="text-xs font-bold text-slate-500">
                          {s.remaining > 0
                            ? `دفع ${formatRiyal(s.paid)} · آجل ${formatRiyal(s.remaining)} ${sUnit}`
                            : 'مدفوع بالكامل'}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {payModalCustomer && (
          <PaymentSheet
            customer={payModalCustomer}
            remainingDebt={remainingDebt}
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
              setPayModalCustomer(null);
            }}
            onSubmit={handleConfirmPay}
          />
        )}

        {voucherModal && onCreateVoucher && onReverseVoucher && (
          <ReceiptVoucherModal
            mode={voucherModal.mode}
            shopName={shopName}
            nextVoucherNumber={nextVoucherNumber}
            initialVoucher={voucherModal.voucher ?? null}
            customer={selectedCustomer}
            customerRemainingDebt={remainingDebt}
            customerRemainingByCurrency={selectedLedger.remainingByCurrency}
            onCreateVoucher={onCreateVoucher}
            onReverseVoucher={onReverseVoucher}
            onClose={() => setVoucherModal(null)}
          />
        )}

        {previewSale && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[18px] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">تفاصيل عملية الآجل</h3>
                <button
                  type="button"
                  onClick={() => setPreviewSale(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-xs">
                <p className="font-extrabold text-slate-900 text-sm">
                  {previewSale.itemsSummary || previewSale.manualNote || 'مبيعات آجل'}
                </p>
                <p className="text-slate-500 font-semibold">
                  {formatArabicFullDate(previewSale.date)} ·{' '}
                  {formatArabicTime(previewSale.date)} ·{' '}
                  {getPaymentMethodLabel(previewSale.paymentMethod)}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 tabular-nums">
                  <div>
                    <span className="text-slate-500 block">الإجمالي</span>
                    <span className="font-extrabold text-slate-900">
                      {formatRiyal(previewSale.totalSelling)}{' '}
                      {getCurrencyUnit(previewSale.currency ?? 'YER')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">المدفوع وقتها</span>
                    <span className="font-extrabold text-[#1A7F4B]">
                      {formatRiyal(previewSale.paid)}{' '}
                      {getCurrencyUnit(previewSale.currency ?? 'YER')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">أُضيف للدين</span>
                    <span className="font-extrabold text-red-600">
                      {formatRiyal(previewSale.remaining)}{' '}
                      {getCurrencyUnit(previewSale.currency ?? 'YER')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="دور على زبون..."
            className="w-full min-h-[52px] pr-10 pl-3 rounded-[16px] bg-white border border-slate-200 text-sm sm:text-base font-semibold focus:outline-none focus:border-[#1A7F4B]"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="min-h-[52px] px-3 sm:px-4 rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform"
        >
          <UserPlus className="w-4 h-4 sm:w-5 sm:h-5" />
          <span>زبون جديد +</span>
        </button>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="bg-white rounded-[16px] p-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
          <p className="text-base font-bold text-slate-700">ما في زبائن مسجلين بعد</p>
          <p className="text-sm text-slate-500">
            اضغط على &quot;زبون جديد +&quot; لإضافة أول زبون
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map((customer) => {
            const ledger = getLedger(customer);
            return (
              <button
                key={customer.id}
                type="button"
                onClick={() => {
                  setDetailTab(isAccountantMode ? 'vouchers' : 'statement');
                  setSelectedId(customer.id);
                }}
                className="w-full bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3 text-right active:scale-[0.99] transition-transform"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#1A7F4B]/10 text-[#1A7F4B] font-extrabold text-lg flex items-center justify-center shrink-0">
                    {customer.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-slate-900 truncate">
                      {customer.name}
                    </p>
                    <p className="text-xs text-slate-500 font-semibold tabular-nums">
                      {customer.phone || 'بدون رقم'}
                    </p>
                  </div>
                </div>

                <div className="text-left shrink-0">
                  {ledger.hasRemainingDebt ? (
                    <>
                      <p className="text-sm sm:text-base font-extrabold text-red-600 tabular-nums">
                        {formatCurrencyTotals(ledger.remainingByCurrency)}
                      </p>
                      <span className="text-xs font-bold text-red-600/80">باقي عليه</span>
                    </>
                  ) : (
                    <p className="text-base font-extrabold text-[#1A7F4B]">مسدد</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreateCustomer}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">زبون جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-bold text-slate-700">اسم الزبون</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: علي الحيمي"
                className="w-full min-h-[50px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-base font-bold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-bold text-slate-700">
                رقم الجوال (للوتساب)
              </label>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="مثال: 777123456"
                className="w-full min-h-[50px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-base tabular-nums focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg"
            >
              حفظ الزبون
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

interface PaymentSheetProps {
  customer: Customer;
  remainingDebt?: number;
  payAmount: string;
  setPayAmount: (val: string) => void;
  payMethod: PaymentMethod;
  setPayMethod: (m: PaymentMethod) => void;
  payNote: string;
  setPayNote: (val: string) => void;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PaymentSheet: React.FC<PaymentSheetProps> = ({
  customer,
  remainingDebt,
  payAmount,
  setPayAmount,
  payMethod,
  setPayMethod,
  payNote,
  setPayNote,
  errorMessage,
  onClose,
  onSubmit,
}) => {
  const currencyUnit = getCurrencyUnit();
  const effectiveRemaining = Math.max(0, remainingDebt ?? customer.totalDebt);
  const numericAmount = Number(payAmount);
  const isOverPaying =
    Number.isFinite(numericAmount) && numericAmount > effectiveRemaining;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">سداد دين: {customer.name}</h3>
            <p className="text-xs font-bold text-red-600 tabular-nums">
              باقي عليه: {formatRiyal(effectiveRemaining)} {currencyUnit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-sm font-bold text-slate-700">كم دفع؟ ({currencyUnit})</label>
            {effectiveRemaining > 0 && (
              <button
                type="button"
                onClick={() => setPayAmount(String(effectiveRemaining))}
                className="text-xs font-extrabold text-[#1A7F4B] px-2.5 py-1 rounded-lg bg-emerald-50"
              >
                كامل الدين ({formatRiyal(effectiveRemaining)})
              </button>
            )}
          </div>
          <input
            type="number"
            inputMode="decimal"
            required
            min={0.01}
            step="any"
            max={effectiveRemaining > 0 ? effectiveRemaining : undefined}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            className={`w-full min-h-[54px] px-4 rounded-[16px] border bg-slate-50 text-2xl font-extrabold tabular-nums focus:outline-none ${
              isOverPaying
                ? 'border-red-500 focus:border-red-600 text-red-700'
                : 'border-slate-200 focus:border-[#1A7F4B]'
            }`}
          />
        </div>

        {(isOverPaying || errorMessage) && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-[14px] p-3 flex items-start gap-2 text-xs font-extrabold leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {errorMessage ||
                `تنبيه: المبلغ المدخل (${formatRiyal(numericAmount)} ${currencyUnit}) أكبر من باقي الدين (${formatRiyal(
                  effectiveRemaining
                )} ${currencyUnit}) — لا يمكن أن يصبح باقي عليه بالسالب.`}
            </span>
          </div>
        )}

        <div className="space-y-2">
          <label className="block text-sm font-bold text-slate-700">كيف دفع؟</label>
          <div className="grid grid-cols-2 gap-2">
            {PAYMENT_METHODS.map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPayMethod(pm.id)}
                className={`min-h-[48px] px-3 rounded-[14px] text-sm font-extrabold border ${
                  payMethod === pm.id
                    ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                    : 'bg-slate-50 text-slate-800 border-slate-200'
                }`}
              >
                {pm.label}
              </button>
            ))}
          </div>
        </div>

        {isWalletPayment(payMethod) && (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600">
              رقم الحوالة أو ملاحظة (اختياري)
            </label>
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="مثال: حوالة رقم 99120"
              className="w-full min-h-[48px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:border-[#1A7F4B]"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={effectiveRemaining <= 0 || isOverPaying}
          className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg disabled:opacity-50 disabled:cursor-not-allowed"
        >
          تأكيد السداد
        </button>
      </form>
    </div>
  );
};
