import React, { useMemo, useState } from 'react';
import {
  Plus,
  Banknote,
  Smartphone,
  AlertTriangle,
  ShoppingBag,
  X,
  CheckCircle2,
  History,
  Search,
  PackagePlus,
  Ban,
  Check,
  ArrowRight,
  Lock,
  CalendarCheck2,
  Wrench,
  Wallet,
} from 'lucide-react';
import {
  Customer,
  CurrencyCode,
  CURRENCIES,
  Payment,
  Product,
  Purchase,
  RepairOrder,
  Sale,
  daysSince,
  formatArabicDate,
  formatArabicFullDate,
  formatArabicTime,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodShort,
  isWalletPayment,
  isWithinDays,
} from '../types';
import {
  ParsedPurchaseItem,
  normalizeArabicText,
  parsePurchaseNote,
  toAsciiDigits,
} from '../lib/smartPurchaseParser';
import { OpenDayContext } from '../lib/dayClosing';

export interface SavePurchasePayload {
  amount: number;
  note: string;
  existingAdjustments: { productId: string; name: string; quantity: number }[];
  newProducts: { name: string; quantity: number }[];
  ignoredItems: string[];
}

interface HomeScreenProps {
  isAccountantMode?: boolean;
  currency?: CurrencyCode;
  onChangeCurrency?: (currency: CurrencyCode) => void;
  sales: Sale[];
  customers: Customer[];
  products: Product[];
  purchases: Purchase[];
  openDayContext: OpenDayContext;
  closedDaysCount: number;
  openRepairsCount?: number;
  repairs?: RepairOrder[];
  onGoNewSale: () => void;
  onGoRepairs: () => void;
  onGoDebts: () => void;
  onGoProducts?: () => void;
  onGoHistory: () => void;
  onCloseDay: () => void;
  onAddPurchase: (payload: SavePurchasePayload) => void;
}

interface PurchaseConfirmationBanner {
  amount: number;
  adjustedLabels: string[];
  newProductNames: string[];
  ignoredItems: string[];
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  isAccountantMode = false,
  currency = 'YER',
  onChangeCurrency,
  sales,
  customers,
  products,
  purchases,
  openDayContext,
  closedDaysCount,
  openRepairsCount = 0,
  repairs = [],
  onGoNewSale,
  onGoRepairs,
  onGoDebts,
  onGoProducts,
  onGoHistory,
  onCloseDay,
  onAddPurchase,
}) => {
  const currencyUnit = getCurrencyUnit(currency);
  const [salesFilter, setSalesFilter] = useState<'all' | 'cash' | 'wallet'>('all');
  const [showCloseDayModal, setShowCloseDayModal] = useState(false);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purchaseTab, setPurchaseTab] = useState<'register' | 'history'>('register');

  // Form inputs (fresh per transaction, never remembers past item choices)
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [purchaseNote, setPurchaseNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Interactive offline confirmation wizard state
  const [purchaseStage, setPurchaseStage] = useState<'input' | 'confirm' | 'done'>('input');
  const [parsedAmount, setParsedAmount] = useState(0);
  const [parsedNote, setParsedNote] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedPurchaseItem[]>([]);
  const [currentItemIndex, setCurrentItemIndex] = useState(0);
  const [resolvedQty, setResolvedQty] = useState<number | null>(null);
  const [qtyInput, setQtyInput] = useState('');
  const [qtyError, setQtyError] = useState<string | null>(null);
  const [rejectedExactMatch, setRejectedExactMatch] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState('');

  const [pendingExisting, setPendingExisting] = useState<
    { productId: string; name: string; quantity: number }[]
  >([]);
  const [pendingNew, setPendingNew] = useState<{ name: string; quantity: number }[]>([]);
  const [pendingIgnored, setPendingIgnored] = useState<string[]>([]);

  const [lastSavedBanner, setLastSavedBanner] = useState<PurchaseConfirmationBanner | null>(null);

  const stats = useMemo(() => {
    const {
      openSales,
      openPayments,
      openVouchers,
      totalSales: soldToday,
      totalProfit: profitToday,
      totalPurchases: purchasedToday,
    } = openDayContext;

    const profitWeek = sales
      .filter((s) => isWithinDays(s.date, 7))
      .reduce((sum, s) => sum + s.totalProfit, 0);
    const profitMonth = sales
      .filter((s) => isWithinDays(s.date, 30))
      .reduce((sum, s) => sum + s.totalProfit, 0);

    const sumMethodOpen = (method: string) =>
      openSales
        .filter((s) => s.paymentMethod === method)
        .reduce((sum, s) => sum + s.paid, 0) +
      openPayments
        .filter((p) => p.paymentMethod === method)
        .reduce((sum, p) => sum + p.amount, 0) +
      openVouchers
        .filter((v) => v.paymentMethod === method)
        .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    const receivedCash = sumMethodOpen('cash');
    const receivedJeeb = sumMethodOpen('jeeb');
    const receivedOneCash = sumMethodOpen('onecash');
    const receivedKuraimi = sumMethodOpen('kuraimi');

    const debtors = customers.filter((c) => !c.isArchived && c.totalDebt > 0);
    const totalDebt = debtors.reduce((sum, c) => sum + c.totalDebt, 0);
    const lateDebtors = debtors.filter((c) => daysSince(c.lastPaymentDate) >= 7);

    const underRepairCount = repairs.filter((r) => r.status === 'under_repair').length;
    const readyRepairCount = repairs.filter((r) => r.status === 'ready').length;

    return {
      soldToday,
      profitToday,
      profitWeek,
      profitMonth,
      receivedCash,
      receivedJeeb,
      receivedOneCash,
      receivedKuraimi,
      totalDebt,
      debtorsCount: debtors.length,
      lateDebtors,
      purchasedToday,
      underRepairCount,
      readyRepairCount,
    };
  }, [sales, customers, openDayContext, repairs]);

  const filteredSales = useMemo(() => {
    const sorted = [...openDayContext.openSales].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    if (salesFilter === 'cash') {
      return sorted.filter((s) => s.paymentMethod === 'cash').slice(0, 15);
    }
    if (salesFilter === 'wallet') {
      return sorted.filter((s) => isWalletPayment(s.paymentMethod)).slice(0, 15);
    }
    return sorted.slice(0, 15);
  }, [openDayContext.openSales, salesFilter]);

  const sortedPurchases = useMemo(
    () =>
      [...purchases].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      ),
    [purchases]
  );

  const currentItem = parsedItems[currentItemIndex] ?? null;

  const extraSearchProducts = useMemo(() => {
    const q = normalizeArabicText(productSearchQuery);
    if (!q) return [];
    return products
      .filter((p) => normalizeArabicText(p.name).includes(q))
      .slice(0, 8);
  }, [products, productSearchQuery]);

  const resetPurchaseWizard = () => {
    setPurchaseAmount('');
    setPurchaseNote('');
    setFormError(null);
    setPurchaseStage('input');
    setParsedAmount(0);
    setParsedNote('');
    setParsedItems([]);
    setCurrentItemIndex(0);
    setResolvedQty(null);
    setQtyInput('');
    setQtyError(null);
    setRejectedExactMatch(false);
    setProductSearchQuery('');
    setPendingExisting([]);
    setPendingNew([]);
    setPendingIgnored([]);
  };

  const openPurchaseModal = (initialTab: 'register' | 'history' = 'register') => {
    resetPurchaseWizard();
    setPurchaseTab(initialTab);
    setShowPurchaseModal(true);
  };

  const closePurchaseModal = () => {
    setShowPurchaseModal(false);
    resetPurchaseWizard();
  };

  const finalizeAndSavePurchase = (
    amount: number,
    note: string,
    existingList: { productId: string; name: string; quantity: number }[],
    newList: { name: string; quantity: number }[],
    ignoredList: string[]
  ) => {
    onAddPurchase({
      amount,
      note,
      existingAdjustments: existingList,
      newProducts: newList,
      ignoredItems: ignoredList,
    });

    const banner: PurchaseConfirmationBanner = {
      amount,
      adjustedLabels: [
        ...existingList.map((e) => `${e.name} +${e.quantity}`),
        ...newList.map((n) => `${n.name} +${n.quantity}`),
      ],
      newProductNames: newList.map((n) => n.name),
      ignoredItems: ignoredList,
    };

    setLastSavedBanner(banner);
    setPurchaseStage('done');
  };

  const advanceToNextItem = (
    nextExisting: { productId: string; name: string; quantity: number }[],
    nextNew: { name: string; quantity: number }[],
    nextIgnored: string[]
  ) => {
    const nextIdx = currentItemIndex + 1;
    if (nextIdx >= parsedItems.length) {
      finalizeAndSavePurchase(parsedAmount, parsedNote, nextExisting, nextNew, nextIgnored);
      return;
    }

    const nextItem = parsedItems[nextIdx];
    setCurrentItemIndex(nextIdx);
    setResolvedQty(nextItem.quantity);
    setQtyInput('');
    setQtyError(null);
    setRejectedExactMatch(false);
    setProductSearchQuery('');
  };

  const handleStartPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const normalizedAmountStr = toAsciiDigits(purchaseAmount).replace(/[^\d.]/g, '');
    const num = Number(normalizedAmountStr);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError('أدخل مبلغ المشتريات الإجمالي بشكل صحيح');
      return;
    }

    const cleanNote = purchaseNote.trim();
    if (!cleanNote) {
      finalizeAndSavePurchase(num, '', [], [], []);
      return;
    }

    const extracted = parsePurchaseNote(cleanNote, products);
    if (extracted.length === 0) {
      finalizeAndSavePurchase(num, cleanNote, [], [], []);
      return;
    }

    setParsedAmount(num);
    setParsedNote(cleanNote);
    setParsedItems(extracted);
    setCurrentItemIndex(0);
    setResolvedQty(extracted[0].quantity);
    setQtyInput('');
    setQtyError(null);
    setRejectedExactMatch(false);
    setProductSearchQuery('');
    setPendingExisting([]);
    setPendingNew([]);
    setPendingIgnored([]);
    setPurchaseStage('confirm');
  };

  const handleConfirmMissingQuantity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = toAsciiDigits(qtyInput).replace(/[^\d.]/g, '');
    const qty = Number(cleaned);
    if (!Number.isFinite(qty) || qty <= 0) {
      setQtyError('أدخل كمية رقمية واضحة أكبر من صفر');
      return;
    }
    setQtyError(null);
    setResolvedQty(qty);
  };

  const handleSelectExistingProduct = (product: Product) => {
    if (!resolvedQty || resolvedQty <= 0) return;
    const nextExisting = [
      ...pendingExisting,
      { productId: product.id, name: product.name, quantity: resolvedQty },
    ];
    setPendingExisting(nextExisting);
    advanceToNextItem(nextExisting, pendingNew, pendingIgnored);
  };

  const handleSelectNewProduct = () => {
    if (!currentItem || !resolvedQty || resolvedQty <= 0) return;
    const nextNew = [...pendingNew, { name: currentItem.rawName, quantity: resolvedQty }];
    setPendingNew(nextNew);
    advanceToNextItem(pendingExisting, nextNew, pendingIgnored);
  };

  const handleIgnoreCurrentItem = () => {
    if (!currentItem) return;
    const nextIgnored = [...pendingIgnored, currentItem.rawName];
    setPendingIgnored(nextIgnored);
    advanceToNextItem(pendingExisting, pendingNew, nextIgnored);
  };

  return (
    <div className="space-y-4">
      {/* Currency Switcher Bar */}
      <div className="bg-white rounded-[16px] px-3.5 py-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] border border-slate-200/80 flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-600 shrink-0">العملة:</span>
        {!isAccountantMode && onChangeCurrency ? (
          <div className="grid grid-cols-3 gap-1.5 flex-1 max-w-[260px]">
            {CURRENCIES.map((cur) => {
              const active = currency === cur.code;
              return (
                <button
                  key={cur.code}
                  type="button"
                  onClick={() => onChangeCurrency(cur.code)}
                  className={`min-h-[34px] px-2 rounded-[10px] text-xs font-extrabold transition-colors ${
                    active
                      ? 'bg-[#1A7F4B] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cur.buttonLabel}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-xs font-extrabold text-[#1A7F4B] bg-emerald-50 px-3 py-1 rounded-[10px]">
            {currencyUnit}
          </span>
        )}
      </div>

      {/* Top Cards: بعت اليوم · ربحك اليوم · اشتريت اليوم · ديون (Accountant sees only ديون) */}
      <div
        className={`grid ${
          isAccountantMode ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'
        } gap-2.5 sm:gap-4`}
      >
        {!isAccountantMode && (
          <>
            <div className="bg-white rounded-[16px] p-3.5 sm:p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex flex-col justify-between">
              <span className="text-xs sm:text-sm font-bold text-slate-500">بعت اليوم</span>
              <div className="mt-2">
                <span className="text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums block truncate">
                  {formatRiyal(stats.soldToday)}
                </span>
                <span className="text-[11px] text-slate-500 font-semibold">{currencyUnit}</span>
              </div>
            </div>

            <div className="bg-[#1A7F4B] rounded-[16px] p-3.5 sm:p-4 shadow-[0_2px_12px_rgba(26,127,75,0.22)] text-white flex flex-col justify-between">
              <span className="text-xs sm:text-sm font-bold text-white/90">ربحك اليوم</span>
              <div className="mt-2">
                <span className="text-lg sm:text-2xl font-extrabold tabular-nums block truncate">
                  {formatRiyal(stats.profitToday)}
                </span>
                <span className="text-[11px] text-white/85 font-semibold">{currencyUnit}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openPurchaseModal('register')}
              className="bg-white rounded-[16px] p-3.5 sm:p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] border border-[#1A7F4B]/15 text-right flex flex-col justify-between active:scale-[0.98] transition-transform"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-bold text-slate-600">اشتريت اليوم</span>
                <ShoppingBag className="w-4 h-4 text-[#1A7F4B] shrink-0" />
              </div>
              <div className="mt-2">
                <span className="text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums block truncate">
                  {formatRiyal(stats.purchasedToday)}
                </span>
                <span className="text-[10.5px] sm:text-[11px] text-[#1A7F4B] font-bold leading-tight block">
                  اضغط لتسجيل مشتريات
                </span>
              </div>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onGoDebts}
          className="bg-white rounded-[16px] p-3.5 sm:p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] text-right flex flex-col justify-between active:scale-[0.98] transition-transform"
        >
          <span className="text-xs sm:text-sm font-bold text-slate-500">ديون</span>
          <div className="mt-2">
            <span className="text-lg sm:text-2xl font-extrabold text-red-600 tabular-nums block truncate">
              {formatRiyal(stats.totalDebt)}
            </span>
            <span className="text-[11px] text-red-600/80 font-bold">
              {stats.debtorsCount} زبائن
            </span>
          </div>
        </button>
      </div>

      {/* Post-save purchase confirmation banner */}
      {lastSavedBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-[#1A7F4B] shrink-0" />
              <p className="text-sm font-extrabold">
                تم حفظ المشتريات بمبلغ {formatRiyal(lastSavedBanner.amount)} {currencyUnit}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLastSavedBanner(null)}
              aria-label="إغلاق الرسالة"
              className="text-emerald-700 hover:text-emerald-900 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {lastSavedBanner.adjustedLabels.length > 0 && (
            <p className="text-xs sm:text-sm font-bold text-[#1A7F4B]">
              تم تعديل: {lastSavedBanner.adjustedLabels.join('، ')}
            </p>
          )}

          {lastSavedBanner.newProductNames.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white/80 rounded-xl p-2.5 border border-emerald-200">
              <p className="text-xs font-bold text-slate-700">
                قطع غيار جديدة ({lastSavedBanner.newProductNames.join('، ')}) — أضف سعر البيع والتكلفة لاحقاً
              </p>
              {onGoProducts && (
                <button
                  type="button"
                  onClick={onGoProducts}
                  className="text-xs font-extrabold text-[#1A7F4B] underline underline-offset-2"
                >
                  فتح قطع الغيار
                </button>
              )}
            </div>
          )}

          {lastSavedBanner.ignoredItems.length > 0 && (
            <p className="text-xs font-semibold text-slate-600">
              تم تجاهل: {lastSavedBanner.ignoredItems.join('، ')}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onGoRepairs}
        className="w-full h-[60px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg sm:text-xl flex items-center justify-center gap-2.5 shadow-[0_4px_14px_rgba(26,127,75,0.25)] active:scale-[0.98] transition-transform"
      >
        <Wrench className="w-6 h-6 shrink-0" />
        <span>+ استلام جهاز للتصليح</span>
        {openRepairsCount > 0 && (
          <span className="px-2.5 py-0.5 rounded-xl bg-white/20 text-white text-xs font-extrabold tabular-nums">
            {openRepairsCount}
          </span>
        )}
      </button>

      {(stats.underRepairCount > 0 || stats.readyRepairCount > 0) && (
        <button
          type="button"
          onClick={onGoRepairs}
          className="w-full bg-white border border-slate-200 rounded-[16px] px-4 py-3 flex items-center justify-between gap-3 text-right shadow-[0_2px_8px_rgba(0,0,0,0.03)] active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-extrabold text-slate-600">حالة الورشة:</span>
            <span className="text-xs font-extrabold text-amber-700 tabular-nums">
              تحت التصليح ({stats.underRepairCount})
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-xs font-extrabold text-[#1A7F4B] tabular-nums">
              جاهز للتسليم ({stats.readyRepairCount})
            </span>
          </div>
          <span className="text-xs font-extrabold text-[#1A7F4B] whitespace-nowrap shrink-0">
            فتح الورشة
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={onGoNewSale}
        className="w-full h-[54px] rounded-[16px] bg-white border-2 border-[#1A7F4B] text-[#1A7F4B] font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(26,127,75,0.08)] active:scale-[0.98] transition-transform"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
        <span>بيع قطعة غيار مباشرة</span>
      </button>

      {/* Manual Close Day & History Buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setShowCloseDayModal(true)}
          className="min-h-[48px] px-3 rounded-[14px] bg-white border border-slate-200 shadow-[0_2px_8px_rgba(0,0,0,0.03)] text-slate-900 font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <Lock className="w-4 h-4 text-[#1A7F4B] shrink-0" />
          <span>اقفال اليوم</span>
        </button>

        <button
          type="button"
          onClick={onGoHistory}
          className="min-h-[48px] px-3 rounded-[14px] bg-white border border-slate-200 shadow-[0_2px_8px_rgba(0,0,0,0.03)] text-slate-900 font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <CalendarCheck2 className="w-4 h-4 text-[#1A7F4B] shrink-0" />
          <span>السجل ({closedDaysCount})</span>
        </button>
      </div>

      {stats.lateDebtors.length > 0 && (
        <button
          type="button"
          onClick={onGoDebts}
          className="w-full bg-amber-50 border border-amber-200 rounded-[16px] p-4 flex items-center justify-between gap-3 text-right active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-amber-900">
                هذولا الزبائن المتأخرين عليك اليوم
              </p>
              <p className="text-xs text-amber-800 truncate">
                {stats.lateDebtors.map((d) => d.name).join(' · ')}
              </p>
            </div>
          </div>
          <span className="text-xs font-extrabold text-amber-900 whitespace-nowrap shrink-0">
            عرض الديون
          </span>
        </button>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">استلمت نقد</p>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
            {formatRiyal(stats.receivedCash)} <span className="text-xs font-semibold text-slate-500">{currencyUnit}</span>
          </p>
        </div>

        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">استلمت عبر جيب</p>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
            {formatRiyal(stats.receivedJeeb)} <span className="text-xs font-semibold text-slate-500">{currencyUnit}</span>
          </p>
        </div>

        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">استلمت عبر ون كاش</p>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
            {formatRiyal(stats.receivedOneCash)} <span className="text-xs font-semibold text-slate-500">{currencyUnit}</span>
          </p>
        </div>

        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">استلمت عبر الكريمي جوالي</p>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
            {formatRiyal(stats.receivedKuraimi)} <span className="text-xs font-semibold text-slate-500">{currencyUnit}</span>
          </p>
        </div>

        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <p className="text-xs font-bold text-slate-500">باقي ديون على الزبائن</p>
          <p className="text-lg font-extrabold text-red-600 tabular-nums mt-1">
            {formatRiyal(stats.totalDebt)} <span className="text-xs font-semibold text-red-600/80">{currencyUnit}</span>
          </p>
        </div>

        {!isAccountantMode && (
          <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
            <p className="text-xs font-bold text-slate-500">ربحك هذا الأسبوع</p>
            <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
              {formatRiyal(stats.profitWeek)} <span className="text-xs font-semibold text-[#1A7F4B]/80">{currencyUnit}</span>
            </p>
          </div>
        )}

        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-bold text-slate-500">رصيد الصندوق النقدي</p>
            <Wallet className="w-4 h-4 text-[#1A7F4B] shrink-0" />
          </div>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
            {formatRiyal(openDayContext.closingCashBalance)}{' '}
            <span className="text-xs font-semibold text-slate-500">{currencyUnit}</span>
          </p>
          <p className="text-[10.5px] font-semibold text-slate-500 tabular-nums mt-0.5">
            مرحّل من السابق: {formatRiyal(openDayContext.openingCashBalance)}
          </p>
        </div>

        {!isAccountantMode && (
          <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] col-span-2 lg:col-span-1">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-500">ربحك هذا الشهر</p>
                <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(stats.profitMonth)} <span className="text-xs font-semibold text-[#1A7F4B]/80">{currencyUnit}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => openPurchaseModal('history')}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-extrabold flex items-center gap-1.5 hover:bg-slate-200 whitespace-nowrap shrink-0"
              >
                <History className="w-4 h-4 text-[#1A7F4B]" />
                <span>سجل المشتريات</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-slate-900">آخر المبيعات</h2>
          <div className="flex items-center gap-1 bg-white p-1 rounded-[12px] shadow-xs">
            <button
              type="button"
              onClick={() => setSalesFilter('all')}
              className={`min-h-[38px] px-3 rounded-[10px] text-xs font-bold whitespace-nowrap transition-colors ${
                salesFilter === 'all'
                  ? 'bg-[#1A7F4B] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setSalesFilter('cash')}
              className={`min-h-[38px] px-3 rounded-[10px] text-xs font-bold whitespace-nowrap transition-colors ${
                salesFilter === 'cash'
                  ? 'bg-[#1A7F4B] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              الكاش فقط
            </button>
            <button
              type="button"
              onClick={() => setSalesFilter('wallet')}
              className={`min-h-[38px] px-3 rounded-[10px] text-xs font-bold whitespace-nowrap transition-colors ${
                salesFilter === 'wallet'
                  ? 'bg-[#1A7F4B] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              المحفظة فقط
            </button>
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="bg-white rounded-[16px] p-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
            <p className="text-base font-bold text-slate-700">ما في مبيعات قطع مسجلة بعد</p>
            <p className="text-sm text-slate-500">اضغط على &quot;استلام جهاز&quot; أو &quot;بيع قطعة غيار مباشرة&quot;</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredSales.map((sale) => {
              const isWallet = isWalletPayment(sale.paymentMethod);
              return (
                <div
                  key={sale.id}
                  className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        isWallet
                          ? 'bg-emerald-50 text-[#1A7F4B]'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isWallet ? (
                        <Smartphone className="w-5 h-5" />
                      ) : (
                        <Banknote className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-extrabold text-slate-900 truncate">
                        {sale.itemsSummary || sale.manualNote || 'بيعة عامة'}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
                        <span className="truncate">{sale.customerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {getPaymentMethodShort(sale.paymentMethod)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">{formatArabicTime(sale.date)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-left shrink-0">
                    <p className="text-base font-extrabold text-slate-900 tabular-nums">
                      {formatRiyal(sale.totalSelling)} {currencyUnit}
                    </p>
                    {sale.remaining > 0 ? (
                      <p className="text-xs font-bold text-red-600 tabular-nums">
                        باقي عليه {formatRiyal(sale.remaining)}
                      </p>
                    ) : !isAccountantMode ? (
                      <p className="text-xs font-bold text-[#1A7F4B] tabular-nums">
                        ربحت {formatRiyal(sale.totalProfit)}
                      </p>
                    ) : (
                      <p className="text-xs font-bold text-[#1A7F4B]">مدفوع</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Smart Offline Purchases Modal */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#1A7F4B]" />
                <h3 className="text-lg font-extrabold text-slate-900">اشتريت قطع غيار اليوم</h3>
              </div>
              <button
                type="button"
                onClick={closePurchaseModal}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Tabs: Register vs History */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-[14px]">
              <button
                type="button"
                onClick={() => setPurchaseTab('register')}
                className={`min-h-[40px] rounded-[10px] text-xs font-extrabold transition-colors ${
                  purchaseTab === 'register'
                    ? 'bg-white text-[#1A7F4B] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                تسجيل مشتريات
              </button>
              <button
                type="button"
                onClick={() => setPurchaseTab('history')}
                className={`min-h-[40px] rounded-[10px] text-xs font-extrabold transition-colors ${
                  purchaseTab === 'history'
                    ? 'bg-white text-[#1A7F4B] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                سجل المشتريات ({purchases.length})
              </button>
            </div>

            {purchaseTab === 'register' && (
              <>
                {purchaseStage === 'input' && (
                  <form onSubmit={handleStartPurchase} className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-sm font-bold text-slate-700">
                        المبلغ الإجمالي ({currencyUnit}) *
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={purchaseAmount}
                        onChange={(e) => setPurchaseAmount(e.target.value)}
                        placeholder="مثال: 25000"
                        className="w-full min-h-[52px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-xl font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-sm font-bold text-slate-700">
                        الملاحظة (أسماء القطع والكميات)
                      </label>
                      <textarea
                        rows={3}
                        value={purchaseNote}
                        onChange={(e) => setPurchaseNote(e.target.value)}
                        placeholder="مثال: موسفيت 20، مكثف 30، فيوز 50"
                        className="w-full p-3.5 rounded-[16px] border border-slate-200 bg-slate-50 text-base font-semibold focus:outline-none focus:border-[#1A7F4B]"
                      />
                      <p className="text-[11px] font-semibold text-slate-500">
                        اكتب اسم القطعة والكمية (مثلاً: موسفيت 20، فيوز 50). لن تتعدل كميات &quot;قطع الغيار&quot; إلا بعد تأكيدك لكل قطعة.
                      </p>
                    </div>

                    {formError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3.5 py-2.5 text-xs font-bold">
                        {formError}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg active:scale-[0.98] transition-transform"
                    >
                      {purchaseNote.trim() ? 'مراجعة وتأكيد القطع' : 'حفظ المشتريات'}
                    </button>
                  </form>
                )}

                {purchaseStage === 'confirm' && currentItem && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                      <span>
                        قطعة {currentItemIndex + 1} من {parsedItems.length}
                      </span>
                      <span>المبلغ: {formatRiyal(parsedAmount)} {currencyUnit}</span>
                    </div>

                    <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                      <p className="text-[11px] font-bold text-slate-500">المكتوب في الملاحظة:</p>
                      <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                        {currentItem.rawText}
                      </p>
                    </div>

                    {/* Step 1: Missing Quantity Question */}
                    {resolvedQty === null ? (
                      <form onSubmit={handleConfirmMissingQuantity} className="space-y-3">
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1">
                          <p className="text-sm font-extrabold text-amber-950">
                            لم تذكر كمية واضحة لـ &quot;{currentItem.rawName}&quot;
                          </p>
                          <p className="text-xs font-semibold text-amber-800">
                            كم الكمية المشتراة؟ (اكتب الرقم لتأكيده قبل المتابعة)
                          </p>
                        </div>

                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          value={qtyInput}
                          onChange={(e) => setQtyInput(e.target.value)}
                          placeholder="أدخل الكمية (مثال: 20)"
                          className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                        />

                        {qtyError && (
                          <p className="text-xs font-bold text-red-600">{qtyError}</p>
                        )}

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="submit"
                            className="min-h-[48px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm active:scale-[0.98]"
                          >
                            تأكيد الكمية
                          </button>
                          <button
                            type="button"
                            onClick={handleIgnoreCurrentItem}
                            className="min-h-[48px] rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-sm flex items-center justify-center gap-1.5"
                          >
                            <Ban className="w-4 h-4" />
                            <span>تجاهل</span>
                          </button>
                        </div>
                      </form>
                    ) : currentItem.exactMatch && !rejectedExactMatch ? (
                      /* Step 2A: Exact 100% Match — Always Ask Fresh Confirmation */
                      <div className="space-y-3.5">
                        <div className="bg-white border-2 border-[#1A7F4B]/30 rounded-[16px] p-4 space-y-2">
                          <p className="text-sm font-extrabold text-slate-900">
                            هل تقصد هذه القطعة؟
                          </p>
                          <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl p-3">
                            <div>
                              <p className="text-base font-extrabold text-slate-900">
                                {currentItem.exactMatch.name}
                              </p>
                              <p className="text-xs font-semibold text-slate-500">
                                المتوفر حالياً: {currentItem.exactMatch.stock ?? 0}{' '}
                                {currentItem.exactMatch.unit}
                              </p>
                            </div>
                            <span className="px-3 py-1 rounded-xl bg-emerald-100 text-[#1A7F4B] text-sm font-extrabold tabular-nums">
                              +{resolvedQty}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleSelectExistingProduct(currentItem.exactMatch!)}
                            className="min-h-[50px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                          >
                            <Check className="w-4 h-4" />
                            <span>نعم، عدّل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRejectedExactMatch(true)}
                            className="min-h-[50px] rounded-[14px] bg-slate-100 text-slate-800 font-extrabold text-sm active:scale-[0.98]"
                          >
                            لا، اختر قطعة أخرى
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Step 2B: Fuzzy / Unknown Item — Top 3 Suggestions + Search + New Product + Ignore */
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-extrabold text-slate-900">
                            لم أتعرف على &quot;{currentItem.rawName}&quot;، هل تقصد:
                          </p>
                          <span className="px-2.5 py-1 rounded-xl bg-emerald-100 text-[#1A7F4B] text-xs font-extrabold tabular-nums shrink-0">
                            +{resolvedQty}
                          </span>
                        </div>

                        {currentItem.suggestions.length > 0 ? (
                          <div className="space-y-2">
                            {currentItem.suggestions.slice(0, 3).map((sug) => (
                              <button
                                key={sug.id}
                                type="button"
                                onClick={() => handleSelectExistingProduct(sug)}
                                className="w-full min-h-[50px] px-3.5 py-2.5 rounded-[14px] border border-slate-200 bg-slate-50 hover:border-[#1A7F4B] hover:bg-emerald-50/40 flex items-center justify-between gap-2 text-right transition-colors"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-extrabold text-slate-900 truncate">
                                    {sug.name}
                                  </p>
                                  <p className="text-[11px] font-semibold text-slate-500">
                                    المتوفر: {sug.stock ?? 0} {sug.unit}
                                  </p>
                                </div>
                                <span className="text-xs font-extrabold text-[#1A7F4B] whitespace-nowrap">
                                  اختر وزد +{resolvedQty}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs font-semibold text-slate-500 bg-slate-50 rounded-xl p-3">
                            لا توجد قطع مسجلة في &quot;قطع الغيار&quot; للمطابقة بعد.
                          </p>
                        )}

                        {products.length > 3 && (
                          <div className="space-y-1.5 pt-1">
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={productSearchQuery}
                                onChange={(e) => setProductSearchQuery(e.target.value)}
                                placeholder="أو ابحث باسم آخر في قطع الغيار..."
                                className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-[#1A7F4B]"
                              />
                            </div>
                            {extraSearchProducts.length > 0 && (
                              <div className="max-h-36 overflow-y-auto space-y-1 border border-slate-200 rounded-xl p-1.5 bg-slate-50">
                                {extraSearchProducts.map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => handleSelectExistingProduct(p)}
                                    className="w-full px-3 py-2 rounded-lg hover:bg-white flex items-center justify-between text-right text-xs font-bold text-slate-800"
                                  >
                                    <span className="truncate">{p.name}</span>
                                    <span className="text-[#1A7F4B] shrink-0">
                                      +{resolvedQty}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={handleSelectNewProduct}
                            className="min-h-[48px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                          >
                            <PackagePlus className="w-4 h-4" />
                            <span>قطعة جديدة</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleIgnoreCurrentItem}
                            className="min-h-[48px] rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
                          >
                            <Ban className="w-4 h-4" />
                            <span>تجاهل</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setPurchaseStage('input')}
                      className="text-xs font-bold text-slate-500 flex items-center gap-1 hover:text-slate-800"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>تعديل المبلغ أو الملاحظة</span>
                    </button>
                  </div>
                )}

                {purchaseStage === 'done' && lastSavedBanner && (
                  <div className="space-y-4">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-[#1A7F4B]">
                        <CheckCircle2 className="w-6 h-6 shrink-0" />
                        <p className="text-base font-extrabold text-slate-900">
                          تم حفظ المشتريات ({formatRiyal(lastSavedBanner.amount)} {currencyUnit})
                        </p>
                      </div>

                      {lastSavedBanner.adjustedLabels.length > 0 ? (
                        <p className="text-sm font-extrabold text-[#1A7F4B]">
                          تم تعديل: {lastSavedBanner.adjustedLabels.join('، ')}
                        </p>
                      ) : (
                        <p className="text-xs font-semibold text-slate-600">
                          تم تسجيل مبلغ المشتريات دون تعديل كميات القطع.
                        </p>
                      )}

                      {lastSavedBanner.newProductNames.length > 0 && (
                        <div className="bg-white rounded-xl p-3 border border-emerald-200 space-y-1.5">
                          <p className="text-xs font-bold text-slate-800">
                            تمت إضافة قطع غيار جديدة ({lastSavedBanner.newProductNames.join('، ')}) إلى &quot;قطع الغيار&quot;.
                          </p>
                          <p className="text-[11px] font-semibold text-amber-700">
                            تذكير: أضف سعر البيع والتكلفة لهذه القطع لاحقاً من شاشة &quot;قطع الغيار&quot;.
                          </p>
                          {onGoProducts && (
                            <button
                              type="button"
                              onClick={() => {
                                closePurchaseModal();
                                onGoProducts();
                              }}
                              className="text-xs font-extrabold text-[#1A7F4B] underline underline-offset-2"
                            >
                              الذهاب إلى قطع الغيار الآن
                            </button>
                          )}
                        </div>
                      )}

                      {lastSavedBanner.ignoredItems.length > 0 && (
                        <p className="text-xs font-bold text-slate-600">
                          قطع تم تجاهلها: {lastSavedBanner.ignoredItems.join('، ')}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={resetPurchaseWizard}
                        className="min-h-[48px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm"
                      >
                        مشتريات جديدة
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchaseTab('history')}
                        className="min-h-[48px] rounded-[14px] bg-slate-100 text-slate-800 font-extrabold text-sm"
                      >
                        سجل المشتريات
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {purchaseTab === 'history' && (
              <div className="space-y-3">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">إجمالي مشتريات اليوم</span>
                  <span className="text-base font-extrabold text-[#1A7F4B] tabular-nums">
                    {formatRiyal(stats.purchasedToday)} {currencyUnit}
                  </span>
                </div>

                {sortedPurchases.length === 0 ? (
                  <div className="bg-slate-50 rounded-2xl p-6 text-center space-y-1.5">
                    <p className="text-sm font-bold text-slate-700">لا توجد مشتريات مسجلة بعد</p>
                    <p className="text-xs text-slate-500">
                      سجل مشترياتك اليومية من تبويب &quot;تسجيل مشتريات&quot;
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-0.5">
                    {sortedPurchases.map((p) => (
                      <div
                        key={p.id}
                        className="bg-slate-50 border border-slate-200 rounded-[14px] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-base font-extrabold text-slate-900 tabular-nums">
                            {formatRiyal(p.amount)} {currencyUnit}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500">
                            {formatArabicDate(p.date)} · {formatArabicTime(p.date)}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-slate-700">
                          <span className="text-slate-500">الملاحظة: </span>
                          {p.note || 'بدون ملاحظة'}
                        </p>

                        {p.adjustedItems && p.adjustedItems.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {p.adjustedItems.map((adj, idx) => (
                              <span
                                key={`${p.id}_adj_${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-[#1A7F4B] text-[11px] font-extrabold"
                              >
                                {adj.name} +{adj.quantity}
                                {adj.isNew ? ' (جديد)' : ''}
                              </span>
                            ))}
                          </div>
                        )}

                        {p.ignoredItems && p.ignoredItems.length > 0 && (
                          <p className="text-[11px] font-semibold text-slate-500">
                            تم تجاهل: {p.ignoredItems.join('، ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual Close Day Summary Modal */}
      {showCloseDayModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-[#1A7F4B]" />
                <h3 className="text-lg font-extrabold text-slate-900">ملخص إقفال اليوم</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseDayModal(false)}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <p className="text-xs font-bold text-slate-500">
              تاريخ اليوم: {formatArabicFullDate(openDayContext.openDayDate)}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              {!isAccountantMode && (
                <>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs font-bold text-slate-500">إجمالي البيع</p>
                    <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatRiyal(openDayContext.totalSales)}{' '}
                      <span className="text-xs font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                    <p className="text-xs font-bold text-[#1A7F4B]">إجمالي الربح</p>
                    <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                      {formatRiyal(openDayContext.totalProfit)}{' '}
                      <span className="text-xs font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs font-bold text-slate-500">إجمالي المشتريات</p>
                    <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatRiyal(openDayContext.totalPurchases)}{' '}
                      <span className="text-xs font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                </>
              )}
              <div
                className={`bg-slate-50 border border-slate-200 rounded-2xl p-3.5 ${
                  isAccountantMode ? 'col-span-2' : ''
                }`}
              >
                <p className="text-xs font-bold text-slate-500">عدد عمليات البيع</p>
                <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                  {openDayContext.salesCount} عملية
                </p>
              </div>
              <div className="col-span-2 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#1A7F4B]">حصلت ديون اليوم</p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {openDayContext.paymentsCount} دفعة وسند قبض
                  </p>
                </div>
                <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums">
                  {formatRiyal(openDayContext.totalDebtCollected)}{' '}
                  <span className="text-xs font-semibold">{currencyUnit}</span>
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-slate-500">رصيد الصندوق الافتتاحي</p>
                <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1">
                  {formatRiyal(openDayContext.openingCashBalance)}{' '}
                  <span className="text-[11px] font-semibold">{currencyUnit}</span>
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-[#1A7F4B]">رصيد الصندوق المرحّل</p>
                <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(openDayContext.closingCashBalance)}{' '}
                  <span className="text-[11px] font-semibold">{currencyUnit}</span>
                </p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-bold text-amber-900 leading-relaxed">
              عند الإقفال سيُحفظ اليوم في السجل بتاريخه، وتُحفظ نسخة احتياطية (باك أب) تلقائياً في جهازك، ويُرحّل رصيد الصندوق لليوم التالي، وتبدأ كروت اليوم من صفر، وتبقى كميات &quot;قطع الغيار&quot; وأجهزة التصليح المفتوحة كما هي.
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onCloseDay();
                  setShowCloseDayModal(false);
                }}
                className="min-h-[52px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm active:scale-[0.98]"
              >
                نعم، اقفل واحفظ
              </button>
              <button
                type="button"
                onClick={() => setShowCloseDayModal(false)}
                className="min-h-[52px] rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-sm"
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
