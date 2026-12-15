import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  AlertTriangle,
  Trash2,
  X,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import {
  CurrencyCode,
  Product,
  convertFromYer,
  convertToYer,
  formatRiyal,
  getCurrencyUnit,
  getDefaultRateForCurrency,
  getSavedExchangeRates,
} from '../types';
import { CurrencyRatePicker } from '../components/CurrencyRatePicker';
import { makeSafeId } from '../services/shopStore';
import { toAsciiDigits } from '../lib/smartPurchaseParser';

interface ProductsScreenProps {
  isAccountantMode?: boolean;
  products: Product[];
  onUpsertProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
}

type StockFilter = 'all' | 'in_stock' | 'needs_attention';

export const ProductsScreen: React.FC<ProductsScreenProps> = ({
  isAccountantMode = false,
  products,
  onUpsertProduct,
  onDeleteProduct,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(false);

  const [name, setName] = useState('');
  const [unit, setUnit] = useState('قطعة');
  const [note, setNote] = useState('');
  const [costStr, setCostStr] = useState('');
  const [sellStr, setSellStr] = useState('');
  const [stockStr, setStockStr] = useState('');
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>('YER');
  const [exchangeRateStr, setExchangeRateStr] = useState<string>('535');

  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Product | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const filterCounts = useMemo(() => {
    let inStock = 0;
    let needsAttention = 0;
    for (const p of products) {
      if (p.stock !== null && p.stock > 0) inStock += 1;
      if (
        p.sellingPrice === null ||
        (!isAccountantMode && p.costPrice === null) ||
        (p.stock !== null && p.stock <= 2)
      ) {
        needsAttention += 1;
      }
    }
    return { all: products.length, inStock, needsAttention };
  }, [products, isAccountantMode]);

  const filteredProducts = useMemo(() => {
    const q = query.trim();
    return products
      .filter((p) => {
        if (stockFilter === 'in_stock') return p.stock !== null && p.stock > 0;
        if (stockFilter === 'needs_attention') {
          return (
            p.sellingPrice === null ||
            (!isAccountantMode && p.costPrice === null) ||
            (p.stock !== null && p.stock <= 2)
          );
        }
        return true;
      })
      .filter((p) => !q || p.name.includes(q) || (p.note && p.note.includes(q)));
  }, [products, query, stockFilter, isAccountantMode]);

  const profitInsights = useMemo(() => {
    const priced = products.filter(
      (p) => p.costPrice !== null && p.sellingPrice !== null
    );
    if (priced.length === 0) {
      return { best: null as Product | null, worst: null as Product | null };
    }
    let best = priced[0];
    let worst = priced[0];
    for (const p of priced) {
      const profit = (p.sellingPrice ?? 0) - (p.costPrice ?? 0);
      const bestProfit = (best.sellingPrice ?? 0) - (best.costPrice ?? 0);
      const worstProfit = (worst.sellingPrice ?? 0) - (worst.costPrice ?? 0);
      if (profit > bestProfit) best = p;
      if (profit < worstProfit) worst = p;
    }
    const worstLoss = (worst.sellingPrice ?? 0) - (worst.costPrice ?? 0);
    return {
      best,
      worst: worstLoss < 0 ? worst : null,
    };
  }, [products]);

  const openNewModal = () => {
    setIsNewProduct(true);
    setEditingProduct({
      id: makeSafeId('spare'),
      name: '',
      unit: 'قطعة',
      note: '',
      costPrice: null,
      sellingPrice: null,
      stock: null,
      inventoryCategory: 'spare_part',
      isCustom: true,
      updatedAt: new Date().toISOString(),
    });
    setName('');
    setUnit('قطعة');
    setNote('');
    setCostStr('');
    setSellStr('');
    setStockStr('');
    setPriceCurrency('YER');
    setExchangeRateStr(String(getSavedExchangeRates().USD));
  };

  const openEditModal = (product: Product) => {
    setIsNewProduct(false);
    setEditingProduct(product);
    setName(product.name);
    setUnit(product.unit);
    setNote(product.note);
    setPriceCurrency('YER');
    setExchangeRateStr(String(getSavedExchangeRates().USD));
    setCostStr(product.costPrice !== null ? String(product.costPrice) : '');
    setSellStr(product.sellingPrice !== null ? String(product.sellingPrice) : '');
    setStockStr(product.stock !== null ? String(product.stock) : '');
  };

  const handlePriceCurrencyChange = (nextCurrency: CurrencyCode) => {
    const prevRate =
      priceCurrency === 'YER'
        ? 1
        : Math.max(0.01, Number(toAsciiDigits(exchangeRateStr)) || getDefaultRateForCurrency(priceCurrency));
    const nextRate = getDefaultRateForCurrency(nextCurrency);
    const currentCostYer =
      costStr.trim() === '' ? null : convertToYer(Number(toAsciiDigits(costStr)) || 0, priceCurrency, prevRate);
    const currentSellYer =
      sellStr.trim() === '' ? null : convertToYer(Number(toAsciiDigits(sellStr)) || 0, priceCurrency, prevRate);

    setPriceCurrency(nextCurrency);
    if (nextCurrency !== 'YER') {
      setExchangeRateStr(String(nextRate));
    }
    if (currentCostYer !== null && Number.isFinite(currentCostYer)) {
      const convertedCost = nextCurrency === 'YER' ? Math.round(currentCostYer) : convertFromYer(currentCostYer, nextCurrency, nextRate);
      setCostStr(String(convertedCost));
    }
    if (currentSellYer !== null && Number.isFinite(currentSellYer)) {
      const convertedSell = nextCurrency === 'YER' ? Math.round(currentSellYer) : convertFromYer(currentSellYer, nextCurrency, nextRate);
      setSellStr(String(convertedSell));
    }
  };

  const activeRateNum =
    priceCurrency === 'YER'
      ? 1
      : Math.max(0.01, Number(toAsciiDigits(exchangeRateStr)) || getDefaultRateForCurrency(priceCurrency));

  const parsedCostRaw = costStr.trim() === '' ? null : Number(toAsciiDigits(costStr));
  const parsedSellRaw = sellStr.trim() === '' ? null : Number(toAsciiDigits(sellStr));
  const parsedStock = stockStr.trim() === '' ? null : Number(toAsciiDigits(stockStr));

  const parsedCostYer =
    parsedCostRaw !== null && Number.isFinite(parsedCostRaw) && parsedCostRaw >= 0
      ? convertToYer(parsedCostRaw, priceCurrency, activeRateNum)
      : null;
  const parsedSellYer =
    parsedSellRaw !== null && Number.isFinite(parsedSellRaw) && parsedSellRaw >= 0
      ? convertToYer(parsedSellRaw, priceCurrency, activeRateNum)
      : null;

  const liveProfit =
    parsedCostYer !== null && parsedSellYer !== null
      ? parsedSellYer - parsedCostYer
      : null;
  const liveMarginPct =
    liveProfit !== null && parsedCostYer !== null && parsedCostYer > 0
      ? (liveProfit / parsedCostYer) * 100
      : null;
  const isSellingAtLoss = liveProfit !== null && liveProfit < 0;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !name.trim()) return;

    onUpsertProduct({
      ...editingProduct,
      name: name.trim(),
      unit: unit.trim() || 'قطعة',
      note: note.trim(),
      costPrice: isAccountantMode
        ? editingProduct.costPrice
        : parsedCostYer !== null && Number.isFinite(parsedCostYer) && parsedCostYer >= 0
          ? Math.round(parsedCostYer)
          : null,
      sellingPrice:
        parsedSellYer !== null && Number.isFinite(parsedSellYer) && parsedSellYer >= 0
          ? Math.round(parsedSellYer)
          : null,
      stock: parsedStock !== null && Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : null,
      inventoryCategory: 'spare_part',
      updatedAt: new Date().toISOString(),
    });
    setEditingProduct(null);
  };

  const startLongPress = (product: Product) => {
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setConfirmDeleteTarget(product);
    }, 550);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-emerald-50 border border-[#1A7F4B]/20 rounded-[16px] px-4 py-3 text-xs sm:text-sm font-bold text-[#1A7F4B]">
        اضغط على أي قطعة غيار لتعديل اسمها أو كميتها وسعرها، واضغط مطولاً لحذفها
      </div>

      <div className="grid grid-cols-3 gap-1.5 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
        {[
          { id: 'all', label: `الكل (${filterCounts.all})` },
          { id: 'in_stock', label: `متوفر (${filterCounts.inStock})` },
          { id: 'needs_attention', label: `ناقص / غير مسعّر (${filterCounts.needsAttention})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStockFilter(tab.id as StockFilter)}
            className={`min-h-[42px] px-2 rounded-[12px] text-[11px] sm:text-xs font-extrabold transition-colors whitespace-nowrap ${
              stockFilter === tab.id
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="دور على قطعة غيار..."
            className="w-full min-h-[52px] pr-10 pl-3 rounded-[16px] bg-white border border-slate-200 text-sm sm:text-base font-semibold focus:outline-none focus:border-[#1A7F4B]"
          />
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="min-h-[52px] px-3 sm:px-4 rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform"
        >
          <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="sm:hidden">إضافة +</span>
          <span className="hidden sm:inline">أضف قطعة جديدة +</span>
        </button>
      </div>

      {!isAccountantMode && (profitInsights.best || profitInsights.worst) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {profitInsights.best && (
            <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1A7F4B]/10 text-[#1A7F4B] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-500">أكثر قطعة تربحك</p>
                  <p className="text-base font-extrabold text-slate-900 truncate">
                    {profitInsights.best.name}
                  </p>
                </div>
              </div>
              <span className="text-base font-extrabold text-[#1A7F4B] tabular-nums shrink-0">
                +{formatRiyal((profitInsights.best.sellingPrice ?? 0) - (profitInsights.best.costPrice ?? 0))} {currencyUnit}
              </span>
            </div>
          )}

          {profitInsights.worst && (
            <div className="bg-red-50 border border-red-200 rounded-[16px] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <TrendingDown className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-red-600">أكثر قطعة تخسرك</p>
                  <p className="text-base font-extrabold text-red-900 truncate">
                    {profitInsights.worst.name}
                  </p>
                </div>
              </div>
              <span className="text-base font-extrabold text-red-600 tabular-nums shrink-0">
                {formatRiyal((profitInsights.worst.sellingPrice ?? 0) - (profitInsights.worst.costPrice ?? 0))} {currencyUnit}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {filteredProducts.map((product) => {
          const hasPrices = product.costPrice !== null && product.sellingPrice !== null;
          const profit = hasPrices ? (product.sellingPrice ?? 0) - (product.costPrice ?? 0) : null;
          const marginPct =
            profit !== null && product.costPrice && product.costPrice > 0
              ? (profit / product.costPrice) * 100
              : null;
          const isLoss = profit !== null && profit < 0;

          return (
            <button
              key={product.id}
              type="button"
              onMouseDown={() => startLongPress(product)}
              onMouseUp={cancelLongPress}
              onMouseLeave={cancelLongPress}
              onTouchStart={() => startLongPress(product)}
              onTouchEnd={cancelLongPress}
              onTouchMove={cancelLongPress}
              onContextMenu={(e) => {
                e.preventDefault();
                setConfirmDeleteTarget(product);
              }}
              onClick={() => {
                if (!longPressTriggeredRef.current) {
                  openEditModal(product);
                }
              }}
              className="w-full bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] text-right flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-base font-extrabold text-slate-900 truncate">
                  {product.name} - <span className="text-[#1A7F4B]">{product.unit}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold tabular-nums">
                  {!isAccountantMode && (
                    <>
                      <span>
                        التكلفة: {product.costPrice !== null ? formatRiyal(product.costPrice) : '—'}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>
                    البيع: {product.sellingPrice !== null ? formatRiyal(product.sellingPrice) : '—'}
                  </span>
                  {product.stock !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>الكمية: {product.stock}</span>
                    </>
                  )}
                </div>
                {product.note && (
                  <p className="text-xs text-slate-500 truncate">{product.note}</p>
                )}
              </div>

              <div className="text-left shrink-0">
                {isAccountantMode ? (
                  <span className="text-sm font-extrabold text-[#1A7F4B] tabular-nums">
                    {product.sellingPrice !== null
                      ? `${formatRiyal(product.sellingPrice)} ${currencyUnit}`
                      : 'أضف السعر'}
                  </span>
                ) : isLoss ? (
                  <div className="text-red-600 font-extrabold text-xs flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>تبيع بخسارة!</span>
                  </div>
                ) : profit !== null ? (
                  <div>
                    <p className="text-sm font-extrabold text-[#1A7F4B] tabular-nums">
                      ربح {formatRiyal(profit)}
                    </p>
                    {marginPct !== null && (
                      <p className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {Math.round(marginPct)}%
                      </p>
                    )}
                  </div>
                ) : (
                  <span className="text-xs font-extrabold text-[#1A7F4B]">أضف السعر</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSave}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-[16px] p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {isNewProduct ? 'قطعة غيار جديدة' : 'تعديل قطعة الغيار'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">اسم قطعة الغيار</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: موسفيت IRF3205"
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-bold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-slate-700">الوحدة</label>
                <input
                  type="text"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="قطعة / متر / لفة"
                  className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-bold focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-slate-700">الكمية (اختياري)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={stockStr}
                  onChange={(e) => setStockStr(e.target.value)}
                  placeholder="مثال: 20"
                  className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-base font-bold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3 space-y-3">
              <CurrencyRatePicker
                currency={priceCurrency}
                onCurrencyChange={handlePriceCurrencyChange}
                exchangeRateStr={exchangeRateStr}
                onExchangeRateChange={setExchangeRateStr}
                label="عملة سعر القطعة"
                compact
              />

              <div className={`grid ${isAccountantMode ? 'grid-cols-1' : 'grid-cols-2'} gap-3`}>
                {!isAccountantMode && (
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      سعر التكلفة ({getCurrencyUnit(priceCurrency)})
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={costStr}
                      onChange={(e) => setCostStr(e.target.value)}
                      placeholder="فارغ"
                      className="w-full min-h-[48px] px-3.5 rounded-[12px] border border-slate-200 bg-white text-base font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                    />
                    {priceCurrency !== 'YER' && parsedCostYer !== null && (
                      <p className="text-[11px] font-bold text-slate-600 tabular-nums">
                        = {formatRiyal(parsedCostYer, 'YER')} {currencyUnit}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    سعر البيع ({getCurrencyUnit(priceCurrency)})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={sellStr}
                    onChange={(e) => setSellStr(e.target.value)}
                    placeholder="فارغ"
                    className="w-full min-h-[48px] px-3.5 rounded-[12px] border border-slate-200 bg-white text-base font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                  />
                  {priceCurrency !== 'YER' && parsedSellYer !== null && (
                    <p className="text-[11px] font-bold text-[#1A7F4B] tabular-nums">
                      = {formatRiyal(parsedSellYer, 'YER')} {currencyUnit}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {!isAccountantMode && liveProfit !== null && (
              <div
                className={`rounded-[14px] p-3.5 flex items-center justify-between ${
                  isSellingAtLoss ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-[#1A7F4B]/10 text-[#1A7F4B]'
                }`}
              >
                <div>
                  <p className="text-xs font-bold">
                    {isSellingAtLoss ? 'تنبيه: تبيع بخسارة!' : 'الربح'}
                  </p>
                  <p className="text-lg font-extrabold tabular-nums">
                    {formatRiyal(liveProfit)} {currencyUnit}
                  </p>
                </div>
                {liveMarginPct !== null && (
                  <p className="text-base font-extrabold tabular-nums">
                    {Math.round(liveMarginPct)}%
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-slate-700">التصنيف أو ملاحظة (اختياري)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: للانفرتر 3 كيلو - مورد الحاج أحمد"
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                className="flex-1 min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg"
              >
                حفظ
              </button>
              {!isNewProduct && (
                <button
                  type="button"
                  onClick={() => {
                    const target = editingProduct;
                    setEditingProduct(null);
                    setConfirmDeleteTarget(target);
                  }}
                  className="min-h-[54px] px-4 rounded-[16px] bg-red-50 text-red-600 font-extrabold text-sm flex items-center gap-1.5"
                >
                  <Trash2 className="w-5 h-5" />
                  <span>حذف</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[16px] p-6 max-w-sm w-full space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900">حذف قطعة الغيار</h3>
            <p className="text-base font-bold text-slate-700">
              هل تريد حذف <span className="text-red-600">{confirmDeleteTarget.name}</span>؟
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onDeleteProduct(confirmDeleteTarget.id);
                  setConfirmDeleteTarget(null);
                }}
                className="min-h-[50px] rounded-[16px] bg-red-600 text-white font-extrabold text-base"
              >
                نعم، احذفها
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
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
