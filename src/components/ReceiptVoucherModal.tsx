import React, { useMemo, useState } from 'react';
import {
  X,
  MessageCircle,
  MessageSquare,
  Copy,
  Check,
  RotateCcw,
  ReceiptText,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ArrowLeftRight,
} from 'lucide-react';
import {
  CURRENCIES,
  CurrencyCode,
  CurrencyTotals,
  Customer,
  PaymentMethod,
  ReceiptVoucher,
  buildReceiptSmsUrl,
  buildReceiptVoucherShareText,
  buildReceiptWhatsAppUrl,
  convertFromYer,
  convertToYer,
  formatArabicFullDate,
  formatArabicTime,
  formatCurrencyTotals,
  formatRiyal,
  getCurrencyUnit,
  getDefaultRateForCurrency,
  getPaymentMethodLabel,
} from '../types';
import { toAsciiDigits } from '../lib/smartPurchaseParser';

export interface CreateVoucherInput {
  customerId: string;
  customerName: string;
  customerPhone: string;
  repairId: string | null;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  reasonLabel: string;
  note: string;
  invoiceCurrency?: CurrencyCode;
  paidCurrency?: CurrencyCode;
  originalAmount?: number;
  exchangeRate?: number;
}

export interface CreateVoucherResult {
  ok: boolean;
  error?: string;
  voucher?: ReceiptVoucher;
  remainingAfter?: number;
  remainingByCurrencyAfter?: CurrencyTotals;
}

interface ReceiptVoucherModalProps {
  mode: 'create' | 'view';
  shopName: string;
  nextVoucherNumber: number;
  initialVoucher?: ReceiptVoucher | null;
  customer?: Customer | null;
  customerRemainingDebt?: number;
  customerRemainingByCurrency?: CurrencyTotals;
  defaultRepairId?: string | null;
  defaultReasonLabel?: string;
  defaultInvoiceCurrency?: CurrencyCode;
  defaultExchangeRate?: number;
  onCreateVoucher: (input: CreateVoucherInput) => CreateVoucherResult;
  onReverseVoucher: (voucherId: string) => {
    ok: boolean;
    error?: string;
    reversalVoucher?: ReceiptVoucher;
  };
  onClose: () => void;
}

const VOUCHER_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'cash', label: 'نقد' },
  { id: 'jeeb', label: 'جيب' },
  { id: 'onecash', label: 'ون كاش' },
  { id: 'kuraimi', label: 'الكريمي جوالي' },
  { id: 'bank', label: 'تحويل' },
];

export const ReceiptVoucherModal: React.FC<ReceiptVoucherModalProps> = ({
  mode,
  shopName,
  nextVoucherNumber,
  initialVoucher = null,
  customer = null,
  customerRemainingDebt = 0,
  customerRemainingByCurrency,
  defaultRepairId = null,
  defaultReasonLabel = 'سداد حساب',
  defaultInvoiceCurrency = 'YER',
  defaultExchangeRate,
  onCreateVoucher,
  onReverseVoucher,
  onClose,
}) => {
  const currencyUnit = getCurrencyUnit('YER');

  const effectiveRemainingByCurrency: CurrencyTotals = useMemo(() => {
    if (customerRemainingByCurrency) {
      return {
        YER: Math.max(0, Number(customerRemainingByCurrency.YER) || 0),
        SAR: Math.max(0, Number(customerRemainingByCurrency.SAR) || 0),
        USD: Math.max(0, Number(customerRemainingByCurrency.USD) || 0),
      };
    }
    return { YER: Math.max(0, customerRemainingDebt), SAR: 0, USD: 0 };
  }, [customerRemainingByCurrency, customerRemainingDebt]);

  const hasAnyRemainingDebt =
    effectiveRemainingByCurrency.YER > 0 ||
    effectiveRemainingByCurrency.SAR > 0 ||
    effectiveRemainingByCurrency.USD > 0;

  const initialCurrency: CurrencyCode = (() => {
    if (
      defaultInvoiceCurrency &&
      effectiveRemainingByCurrency[defaultInvoiceCurrency] > 0
    ) {
      return defaultInvoiceCurrency;
    }
    if (effectiveRemainingByCurrency.SAR > 0 && effectiveRemainingByCurrency.YER <= 0) {
      return 'SAR';
    }
    if (effectiveRemainingByCurrency.USD > 0 && effectiveRemainingByCurrency.YER <= 0) {
      return 'USD';
    }
    if (effectiveRemainingByCurrency.YER > 0) return 'YER';
    if (effectiveRemainingByCurrency.SAR > 0) return 'SAR';
    if (effectiveRemainingByCurrency.USD > 0) return 'USD';
    return defaultInvoiceCurrency ?? 'YER';
  })();

  const initialRate =
    initialCurrency !== 'YER'
      ? typeof defaultExchangeRate === 'number' && defaultExchangeRate > 0
        ? defaultExchangeRate
        : getDefaultRateForCurrency(initialCurrency)
      : getDefaultRateForCurrency('USD');

  const [activeVoucher, setActiveVoucher] = useState<ReceiptVoucher | null>(
    mode === 'view' ? initialVoucher : null
  );
  const [remainingAfterSave, setRemainingAfterSave] = useState<number>(customerRemainingDebt);
  const [remainingByCurrencyAfterSave, setRemainingByCurrencyAfterSave] =
    useState<CurrencyTotals>(effectiveRemainingByCurrency);

  const [invoiceCurrency, setInvoiceCurrency] = useState<CurrencyCode>(initialCurrency);
  const [paidCurrency, setPaidCurrency] = useState<CurrencyCode>('YER');
  const [exchangeRateStr, setExchangeRateStr] = useState<string>(String(initialRate));

  const [foreignAmountStr, setForeignAmountStr] = useState<string>(() => {
    if (initialCurrency !== 'YER') {
      const rem = effectiveRemainingByCurrency[initialCurrency];
      return rem > 0 ? String(rem) : '';
    }
    return '';
  });

  const [amountStr, setAmountStr] = useState<string>(() => {
    if (initialCurrency !== 'YER') {
      const rem = effectiveRemainingByCurrency[initialCurrency];
      return rem > 0 ? String(convertToYer(rem, initialCurrency, initialRate)) : '';
    }
    const remYer = effectiveRemainingByCurrency.YER;
    return remYer > 0 ? String(remYer) : '';
  });

  const [lastEditedField, setLastEditedField] = useState<'yer' | 'foreign'>(
    initialCurrency !== 'YER' ? 'foreign' : 'yer'
  );

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentDateInput, setPaymentDateInput] = useState<string>(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  const [reasonLabel, setReasonLabel] = useState<string>(defaultReasonLabel);
  const [note, setNote] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [confirmReverse, setConfirmReverse] = useState(false);
  const [reversalError, setReversalError] = useState<string | null>(null);

  // Active foreign currency involved in conversion (either invoice is foreign, or YER invoice paid in foreign cash)
  const conversionCurrency: CurrencyCode | null =
    invoiceCurrency !== 'YER'
      ? invoiceCurrency
      : paidCurrency !== 'YER'
        ? paidCurrency
        : null;

  const activeRateNum = Number(toAsciiDigits(exchangeRateStr));
  const validRate =
    conversionCurrency === null
      ? 1
      : Number.isFinite(activeRateNum) && activeRateNum > 0
        ? activeRateNum
        : 0;

  const handleSelectInvoiceCurrency = (nextCode: CurrencyCode) => {
    setErrorMsg(null);
    setInvoiceCurrency(nextCode);
    setPaidCurrency('YER');
    if (nextCode === 'YER') {
      setLastEditedField('yer');
      setForeignAmountStr('');
      const remYer = effectiveRemainingByCurrency.YER;
      setAmountStr(remYer > 0 ? String(remYer) : '');
      return;
    }
    const nextRate = getDefaultRateForCurrency(nextCode);
    setExchangeRateStr(String(nextRate));
    setLastEditedField('foreign');
    const remForeign = effectiveRemainingByCurrency[nextCode];
    if (remForeign > 0) {
      setForeignAmountStr(String(remForeign));
      setAmountStr(String(convertToYer(remForeign, nextCode, nextRate)));
    } else {
      setForeignAmountStr('');
      setAmountStr('');
    }
  };

  const handleSelectPaidCurrencyForYerInvoice = (nextPaid: CurrencyCode) => {
    setErrorMsg(null);
    setPaidCurrency(nextPaid);
    if (nextPaid === 'YER') {
      setForeignAmountStr('');
      setLastEditedField('yer');
      return;
    }
    const nextRate = getDefaultRateForCurrency(nextPaid);
    setExchangeRateStr(String(nextRate));
    const currentYer = Number(toAsciiDigits(amountStr));
    if (Number.isFinite(currentYer) && currentYer > 0) {
      setForeignAmountStr(String(convertFromYer(currentYer, nextPaid, nextRate)));
      setLastEditedField('yer');
    } else if (effectiveRemainingByCurrency.YER > 0) {
      setAmountStr(String(effectiveRemainingByCurrency.YER));
      setForeignAmountStr(
        String(convertFromYer(effectiveRemainingByCurrency.YER, nextPaid, nextRate))
      );
      setLastEditedField('yer');
    } else {
      setForeignAmountStr('');
    }
  };

  const handleExchangeRateChange = (rawVal: string) => {
    setErrorMsg(null);
    setExchangeRateStr(rawVal);
    if (!conversionCurrency) return;
    const nextRate = Number(toAsciiDigits(rawVal));
    if (!Number.isFinite(nextRate) || nextRate <= 0) return;

    if (lastEditedField === 'foreign') {
      const foreignVal = Number(toAsciiDigits(foreignAmountStr));
      if (Number.isFinite(foreignVal) && foreignVal > 0) {
        setAmountStr(String(convertToYer(foreignVal, conversionCurrency, nextRate)));
      }
    } else {
      const yerVal = Number(toAsciiDigits(amountStr));
      if (Number.isFinite(yerVal) && yerVal > 0) {
        setForeignAmountStr(String(convertFromYer(yerVal, conversionCurrency, nextRate)));
      }
    }
  };

  const handleForeignAmountChange = (rawVal: string) => {
    setErrorMsg(null);
    setLastEditedField('foreign');
    setForeignAmountStr(rawVal);
    if (!conversionCurrency) return;
    if (rawVal.trim() === '') {
      setAmountStr('');
      return;
    }
    const foreignVal = Number(toAsciiDigits(rawVal));
    const rate = validRate > 0 ? validRate : getDefaultRateForCurrency(conversionCurrency);
    if (Number.isFinite(foreignVal) && foreignVal >= 0 && rate > 0) {
      setAmountStr(String(convertToYer(foreignVal, conversionCurrency, rate)));
    }
  };

  const handleYerAmountChange = (rawVal: string) => {
    setErrorMsg(null);
    setLastEditedField('yer');
    setAmountStr(rawVal);
    if (!conversionCurrency) return;
    if (rawVal.trim() === '') {
      setForeignAmountStr('');
      return;
    }
    const yerVal = Number(toAsciiDigits(rawVal));
    const rate = validRate > 0 ? validRate : getDefaultRateForCurrency(conversionCurrency);
    if (Number.isFinite(yerVal) && yerVal >= 0 && rate > 0) {
      setForeignAmountStr(String(convertFromYer(yerVal, conversionCurrency, rate)));
    }
  };

  const remainingForSelectedInvoice = effectiveRemainingByCurrency[invoiceCurrency];

  const handleFillFullRemaining = () => {
    setErrorMsg(null);
    if (invoiceCurrency !== 'YER') {
      const remForeign = effectiveRemainingByCurrency[invoiceCurrency];
      const rate = validRate > 0 ? validRate : getDefaultRateForCurrency(invoiceCurrency);
      setLastEditedField('foreign');
      setForeignAmountStr(String(remForeign));
      setAmountStr(String(convertToYer(remForeign, invoiceCurrency, rate)));
      return;
    }
    const remYer = effectiveRemainingByCurrency.YER;
    setLastEditedField('yer');
    setAmountStr(String(remYer));
    if (paidCurrency !== 'YER') {
      const rate = validRate > 0 ? validRate : getDefaultRateForCurrency(paidCurrency);
      setForeignAmountStr(String(convertFromYer(remYer, paidCurrency, rate)));
    }
  };

  const shareText = useMemo(() => {
    if (!activeVoucher) return '';
    return buildReceiptVoucherShareText({
      shopName,
      customerName: activeVoucher.customerName,
      amount: activeVoucher.amount,
      reasonLabel: activeVoucher.reasonLabel || 'سداد حساب',
      paymentDate: activeVoucher.paymentDate || activeVoucher.createdAt,
      remainingDebt: remainingAfterSave,
      remainingByCurrency: remainingByCurrencyAfterSave,
      invoiceCurrency: activeVoucher.invoiceCurrency,
      paidCurrency: activeVoucher.paidCurrency,
      originalAmount: activeVoucher.originalAmount,
      exchangeRate: activeVoucher.exchangeRate,
    });
  }, [activeVoucher, shopName, remainingAfterSave, remainingByCurrencyAfterSave]);

  const handleCopyText = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors quietly
    }
  };

  const numericYerInput = Number(toAsciiDigits(amountStr));
  const numericForeignInput = Number(toAsciiDigits(foreignAmountStr));

  const isOverPaying = useMemo(() => {
    if (activeVoucher) return false;
    if (invoiceCurrency !== 'YER') {
      if (remainingForSelectedInvoice <= 0) return false;
      return (
        Number.isFinite(numericForeignInput) &&
        numericForeignInput > remainingForSelectedInvoice + 0.005
      );
    }
    if (remainingForSelectedInvoice <= 0) return false;
    return (
      Number.isFinite(numericYerInput) &&
      numericYerInput > remainingForSelectedInvoice + 0.01
    );
  }, [
    activeVoucher,
    invoiceCurrency,
    remainingForSelectedInvoice,
    numericForeignInput,
    numericYerInput,
  ]);

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customer) {
      setErrorMsg('اختر الزبون أولاً');
      return;
    }

    if (!hasAnyRemainingDebt) {
      setErrorMsg('هذا الزبون مسدد بالكامل ولا يوجد عليه رصيد متبقي');
      return;
    }

    if (remainingForSelectedInvoice <= 0) {
      setErrorMsg(
        `لا يوجد على الزبون رصيد متبقي بعملة (${getCurrencyUnit(
          invoiceCurrency
        )}). المتبقي عليه: ${formatCurrencyTotals(effectiveRemainingByCurrency)}`
      );
      return;
    }

    if (conversionCurrency && (!Number.isFinite(activeRateNum) || activeRateNum <= 0)) {
      setErrorMsg('أدخل سعر صرف صحيحاً أكبر من صفر قبل حفظ السند');
      return;
    }

    const amt = Number(toAsciiDigits(amountStr));
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('أدخل مبلغاً صحيحاً أكبر من صفر');
      return;
    }

    let originalForeignAmount: number | undefined;
    if (invoiceCurrency !== 'YER') {
      const foreignAmt =
        Number.isFinite(numericForeignInput) && numericForeignInput > 0
          ? numericForeignInput
          : convertFromYer(amt, invoiceCurrency, activeRateNum);
      if (!Number.isFinite(foreignAmt) || foreignAmt <= 0) {
        setErrorMsg(`أدخل المبلغ بـ (${getCurrencyUnit(invoiceCurrency)}) بشكل صحيح`);
        return;
      }
      if (foreignAmt > remainingForSelectedInvoice + 0.005) {
        setErrorMsg(
          `المبلغ المدخل (${formatRiyal(foreignAmt, invoiceCurrency)} ${getCurrencyUnit(
            invoiceCurrency
          )}) أكبر من المتبقي عليه (${formatRiyal(
            remainingForSelectedInvoice,
            invoiceCurrency
          )} ${getCurrencyUnit(invoiceCurrency)}) — لا يسمح بالرصيد السالب`
        );
        return;
      }
      originalForeignAmount = foreignAmt;
    } else {
      if (amt > remainingForSelectedInvoice + 0.01) {
        setErrorMsg(
          `المبلغ المدخل (${formatRiyal(amt, 'YER')} ${currencyUnit}) أكبر من المتبقي عليه (${formatRiyal(
            remainingForSelectedInvoice,
            'YER'
          )} ${currencyUnit}) — لا يسمح أن يصبح الرصيد بالسالب`
        );
        return;
      }
      if (paidCurrency !== 'YER') {
        originalForeignAmount =
          Number.isFinite(numericForeignInput) && numericForeignInput > 0
            ? numericForeignInput
            : convertFromYer(amt, paidCurrency, activeRateNum);
      }
    }

    const now = new Date();
    const chosenDate = paymentDateInput
      ? new Date(
          `${paymentDateInput}T${String(now.getHours()).padStart(2, '0')}:${String(
            now.getMinutes()
          ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        ).toISOString()
      : now.toISOString();

    const res = onCreateVoucher({
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      repairId: defaultRepairId,
      amount: amt,
      paymentMethod,
      paymentDate: chosenDate,
      reasonLabel: reasonLabel.trim() || 'سداد حساب',
      note: note.trim(),
      invoiceCurrency,
      paidCurrency: invoiceCurrency === 'YER' ? paidCurrency : paidCurrency,
      originalAmount: originalForeignAmount,
      exchangeRate: conversionCurrency ? activeRateNum : undefined,
    });

    if (!res.ok || !res.voucher) {
      setErrorMsg(res.error || 'تعذر حفظ سند القبض');
      return;
    }

    setActiveVoucher(res.voucher);
    if (res.remainingByCurrencyAfter) {
      setRemainingByCurrencyAfterSave(res.remainingByCurrencyAfter);
    } else {
      const nextByCur: CurrencyTotals = { ...effectiveRemainingByCurrency };
      if (invoiceCurrency !== 'YER' && originalForeignAmount) {
        nextByCur[invoiceCurrency] = Math.max(
          0,
          Math.round((nextByCur[invoiceCurrency] - originalForeignAmount) * 100) / 100
        );
      } else {
        nextByCur.YER = Math.max(0, Math.round((nextByCur.YER - amt) * 100) / 100);
      }
      setRemainingByCurrencyAfterSave(nextByCur);
    }
    setRemainingAfterSave(res.remainingAfter ?? Math.max(0, customerRemainingDebt - amt));
  };

  const handleExecuteReversal = () => {
    if (!activeVoucher) return;
    setReversalError(null);
    const res = onReverseVoucher(activeVoucher.id);
    if (!res.ok) {
      setReversalError(res.error || 'تعذر إنشاء القيد العكسي');
      return;
    }
    setActiveVoucher((prev) =>
      prev && res.reversalVoucher
        ? {
            ...prev,
            reversedByVoucherId: res.reversalVoucher.id,
            reversedByVoucherNumber: res.reversalVoucher.voucherNumber,
          }
        : prev
    );
    setConfirmReverse(false);
  };

  const activeConversionUnit = conversionCurrency
    ? getCurrencyUnit(conversionCurrency)
    : currencyUnit;

  const activeVoucherForeignCur: CurrencyCode | undefined =
    activeVoucher?.invoiceCurrency && activeVoucher.invoiceCurrency !== 'YER'
      ? activeVoucher.invoiceCurrency
      : activeVoucher?.paidCurrency && activeVoucher.paidCurrency !== 'YER'
        ? activeVoucher.paidCurrency
        : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
              <ReceiptText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold text-slate-900 truncate">
                {activeVoucher
                  ? activeVoucher.isReversal
                    ? `قيد عكسي رقم #${activeVoucher.voucherNumber}`
                    : `سند قبض رقم #${activeVoucher.voucherNumber}`
                  : 'سند قبض جديد'}
              </h3>
              <p className="text-xs font-bold text-slate-500">
                {activeVoucher
                  ? `${activeVoucher.customerName} · ${formatArabicFullDate(
                      activeVoucher.paymentDate
                    )}`
                  : `رقم السند التلقائي: #${nextVoucherNumber}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Create Form */}
        {!activeVoucher && customer && (
          <form onSubmit={handleSubmitCreate} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-3.5 grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="text-slate-500 font-bold">الزبون</p>
                <p className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                  {customer.name}
                </p>
                <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  {customer.phone || 'بدون رقم جوال'}
                </p>
              </div>
              <div className="text-left">
                <p className="text-slate-500 font-bold">باقي عليه حالياً</p>
                <p
                  className={`text-sm sm:text-base font-extrabold tabular-nums mt-0.5 ${
                    hasAnyRemainingDebt ? 'text-red-600' : 'text-[#1A7F4B]'
                  }`}
                >
                  {hasAnyRemainingDebt
                    ? formatCurrencyTotals(effectiveRemainingByCurrency, invoiceCurrency)
                    : 'مسدد (0)'}
                </p>
                <p className="text-[11px] font-bold text-slate-500 tabular-nums">
                  رقم السند: #{nextVoucherNumber}
                </p>
              </div>
            </div>

            {/* Exchange Rate & Currency Converter Card */}
            <div className="bg-emerald-50/55 border border-emerald-200 rounded-[16px] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <ArrowLeftRight className="w-4 h-4 text-[#1A7F4B]" />
                  <span>عملة الحساب ومحول سعر الصرف</span>
                </span>
                <span className="text-[11px] font-bold text-[#1A7F4B]">
                  قابل للتعديل قبل الحفظ
                </span>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-600">
                  الحساب المراد سداده:
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {CURRENCIES.map((c) => {
                    const active = invoiceCurrency === c.code;
                    const remVal = effectiveRemainingByCurrency[c.code];
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => handleSelectInvoiceCurrency(c.code)}
                        className={`min-h-[42px] px-1.5 py-1 rounded-[11px] text-xs font-extrabold border transition-colors flex flex-col items-center justify-center ${
                          active
                            ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>{c.buttonLabel}</span>
                        {remVal > 0 && (
                          <span
                            className={`text-[10px] font-bold tabular-nums ${
                              active ? 'text-white/90' : 'text-red-600'
                            }`}
                          >
                            {formatRiyal(remVal, c.code)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {invoiceCurrency === 'YER' && (
                <div className="space-y-1.5 pt-1">
                  <span className="block text-[11px] font-extrabold text-slate-700">
                    العملة المستلمة من الزبون:
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CURRENCIES.map((c) => {
                      const active = paidCurrency === c.code;
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => handleSelectPaidCurrencyForYerInvoice(c.code)}
                          className={`min-h-[38px] px-2 rounded-[10px] text-[11px] font-extrabold border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          دفع {c.buttonLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {conversionCurrency && (
                <div className="space-y-3 pt-1">
                  {/* Editable Exchange Rate */}
                  <div className="bg-white border border-emerald-200 rounded-[12px] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-slate-800">
                        سعر الصرف (1 {activeConversionUnit} = ريال يمني)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          handleExchangeRateChange(
                            String(getDefaultRateForCurrency(conversionCurrency))
                          )
                        }
                        className="text-[11px] font-extrabold text-[#1A7F4B]"
                      >
                        الافتراضي ({getDefaultRateForCurrency(conversionCurrency)})
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={exchangeRateStr}
                      onChange={(e) => handleExchangeRateChange(e.target.value)}
                      placeholder={String(getDefaultRateForCurrency(conversionCurrency))}
                      className="w-full min-h-[42px] px-3 rounded-[10px] border border-slate-200 bg-slate-50 text-base font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                    />
                  </div>

                  {/* Paid Currency Mode when Invoice is Foreign */}
                  {invoiceCurrency !== 'YER' && (
                    <div className="space-y-1">
                      <span className="block text-[11px] font-extrabold text-slate-700">
                        حالة الدفع المستلم:
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPaidCurrency('YER')}
                          className={`min-h-[38px] px-2 rounded-[10px] text-[11px] font-extrabold border transition-colors ${
                            paidCurrency === 'YER'
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          تم الدفع باليمني
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaidCurrency(invoiceCurrency)}
                          className={`min-h-[38px] px-2 rounded-[10px] text-[11px] font-extrabold border transition-colors ${
                            paidCurrency === invoiceCurrency
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          تم الدفع بـ {activeConversionUnit}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Foreign Amount Input */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-extrabold text-slate-800">
                        المبلغ بـ ({activeConversionUnit})
                      </label>
                      {invoiceCurrency !== 'YER' && remainingForSelectedInvoice > 0 && (
                        <button
                          type="button"
                          onClick={handleFillFullRemaining}
                          className="text-[11px] font-extrabold text-[#1A7F4B] px-2 py-0.5 rounded-lg bg-white border border-emerald-200"
                        >
                          كامل المتبقي ({formatRiyal(remainingForSelectedInvoice, invoiceCurrency)})
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={foreignAmountStr}
                      onChange={(e) => handleForeignAmountChange(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] px-3.5 rounded-[12px] border border-emerald-200 bg-white text-lg font-extrabold tabular-nums text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
                    />
                  </div>

                  {validRate > 0 && Number.isFinite(numericYerInput) && numericYerInput > 0 && (
                    <div className="bg-white/90 border border-emerald-200 rounded-[11px] px-3 py-2 text-[11px] font-extrabold text-slate-800 flex items-center justify-between gap-2">
                      <span>
                        {Number.isFinite(numericForeignInput) && numericForeignInput > 0
                          ? `${formatRiyal(numericForeignInput, conversionCurrency)} ${activeConversionUnit}`
                          : 'المبلغ'}{' '}
                        × {formatRiyal(validRate, 'YER')} ={' '}
                        <span className="text-[#1A7F4B] tabular-nums">
                          {formatRiyal(numericYerInput, 'YER')} {currencyUnit}
                        </span>
                      </span>
                      <span className="text-slate-500 shrink-0">يُثبّت عند الحفظ</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-extrabold text-slate-800">
                  {invoiceCurrency === 'YER'
                    ? `المبلغ المدفوع (${currencyUnit}) *`
                    : `المعادل باليمني (${currencyUnit}) *`}
                </label>
                {invoiceCurrency === 'YER' && remainingForSelectedInvoice > 0 && (
                  <button
                    type="button"
                    onClick={handleFillFullRemaining}
                    className="text-xs font-extrabold text-[#1A7F4B] px-2.5 py-1 rounded-lg bg-emerald-50"
                  >
                    كامل المتبقي ({formatRiyal(remainingForSelectedInvoice, 'YER')})
                  </button>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                required
                value={amountStr}
                onChange={(e) => handleYerAmountChange(e.target.value)}
                placeholder="0"
                className={`w-full min-h-[54px] px-4 rounded-[16px] border bg-slate-50 text-2xl font-extrabold tabular-nums focus:outline-none ${
                  isOverPaying
                    ? 'border-red-500 text-red-700'
                    : 'border-slate-200 focus:border-[#1A7F4B] text-slate-900'
                }`}
              />
            </div>

            {remainingForSelectedInvoice <= 0 && hasAnyRemainingDebt && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-[14px] p-3 text-xs font-extrabold">
                لا يوجد رصيد متبقي بعملة {getCurrencyUnit(invoiceCurrency)} — اختر العملة التي عليها دين من الأعلى.
              </div>
            )}

            {(isOverPaying || errorMsg) && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-[14px] p-3 flex items-start gap-2 text-xs font-extrabold leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {errorMsg ||
                    `تنبيه: المبلغ أكبر من المتبقي (${formatRiyal(
                      remainingForSelectedInvoice,
                      invoiceCurrency
                    )} ${getCurrencyUnit(invoiceCurrency)}) — لا يسمح أن يصبح باقي عليه بالسالب.`}
                </span>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-sm font-extrabold text-slate-800">طريقة الدفع</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {VOUCHER_METHODS.map((m) => {
                  const active = paymentMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`min-h-[46px] px-2 rounded-[12px] text-xs font-extrabold border transition-colors ${
                        active
                          ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">تاريخ الدفع</label>
                <input
                  type="date"
                  required
                  value={paymentDateInput}
                  onChange={(e) => setPaymentDateInput(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">مقابل</label>
                <input
                  type="text"
                  value={reasonLabel}
                  onChange={(e) => setReasonLabel(e.target.value)}
                  placeholder="مثال: إصلاح انفرتر / بضاعة"
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700">ملاحظة (اختياري)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: دفعة أولى من حساب التصليح"
                className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <button
              type="submit"
              disabled={!hasAnyRemainingDebt || remainingForSelectedInvoice <= 0 || isOverPaying}
              className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base shadow-[0_4px_14px_rgba(26,127,75,0.22)] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              حفظ وتثبيت سند القبض (#{nextVoucherNumber})
            </button>
          </form>
        )}

        {/* Saved Voucher Summary + Locked Notice + WhatsApp / SMS / Copy + Reversal Entry */}
        {activeVoucher && (
          <div className="space-y-4">
            {activeVoucher.isReversal ? (
              <div className="bg-red-50 border border-red-200 rounded-[16px] p-4 space-y-1.5">
                <p className="text-sm font-extrabold text-red-800">
                  قيد عكسي لإلغاء سند قبض رقم #{activeVoucher.reversesVoucherNumber}
                </p>
                <p className="text-xs font-semibold text-red-700">
                  المبلغ المعكوس: {formatRiyal(activeVoucher.amount, 'YER')} {currencyUnit} · أُعيدت المديونية لحساب الزبون
                </p>
              </div>
            ) : activeVoucher.reversedByVoucherNumber ? (
              <div className="bg-red-50 border border-red-200 rounded-[16px] p-4 space-y-1">
                <p className="text-sm font-extrabold text-red-800">
                  ملغي بقيد عكسي رقم {activeVoucher.reversedByVoucherNumber}
                </p>
                <p className="text-xs font-semibold text-red-700">
                  يبقى هذا السند ظاهراً في السجل المحاسبي ولا يمكن حذفه أو عكسه مرة أخرى.
                </p>
              </div>
            ) : mode === 'create' ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-3.5 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#1A7F4B] shrink-0" />
                <p className="text-xs sm:text-sm font-extrabold text-[#1A7F4B]">
                  تم حفظ سند القبض رقم #{activeVoucher.voucherNumber} وتثبيته نهائياً وتحديث حساب الزبون
                </p>
              </div>
            ) : null}

            {/* Immutable Lock Indicator */}
            <div className="bg-slate-100 border border-slate-200 rounded-[12px] px-3 py-2 flex items-center gap-2 text-xs font-extrabold text-slate-700">
              <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span>سند مثبّت بعد الحفظ — لا يمكن تعديل المبلغ أو العملة أو سعر الصرف</span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">رقم السند</span>
                <span className="font-extrabold text-slate-900 tabular-nums">
                  #{activeVoucher.voucherNumber}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">المبلغ المعتمد</span>
                <span
                  className={`text-lg font-extrabold tabular-nums ${
                    activeVoucher.amount < 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                  }`}
                >
                  {formatRiyal(activeVoucher.amount, 'YER')} {currencyUnit}
                </span>
              </div>
              {activeVoucherForeignCur &&
                typeof activeVoucher.originalAmount === 'number' &&
                activeVoucher.originalAmount !== 0 &&
                typeof activeVoucher.exchangeRate === 'number' &&
                activeVoucher.exchangeRate > 0 && (
                  <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-[10px] px-2.5 py-1.5">
                    <span className="text-[11px] font-bold text-slate-500 shrink-0">
                      التحويل المثبت
                    </span>
                    <span className="text-xs font-extrabold text-slate-800 tabular-nums text-left">
                      {formatRiyal(Math.abs(activeVoucher.originalAmount), activeVoucherForeignCur)}{' '}
                      {getCurrencyUnit(activeVoucherForeignCur)} ×{' '}
                      {formatRiyal(activeVoucher.exchangeRate, 'YER')} (
                      {activeVoucher.paidCurrency === 'YER'
                        ? 'دفع يمني'
                        : `دفع ${getCurrencyUnit(activeVoucherForeignCur)}`}
                      )
                    </span>
                  </div>
                )}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">طريقة الدفع</span>
                <span className="font-extrabold text-slate-800">
                  {getPaymentMethodLabel(activeVoucher.paymentMethod)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">التاريخ والوقت</span>
                <span className="text-xs font-bold text-slate-700">
                  {formatArabicFullDate(activeVoucher.paymentDate)} ·{' '}
                  {formatArabicTime(activeVoucher.createdAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-500 shrink-0">مقابل</span>
                <span className="font-bold text-slate-800 text-left">
                  {activeVoucher.reasonLabel || 'سداد حساب'}
                </span>
              </div>
              {activeVoucher.note && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-500 shrink-0">ملاحظة</span>
                  <span className="text-xs font-semibold text-slate-600 text-left">
                    {activeVoucher.note}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-xs font-bold text-slate-600">المتبقي على الزبون</span>
                <span
                  className={`font-extrabold tabular-nums ${
                    remainingByCurrencyAfterSave.YER > 0 ||
                    remainingByCurrencyAfterSave.SAR > 0 ||
                    remainingByCurrencyAfterSave.USD > 0
                      ? 'text-red-600'
                      : 'text-[#1A7F4B]'
                  }`}
                >
                  {formatCurrencyTotals(
                    remainingByCurrencyAfterSave,
                    activeVoucher.invoiceCurrency ?? 'YER'
                  )}
                </span>
              </div>
            </div>

            {/* Share Buttons for active positive receipt voucher */}
            {!activeVoucher.isReversal && !activeVoucher.reversedByVoucherNumber && (
              <div className="space-y-3">
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-[14px] p-3 text-xs font-semibold text-slate-800 whitespace-pre-line leading-relaxed">
                  {shareText}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <a
                    href={buildReceiptWhatsAppUrl(activeVoucher.customerPhone, shareText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-3 rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>إرسال واتساب</span>
                  </a>

                  <a
                    href={buildReceiptSmsUrl(activeVoucher.customerPhone, shareText)}
                    className="min-h-[48px] px-3 rounded-[14px] bg-slate-900 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>إرسال رسالة نصية SMS</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="min-h-[48px] px-3 rounded-[14px] bg-emerald-50 text-[#1A7F4B] border border-emerald-200 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    {copied ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                    <span>{copied ? 'تم النسخ' : 'نسخ نص السند'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Reversal Entry ("قيد عكسي") — NO delete or edit button ever! */}
            {!activeVoucher.isReversal && !activeVoucher.reversedByVoucherNumber && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                {reversalError && (
                  <p className="text-xs font-bold text-red-600">{reversalError}</p>
                )}

                {!confirmReverse ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReverse(true)}
                    className="w-full min-h-[46px] rounded-[14px] bg-red-50 border border-red-200 text-red-700 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>قيد عكسي</span>
                  </button>
                ) : (
                  <div className="bg-red-50 border border-red-200 rounded-[14px] p-3.5 space-y-3">
                    <p className="text-xs font-extrabold text-red-900 leading-relaxed">
                      هل أنت متأكد؟ سيتم إنشاء سند قيد عكسي جديد برقم #{nextVoucherNumber} وبمبلغ{' '}
                      {formatRiyal(-Math.abs(activeVoucher.amount), 'YER')} {currencyUnit} لإلغاء أثر السند رقم #
                      {activeVoucher.voucherNumber} مع بقاء السندين في السجل.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleExecuteReversal}
                        className="min-h-[44px] rounded-[12px] bg-red-600 text-white font-extrabold text-xs"
                      >
                        تأكيد القيد العكسي
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReverse(false)}
                        className="min-h-[44px] rounded-[12px] bg-white border border-slate-200 text-slate-700 font-extrabold text-xs"
                      >
                        تراجع
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[48px] rounded-[14px] bg-slate-100 text-slate-800 font-extrabold text-sm"
            >
              إغلاق
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
