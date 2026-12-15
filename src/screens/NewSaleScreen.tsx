import React, { useMemo, useState } from 'react';
import {
  Plus,
  Minus,
  Trash2,
  Search,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Ban,
} from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  PAYMENT_METHODS,
  PaymentMethod,
  Product,
  Sale,
  SaleItem,
  formatCurrencyTotals,
  formatRiyal,
  getCurrencyUnit,
  isWalletPayment,
} from '../types';
import { CurrencyRatePicker } from '../components/CurrencyRatePicker';
import { CustomerDebtSummary } from '../lib/debtLedger';
import { makeSafeId } from '../services/shopStore';
import { toAsciiDigits } from '../lib/smartPurchaseParser';

interface NewSaleScreenProps {
  isAccountantMode?: boolean;
  products: Product[];
  customers: Customer[];
  debtLedgers?: Map<string, CustomerDebtSummary>;
  onSaveSale: (sale: Sale) => void;
  onAddCustomer: (name: string, phone: string) => Customer;
}

const QUICK_ITEMS = ['فيوز', 'موسفيت', 'مكثف', 'ريليه', 'تيب', 'قصدير'];

export const NewSaleScreen: React.FC<NewSaleScreenProps> = ({
  isAccountantMode = false,
  products,
  customers,
  debtLedgers,
  onSaveSale,
  onAddCustomer,
}) => {
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('cash_anon');
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');

  const [productQuery, setProductQuery] = useState('');
  const [items, setItems] = useState<SaleItem[]>([]);
  const [manualNote, setManualNote] = useState('');

  const [customSellingStr, setCustomSellingStr] = useState<string>('');
  const [isSellingEdited, setIsSellingEdited] = useState(false);

  const [paidStr, setPaidStr] = useState<string>('');
  const [isPaidEdited, setIsPaidEdited] = useState(false);

  const [saleCurrency, setSaleCurrency] = useState<CurrencyCode>('YER');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [transferNote, setTransferNote] = useState('');

  const [debtWarningModal, setDebtWarningModal] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.isArchived),
    [customers]
  );

  const selectedCustomer = useMemo(
    () => activeCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [activeCustomers, selectedCustomerId]
  );

  const searchMatches = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    return products
      .filter((p) => p.name.includes(q))
      .slice(0, 8);
  }, [products, productQuery]);

  const computedTotalCost = useMemo(
    () => items.reduce((sum, item) => sum + item.totalCost, 0),
    [items]
  );

  const computedTotalSelling = useMemo(
    () => items.reduce((sum, item) => sum + item.totalSelling, 0),
    [items]
  );

  const effectiveSelling =
    !isAccountantMode && isSellingEdited
      ? Math.max(0, Number(toAsciiDigits(customSellingStr)) || 0)
      : computedTotalSelling;

  const effectivePaid = isPaidEdited
    ? Math.max(0, Number(toAsciiDigits(paidStr)) || 0)
    : effectiveSelling;

  const remaining = Math.max(0, effectiveSelling - effectivePaid);
  const profit = effectiveSelling - computedTotalCost;
  const isFullDebt = effectiveSelling > 0 && effectivePaid === 0;
  const saleUnit = getCurrencyUnit(saleCurrency);

  const addProductToCart = (product: Product) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (isAccountantMode) {
      if (product.sellingPrice === null) {
        setErrorMessage('هذه القطعة غير مسعرة — لا يمكن بيعها أو تعديل سعرها في وضع المحاسب');
        return;
      }
      const pCur = product.priceCurrency ?? 'YER';
      if (items.length > 0 && pCur !== saleCurrency) {
        setErrorMessage('لا يمكن خلط عملات مختلفة في نفس الفاتورة في وضع المحاسب');
        return;
      }
    }
    const unitCost = product.costPrice ?? 0;
    const unitSell = product.sellingPrice ?? 0;
    if (items.length === 0 && product.priceCurrency) {
      setSaleCurrency(product.priceCurrency);
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) => {
          if (i.productId !== product.id) return i;
          const nextQty = i.quantity + 1;
          return {
            ...i,
            quantity: nextQty,
            totalCost: nextQty * i.costPrice,
            totalSelling: nextQty * i.sellingPrice,
            profit: nextQty * (i.sellingPrice - i.costPrice),
          };
        });
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          quantity: 1,
          costPrice: unitCost,
          sellingPrice: unitSell,
          totalCost: unitCost,
          totalSelling: unitSell,
          profit: unitSell - unitCost,
        },
      ];
    });
    setProductQuery('');
  };

  const handleQuickItem = (keyword: string) => {
    const candidates = products.filter((p) => p.name.includes(keyword));
    if (candidates.length === 1) {
      addProductToCart(candidates[0]);
      return;
    }
    if (candidates.length > 1) {
      setProductQuery(keyword);
      return;
    }
    const exact = products.find((p) => p.name === keyword);
    if (exact) {
      addProductToCart(exact);
    }
  };

  const updateItemQuantity = (productId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = Math.max(0, item.quantity + delta);
          if (nextQty === 0) return null;
          return {
            ...item,
            quantity: nextQty,
            totalCost: nextQty * item.costPrice,
            totalSelling: nextQty * item.sellingPrice,
            profit: nextQty * (item.sellingPrice - item.costPrice),
          };
        })
        .filter((x): x is SaleItem => x !== null)
    );
  };

  const setExactItemQuantity = (productId: string, rawQty: string) => {
    const qty = Math.max(0, Number(rawQty) || 0);
    setItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        return {
          ...item,
          quantity: qty,
          totalCost: qty * item.costPrice,
          totalSelling: qty * item.sellingPrice,
          profit: qty * (item.sellingPrice - item.costPrice),
        };
      })
    );
  };

  const handleCreateQuickCustomer = () => {
    const cleanName = newCustomerName.trim();
    if (!cleanName) return;
    const created = onAddCustomer(cleanName, newCustomerPhone.trim());
    setSelectedCustomerId(created.id);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setShowNewCustomerForm(false);
  };

  const commitSale = () => {
    const itemsSummary = items
      .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
      .join('، ');

    const newSale: Sale = {
      id: makeSafeId('sale'),
      customerId: selectedCustomer ? selectedCustomer.id : null,
      customerName: selectedCustomer ? selectedCustomer.name : 'زبون نقدي',
      totalSelling: effectiveSelling,
      totalCost: computedTotalCost,
      totalProfit: profit,
      paid: effectivePaid,
      remaining,
      paymentMethod,
      transferNote: transferNote.trim(),
      manualNote: manualNote.trim(),
      itemsSummary: itemsSummary || manualNote.trim() || 'بيع قطعة غيار',
      itemsList: items,
      department: 'direct_parts',
      currency: saleCurrency,
      date: new Date().toISOString(),
      isDebt: remaining > 0,
      updatedAt: new Date().toISOString(),
    };

    onSaveSale(newSale);
    setSuccessMessage(
      isAccountantMode
        ? 'تم تسجيل البيع بنجاح'
        : `تم تسجيل البيع، ربحك ${formatRiyal(profit, saleCurrency)} ${saleUnit}`
    );
    setItems([]);
    setManualNote('');
    setCustomSellingStr('');
    setIsSellingEdited(false);
    setPaidStr('');
    setIsPaidEdited(false);
    setSaleCurrency('YER');
    setTransferNote('');
    setDebtWarningModal(false);
    setErrorMessage(null);
  };

  const handleSubmitSale = () => {
    setErrorMessage(null);
    if (isAccountantMode && items.length === 0) {
      setErrorMessage('اختر قطعة مسعّرة من المخزون أولاً');
      return;
    }
    if (effectiveSelling <= 0) {
      setErrorMessage(
        isAccountantMode
          ? 'اختر قطعة مسعّرة من المخزون لإتمام البيع'
          : 'اكتب مبلغ البيع في خانة "بكم بعت؟"'
      );
      return;
    }

    if (remaining > 0 && !selectedCustomer) {
      setErrorMessage('البيع بالدين يحتاج اختيار اسم الزبون');
      return;
    }

    if (selectedCustomer?.isBlocked && remaining > 0) {
      setErrorMessage('هذا الزبون محظور من الدين — البيع له نقداً فقط');
      return;
    }

    const selectedLedger = selectedCustomer ? debtLedgers?.get(selectedCustomer.id) : undefined;
    const customerHasOldDebt = selectedLedger
      ? selectedLedger.hasRemainingDebt
      : Boolean(selectedCustomer && selectedCustomer.totalDebt > 0);

    if (selectedCustomer && customerHasOldDebt && remaining > 0) {
      setDebtWarningModal(true);
      return;
    }

    commitSale();
  };

  const selectedDebtText = selectedCustomer
    ? (() => {
        const l = debtLedgers?.get(selectedCustomer.id);
        return l
          ? formatCurrencyTotals(l.remainingByCurrency)
          : `${formatRiyal(selectedCustomer.totalDebt)} ${getCurrencyUnit('YER')}`;
      })()
    : '';

  return (
    <div className="space-y-4">
      {successMessage && (
        <div className="bg-[#1A7F4B] text-white rounded-[16px] p-4 flex items-center gap-3 shadow-sm">
          <CheckCircle2 className="w-6 h-6 shrink-0" />
          <p className="text-base font-extrabold">{successMessage}</p>
        </div>
      )}

      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-[16px] p-4 flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <p className="text-sm font-extrabold">{errorMessage}</p>
        </div>
      )}

      {/* Customer Picker */}
      <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-extrabold text-slate-800">الزبون</label>
          <button
            type="button"
            onClick={() => setShowNewCustomerForm((v) => !v)}
            className="min-h-[40px] px-3 rounded-[12px] bg-[#1A7F4B]/10 text-[#1A7F4B] text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>زبون جديد</span>
          </button>
        </div>

        <select
          value={selectedCustomerId}
          onChange={(e) => {
            setSelectedCustomerId(e.target.value);
            setErrorMessage(null);
          }}
          className="w-full min-h-[50px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-base font-bold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
        >
          <option value="cash_anon">زبون نقدي - بدون اسم</option>
          {activeCustomers.map((c) => {
            const l = debtLedgers?.get(c.id);
            const hasDebt = l ? l.hasRemainingDebt : c.totalDebt > 0;
            const debtLabel = l
              ? formatCurrencyTotals(l.remainingByCurrency)
              : `${formatRiyal(c.totalDebt)} ${getCurrencyUnit('YER')}`;
            return (
              <option key={c.id} value={c.id}>
                {c.name}
                {hasDebt ? ` (باقي عليه ${debtLabel})` : ''}
                {c.isBlocked ? ' [نقد فقط]' : ''}
              </option>
            );
          })}
        </select>

        {selectedCustomer?.isBlocked && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-3 flex items-center gap-2 text-red-700 text-xs font-bold">
            <Ban className="w-4 h-4 shrink-0" />
            <span>تنبيه: هذا الزبون محظور من الدين — البيع نقد فقط</span>
          </div>
        )}

        {showNewCustomerForm && (
          <div className="pt-2 space-y-2.5 border-t border-slate-100">
            <input
              type="text"
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
              placeholder="اسم الزبون"
              className="w-full min-h-[48px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-bold focus:outline-none focus:border-[#1A7F4B]"
            />
            <div className="flex gap-2">
              <input
                type="tel"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                placeholder="رقم الجوال (اختياري)"
                className="flex-1 min-h-[48px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base tabular-nums focus:outline-none focus:border-[#1A7F4B]"
              />
              <button
                type="button"
                onClick={handleCreateQuickCustomer}
                className="min-h-[48px] px-5 rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm whitespace-nowrap"
              >
                حفظ
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Buttons + Spare Part Search */}
      <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
        <p className="text-sm font-extrabold text-slate-800">قطع سريعة</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {QUICK_ITEMS.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => handleQuickItem(label)}
              className="min-h-[50px] px-3 rounded-[16px] bg-slate-100 hover:bg-[#1A7F4B]/10 text-slate-900 font-extrabold text-base active:scale-[0.97] transition-transform"
            >
              + {label}
            </button>
          ))}
        </div>

        <div className="relative pt-1">
          <Search className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            placeholder="دور على قطعة غيار لإضافتها..."
            className="w-full min-h-[50px] pr-11 pl-4 rounded-[16px] border border-slate-200 bg-slate-50 text-base font-semibold focus:outline-none focus:border-[#1A7F4B]"
          />
        </div>

        {searchMatches.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-[14px] overflow-hidden">
            {searchMatches.map((p) => {
              const pCur = p.priceCurrency ?? 'YER';
              const pUnit = getCurrencyUnit(pCur);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProductToCart(p)}
                  className="w-full min-h-[52px] px-4 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between text-right gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-extrabold text-slate-900">{p.name}</span>
                    <span className="text-xs text-slate-500 mr-2">({p.unit})</span>
                    {p.stock !== null && (
                      <span className="text-[11px] font-bold text-slate-500 mr-2 tabular-nums">
                        · المتوفر: {p.stock}
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-extrabold text-[#1A7F4B] tabular-nums shrink-0">
                    {p.sellingPrice !== null ? `${formatRiyal(p.sellingPrice, pCur)} ${pUnit}` : 'بدون سعر'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <input
          type="text"
          value={manualNote}
          onChange={(e) => setManualNote(e.target.value)}
          placeholder="ايش بعت؟ (اختياري) مثال: 2 مكثف، 1 فيوز"
          className="w-full min-h-[50px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
        />
      </div>

      {/* Items List */}
      {items.length > 0 && (
        <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
          <h3 className="text-base font-extrabold text-slate-900">القطع المختارة</h3>
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.productId} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-extrabold text-slate-900">
                      {item.name} - <span className="text-[#1A7F4B]">{item.unit}</span>
                    </p>
                    <p className="text-xs text-slate-500 font-semibold tabular-nums">
                      {!isAccountantMode && (
                        <>التكلفة: {formatRiyal(item.costPrice, saleCurrency)} · </>
                      )}
                      البيع: {formatRiyal(item.sellingPrice, saleCurrency)}
                      {!isAccountantMode && (
                        <>
                          {' · '}الربح:{' '}
                          <span className={item.profit >= 0 ? 'text-[#1A7F4B]' : 'text-red-600'}>
                            {formatRiyal(item.profit, saleCurrency)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <p className="text-base font-extrabold text-slate-900 tabular-nums">
                    {formatRiyal(item.totalSelling, saleCurrency)} {saleUnit}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-600">كم {item.unit}؟</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateItemQuantity(item.productId, -1)}
                      className="w-11 h-11 rounded-[12px] bg-slate-100 flex items-center justify-center text-slate-800 active:scale-95"
                      aria-label="نقص"
                    >
                      {item.quantity <= 1 ? (
                        <Trash2 className="w-4 h-4 text-red-600" />
                      ) : (
                        <Minus className="w-5 h-5" />
                      )}
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={item.quantity}
                      onChange={(e) => setExactItemQuantity(item.productId, e.target.value)}
                      className="w-16 h-11 text-center rounded-[12px] border border-slate-200 font-extrabold text-base tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => updateItemQuantity(item.productId, 1)}
                      className="w-11 h-11 rounded-[12px] bg-[#1A7F4B] text-white flex items-center justify-center active:scale-95"
                      aria-label="زيادة"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment & Totals */}
      <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-4">
        <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3">
          <CurrencyRatePicker
            currency={saleCurrency}
            onCurrencyChange={(next) => {
              if (!isAccountantMode) setSaleCurrency(next);
            }}
            disabled={isAccountantMode}
            label="عملة مبلغ البيع"
            compact
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-sm font-extrabold text-slate-800">
              بكم بعت؟ ({saleUnit})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              readOnly={isAccountantMode}
              disabled={isAccountantMode}
              value={
                isAccountantMode
                  ? computedTotalSelling || ''
                  : isSellingEdited
                    ? customSellingStr
                    : computedTotalSelling || ''
              }
              onChange={(e) => {
                if (isAccountantMode) return;
                setIsSellingEdited(true);
                setCustomSellingStr(e.target.value);
              }}
              placeholder="0"
              className={`w-full min-h-[54px] px-4 rounded-[16px] border text-2xl font-extrabold tabular-nums focus:outline-none ${
                isAccountantMode
                  ? 'border-slate-200 bg-slate-100 text-slate-700 cursor-not-allowed'
                  : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-[#1A7F4B]'
              }`}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-extrabold text-slate-800">
                كم دفع؟ ({saleUnit})
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsPaidEdited(true);
                    setPaidStr(String(effectiveSelling));
                  }}
                  className="text-xs font-extrabold text-[#1A7F4B] px-2 py-1 rounded-lg bg-[#1A7F4B]/10"
                >
                  دفع الكل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPaidEdited(true);
                    setPaidStr('0');
                  }}
                  className="text-xs font-extrabold text-red-600 px-2 py-1 rounded-lg bg-red-50"
                >
                  دين كامل
                </button>
              </div>
            </div>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              value={isPaidEdited ? paidStr : effectiveSelling || ''}
              onChange={(e) => {
                setIsPaidEdited(true);
                setPaidStr(e.target.value);
              }}
              placeholder="0"
              className="w-full min-h-[54px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-2xl font-extrabold text-slate-900 tabular-nums focus:outline-none focus:border-[#1A7F4B]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-extrabold text-slate-800">كيف دفع؟</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PAYMENT_METHODS.map((pm) => {
              const active = paymentMethod === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethod(pm.id)}
                  className={`min-h-[50px] px-3 rounded-[16px] text-sm font-extrabold border transition-colors ${
                    active
                      ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {pm.label}
                </button>
              );
            })}
          </div>
        </div>

        {isWalletPayment(paymentMethod) && (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600">
              رقم الحوالة أو ملاحظة (اختياري)
            </label>
            <input
              type="text"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="مثال: حوالة رقم 48291"
              className="w-full min-h-[48px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
            />
          </div>
        )}

        <div className={`grid ${isAccountantMode ? 'grid-cols-1' : 'grid-cols-2'} gap-3 pt-1`}>
          <div className="rounded-[14px] bg-slate-50 p-3.5">
            <p className="text-xs font-bold text-slate-500">باقي عليه</p>
            <p
              className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                remaining > 0 ? 'text-red-600' : 'text-[#1A7F4B]'
              }`}
            >
              {formatRiyal(remaining, saleCurrency)} {saleUnit}
            </p>
            {isFullDebt && (
              <span className="text-xs font-extrabold text-red-600">دين كامل</span>
            )}
          </div>

          {!isAccountantMode && (
            <div className="rounded-[14px] bg-[#1A7F4B]/10 p-3.5">
              <p className="text-xs font-bold text-[#1A7F4B]">ربحك من هذي البيعة</p>
              <p
                className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                  profit >= 0 ? 'text-[#1A7F4B]' : 'text-red-600'
                }`}
              >
                {formatRiyal(profit, saleCurrency)} {saleUnit}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSubmitSale}
          className="w-full min-h-[58px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-xl shadow-[0_4px_14px_rgba(26,127,75,0.25)] active:scale-[0.98] transition-transform"
        >
          سجل البيع
        </button>
      </div>

      {debtWarningModal && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[16px] p-6 max-w-sm w-full space-y-4">
            <div className="flex items-center gap-3 text-amber-600">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h3 className="text-lg font-extrabold text-slate-900">تنبيه دين قديم</h3>
            </div>
            <p className="text-base font-bold text-slate-700 leading-relaxed">
              تنبيه: هذا الزبون عليه{' '}
              <span className="text-red-600 font-extrabold">
                {selectedDebtText}
              </span>{' '}
              قديم، هل تريد تعطيه دين جديد؟
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={commitSale}
                className="min-h-[50px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base"
              >
                نعم
              </button>
              <button
                type="button"
                onClick={() => setDebtWarningModal(false)}
                className="min-h-[50px] rounded-[16px] bg-slate-100 text-slate-800 font-extrabold text-base"
              >
                لا
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
