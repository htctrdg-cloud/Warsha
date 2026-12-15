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
} from 'lucide-react';
import {
  Customer,
  PaymentMethod,
  ReceiptVoucher,
  buildReceiptSmsUrl,
  buildReceiptVoucherShareText,
  buildReceiptWhatsAppUrl,
  formatArabicFullDate,
  formatArabicTime,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodLabel,
} from '../types';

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
}

export interface CreateVoucherResult {
  ok: boolean;
  error?: string;
  voucher?: ReceiptVoucher;
  remainingAfter?: number;
}

interface ReceiptVoucherModalProps {
  mode: 'create' | 'view';
  shopName: string;
  nextVoucherNumber: number;
  initialVoucher?: ReceiptVoucher | null;
  customer?: Customer | null;
  customerRemainingDebt?: number;
  defaultRepairId?: string | null;
  defaultReasonLabel?: string;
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
  defaultRepairId = null,
  defaultReasonLabel = 'سداد حساب',
  onCreateVoucher,
  onReverseVoucher,
  onClose,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [activeVoucher, setActiveVoucher] = useState<ReceiptVoucher | null>(
    mode === 'view' ? initialVoucher : null
  );
  const [remainingAfterSave, setRemainingAfterSave] = useState<number>(customerRemainingDebt);

  const [amountStr, setAmountStr] = useState<string>(
    customerRemainingDebt > 0 ? String(customerRemainingDebt) : ''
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

  const shareText = useMemo(() => {
    if (!activeVoucher) return '';
    return buildReceiptVoucherShareText({
      shopName,
      customerName: activeVoucher.customerName,
      amount: activeVoucher.amount,
      reasonLabel: activeVoucher.reasonLabel || 'سداد حساب',
      paymentDate: activeVoucher.paymentDate || activeVoucher.createdAt,
      remainingDebt: remainingAfterSave,
    });
  }, [activeVoucher, shopName, remainingAfterSave]);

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

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customer) {
      setErrorMsg('اختر الزبون أولاً');
      return;
    }
    const amt = Number(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('أدخل مبلغاً صحيحاً أكبر من صفر');
      return;
    }
    if (customerRemainingDebt <= 0) {
      setErrorMsg('هذا الزبون مسدد بالكامل ولا يوجد عليه رصيد متبقي');
      return;
    }
    if (amt > customerRemainingDebt) {
      setErrorMsg(
        `المبلغ المدخل (${formatRiyal(amt)} ${currencyUnit}) أكبر من المتبقي عليه (${formatRiyal(
          customerRemainingDebt
        )} ${currencyUnit}) — لا يسمح أن يصبح الرصيد بالسالب`
      );
      return;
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
    });

    if (!res.ok || !res.voucher) {
      setErrorMsg(res.error || 'تعذر حفظ سند القبض');
      return;
    }

    setActiveVoucher(res.voucher);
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

  const numericInput = Number(amountStr);
  const isOverPaying =
    !activeVoucher &&
    Number.isFinite(numericInput) &&
    numericInput > customerRemainingDebt;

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
                  className={`text-base font-extrabold tabular-nums mt-0.5 ${
                    customerRemainingDebt > 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                  }`}
                >
                  {formatRiyal(customerRemainingDebt)} {currencyUnit}
                </p>
                <p className="text-[11px] font-bold text-slate-500 tabular-nums">
                  رقم السند: #{nextVoucherNumber}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-extrabold text-slate-800">
                  المبلغ المدفوع ({currencyUnit}) *
                </label>
                {customerRemainingDebt > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setAmountStr(String(customerRemainingDebt));
                    }}
                    className="text-xs font-extrabold text-[#1A7F4B] px-2.5 py-1 rounded-lg bg-emerald-50"
                  >
                    كامل المتبقي ({formatRiyal(customerRemainingDebt)})
                  </button>
                )}
              </div>
              <input
                type="number"
                inputMode="decimal"
                required
                min={0.01}
                step="any"
                max={customerRemainingDebt > 0 ? customerRemainingDebt : undefined}
                value={amountStr}
                onChange={(e) => {
                  setErrorMsg(null);
                  setAmountStr(e.target.value);
                }}
                placeholder="0"
                className={`w-full min-h-[54px] px-4 rounded-[16px] border bg-slate-50 text-2xl font-extrabold tabular-nums focus:outline-none ${
                  isOverPaying
                    ? 'border-red-500 text-red-700'
                    : 'border-slate-200 focus:border-[#1A7F4B] text-slate-900'
                }`}
              />
            </div>

            {(isOverPaying || errorMsg) && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-[14px] p-3 flex items-start gap-2 text-xs font-extrabold leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {errorMsg ||
                    `تنبيه: المبلغ أكبر من المتبقي (${formatRiyal(
                      customerRemainingDebt
                    )} ${currencyUnit}) — لا يسمح أن يصبح باقي عليه بالسالب.`}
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
              disabled={customerRemainingDebt <= 0 || isOverPaying}
              className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base shadow-[0_4px_14px_rgba(26,127,75,0.22)] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              حفظ سند القبض (#{nextVoucherNumber})
            </button>
          </form>
        )}

        {/* Saved Voucher Summary + WhatsApp / SMS / Copy + Reversal Entry */}
        {activeVoucher && (
          <div className="space-y-4">
            {activeVoucher.isReversal ? (
              <div className="bg-red-50 border border-red-200 rounded-[16px] p-4 space-y-1.5">
                <p className="text-sm font-extrabold text-red-800">
                  قيد عكسي لإلغاء سند قبض رقم #{activeVoucher.reversesVoucherNumber}
                </p>
                <p className="text-xs font-semibold text-red-700">
                  المبلغ المعكوس: {formatRiyal(activeVoucher.amount)} {currencyUnit} · أُعيدت المديونية لحساب الزبون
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
                  تم حفظ سند القبض رقم #{activeVoucher.voucherNumber} وتحديث حساب الزبون وإقفال اليوم
                </p>
              </div>
            ) : null}

            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">رقم السند</span>
                <span className="font-extrabold text-slate-900 tabular-nums">
                  #{activeVoucher.voucherNumber}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">المبلغ</span>
                <span
                  className={`text-lg font-extrabold tabular-nums ${
                    activeVoucher.amount < 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                  }`}
                >
                  {formatRiyal(activeVoucher.amount)} {currencyUnit}
                </span>
              </div>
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
                    remainingAfterSave > 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                  }`}
                >
                  {formatRiyal(remainingAfterSave)} {currencyUnit}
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

            {/* Reversal Entry ("قيد عكسي") — NO delete button ever! */}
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
                      {formatRiyal(-Math.abs(activeVoucher.amount))} {currencyUnit} لإلغاء أثر السند رقم #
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
