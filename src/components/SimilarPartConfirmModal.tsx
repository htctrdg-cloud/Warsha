import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  Check,
  AlertTriangle,
  Package,
  Plus,
  ArrowRight,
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
import { CurrencyRatePicker } from './CurrencyRatePicker';
import { findProductMatches, normalizeArabicText, toAsciiDigits } from '../lib/smartPurchaseParser';
import { makeSafeId } from '../services/shopStore';

export interface ConfirmedPartSelection {
  product: Product;
  quantity: number;
  appliedSellPrice: number;
  originalCurrency?: CurrencyCode;
  originalUnitPrice?: number;
  exchangeRate?: number;
}

interface SimilarPartConfirmModalProps {
  products: Product[];
  isAccountantMode?: boolean;
  onUpsertProduct: (product: Product) => void;
  onConfirmPart: (selection: ConfirmedPartSelection) => void;
  onClose: () => void;
}

const SPARE_GROUP_CHIPS = [
  'الكل',
  'قطع الانفرتر',
  'قطع اللوح الشمسي',
  'قطع البطارية',
  'قطع المضخة والمحرك',
  'قطع الرسيفر',
  'قطع عامة',
];

function findSimilarCandidates(target: Product, allProducts: Product[]): Product[] {
  const targetNorm = normalizeArabicText(target.name);
  const tokens = targetNorm.split(' ').filter((t) => t.length >= 2);
  const scored: { product: Product; score: number }[] = [];

  for (const p of allProducts) {
    if (p.id === target.id) continue;
    const pNorm = normalizeArabicText(p.name);
    let score = 0;
    if (pNorm.includes(targetNorm) || targetNorm.includes(pNorm)) {
      score += 5;
    }
    for (const tk of tokens) {
      if (pNorm.includes(tk)) score += 2;
    }
    if (score >= 2) {
      scored.push({ product: p, score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 6).map((s) => s.product);
}

export const SimilarPartConfirmModal: React.FC<SimilarPartConfirmModalProps> = ({
  products,
  isAccountantMode = false,
  onUpsertProduct,
  onConfirmPart,
  onClose,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'spare_part' | 'all'>('spare_part');
  const [groupFilter, setGroupFilter] = useState<string>('الكل');

  // Wizard stages: browse -> similar_disambiguate -> price_confirm
  const [stage, setStage] = useState<'browse' | 'similar' | 'price'>('browse');
  const [similarCandidates, setSimilarCandidates] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const [priceStr, setPriceStr] = useState('');
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>('YER');
  const [exchangeRateStr, setExchangeRateStr] = useState<string>(() =>
    String(getSavedExchangeRates().USD)
  );
  const [qtyStr, setQtyStr] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);

  // Quick inline new spare part creation
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('قطعة');
  const [newStock, setNewStock] = useState('');
  const [newCost, setNewCost] = useState('');
  const [newSell, setNewSell] = useState('');
  const [newPartCurrency, setNewPartCurrency] = useState<CurrencyCode>('YER');
  const [newPartRateStr, setNewPartRateStr] = useState<string>(() =>
    String(getSavedExchangeRates().USD)
  );

  const scopedProducts = useMemo(() => {
    const base =
      scope === 'spare_part'
        ? products.filter(
            (p) => p.inventoryCategory === 'spare_part' || p.id.startsWith('spare_')
          )
        : products;

    if (scope === 'spare_part' && groupFilter !== 'الكل') {
      return base.filter((p) => (p.note || '').includes(groupFilter));
    }
    return base;
  }, [products, scope, groupFilter]);

  const filteredProducts = useMemo(() => {
    const q = normalizeArabicText(query);
    if (!q) return scopedProducts;
    const { exactMatch, suggestions } = findProductMatches(query, scopedProducts);
    const contains = scopedProducts.filter((p) =>
      normalizeArabicText(p.name).includes(q)
    );
    const seen = new Set<string>();
    const combined: Product[] = [];
    for (const item of [
      ...(exactMatch ? [exactMatch] : []),
      ...contains,
      ...suggestions,
    ]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [scopedProducts, query]);

  const enterPriceStage = (
    product: Product,
    presetCurrency: CurrencyCode = 'YER',
    presetRateStr?: string
  ) => {
    setSelectedProduct(product);
    setPriceCurrency(presetCurrency);
    const rate =
      presetCurrency === 'YER'
        ? 1
        : Math.max(
            0.01,
            Number(toAsciiDigits(presetRateStr || '')) || getDefaultRateForCurrency(presetCurrency)
          );
    if (presetCurrency !== 'YER') {
      setExchangeRateStr(String(rate));
    }
    if (product.sellingPrice !== null) {
      const initialVal =
        presetCurrency === 'YER'
          ? product.sellingPrice
          : convertFromYer(product.sellingPrice, presetCurrency, rate);
      setPriceStr(String(initialVal));
    } else {
      setPriceStr('');
    }
    setQtyStr('1');
    setFormError(null);
    setStage('price');
  };

  const handlePriceCurrencyChange = (nextCurrency: CurrencyCode) => {
    const prevRate =
      priceCurrency === 'YER'
        ? 1
        : Math.max(
            0.01,
            Number(toAsciiDigits(exchangeRateStr)) || getDefaultRateForCurrency(priceCurrency)
          );
    const nextRate = getDefaultRateForCurrency(nextCurrency);
    const currentVal = Number(toAsciiDigits(priceStr));
    if (priceStr.trim() !== '' && Number.isFinite(currentVal)) {
      const currentYer = convertToYer(currentVal, priceCurrency, prevRate);
      const nextVal =
        nextCurrency === 'YER'
          ? Math.round(currentYer)
          : convertFromYer(currentYer, nextCurrency, nextRate);
      setPriceStr(String(nextVal));
    }
    setPriceCurrency(nextCurrency);
    if (nextCurrency !== 'YER') {
      setExchangeRateStr(String(nextRate));
    }
  };

  const handlePickProduct = (product: Product) => {
    const similar = findSimilarCandidates(product, scopedProducts);
    if (similar.length > 0) {
      setSelectedProduct(product);
      setSimilarCandidates([product, ...similar]);
      setStage('similar');
      return;
    }
    enterPriceStage(product);
  };

  const handleCreateQuickPart = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const rate =
      newPartCurrency === 'YER'
        ? 1
        : Math.max(
            0.01,
            Number(toAsciiDigits(newPartRateStr)) || getDefaultRateForCurrency(newPartCurrency)
          );
    const costRaw = newCost.trim() === '' ? null : Number(toAsciiDigits(newCost));
    const sellRaw = newSell.trim() === '' ? null : Number(toAsciiDigits(newSell));
    const costYer =
      costRaw !== null && Number.isFinite(costRaw) && costRaw >= 0
        ? Math.round(convertToYer(costRaw, newPartCurrency, rate))
        : null;
    const sellYer =
      sellRaw !== null && Number.isFinite(sellRaw) && sellRaw >= 0
        ? Math.round(convertToYer(sellRaw, newPartCurrency, rate))
        : null;
    const stock = newStock.trim() === '' ? null : Number(toAsciiDigits(newStock));
    const created: Product = {
      id: makeSafeId('spare_custom'),
      name: cleanName,
      unit: newUnit.trim() || 'قطعة',
      note: groupFilter !== 'الكل' ? groupFilter : 'قطع غيار',
      costPrice: costYer,
      sellingPrice: sellYer,
      stock: stock !== null && Number.isFinite(stock) && stock >= 0 ? stock : null,
      inventoryCategory: 'spare_part',
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const chosenCurrency = newPartCurrency;
    const chosenRateStr = newPartRateStr;
    onUpsertProduct(created);
    setShowNewForm(false);
    setNewName('');
    setNewStock('');
    setNewCost('');
    setNewSell('');
    setNewPartCurrency('YER');
    enterPriceStage(created, chosenCurrency, chosenRateStr);
  };

  const activeStageRate =
    priceCurrency === 'YER'
      ? 1
      : Math.max(
          0.01,
          Number(toAsciiDigits(exchangeRateStr)) || getDefaultRateForCurrency(priceCurrency)
        );
  const rawPriceNum = Number(toAsciiDigits(priceStr));
  const convertedUnitPriceYer =
    priceStr.trim() !== '' && Number.isFinite(rawPriceNum) && rawPriceNum >= 0
      ? Math.round(convertToYer(rawPriceNum, priceCurrency, activeStageRate))
      : null;

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setFormError(null);

    const qty = Number(toAsciiDigits(qtyStr));
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('أدخل كمية صحيحة أكبر من صفر');
      return;
    }
    if (selectedProduct.stock !== null && qty > selectedProduct.stock) {
      setFormError(
        `الكمية المطلوبة (${qty}) أكبر من المتوفر في المخزون (${selectedProduct.stock})`
      );
      return;
    }
    const priceRaw = Number(toAsciiDigits(priceStr));
    if (!Number.isFinite(priceRaw) || priceRaw < 0 || priceStr.trim() === '') {
      setFormError('أدخل سعر القطعة المعتمد للإصلاح');
      return;
    }
    if (priceCurrency !== 'YER') {
      const rateCheck = Number(toAsciiDigits(exchangeRateStr));
      if (!Number.isFinite(rateCheck) || rateCheck <= 0) {
        setFormError('أدخل سعر صرف صحيح أكبر من صفر');
        return;
      }
    }

    const appliedYer = Math.round(convertToYer(priceRaw, priceCurrency, activeStageRate));

    onConfirmPart({
      product: selectedProduct,
      quantity: qty,
      appliedSellPrice: appliedYer,
      originalCurrency: priceCurrency,
      originalUnitPrice: priceRaw,
      exchangeRate: priceCurrency === 'YER' ? 1 : activeStageRate,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Package className="w-5 h-5 text-[#1A7F4B] shrink-0" />
            <h3 className="text-lg font-extrabold text-slate-900 truncate">
              {stage === 'browse'
                ? 'إضافة قطعة غيار من المخزون'
                : stage === 'similar'
                  ? 'تأكيد القطعة المطابقة'
                  : 'مراجعة السعر قبل الخصم'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Stage 1: Browse & Search Spare Parts */}
        {stage === 'browse' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-[14px]">
              <button
                type="button"
                onClick={() => setScope('spare_part')}
                className={`min-h-[40px] rounded-[10px] text-xs font-extrabold ${
                  scope === 'spare_part' ? 'bg-white text-[#1A7F4B] shadow-xs' : 'text-slate-600'
                }`}
              >
                قطع الغيار
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[40px] rounded-[10px] text-xs font-extrabold ${
                  scope === 'all' ? 'bg-white text-[#1A7F4B] shadow-xs' : 'text-slate-600'
                }`}
              >
                كل المخزون
              </button>
            </div>

            {scope === 'spare_part' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {SPARE_GROUP_CHIPS.map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setGroupFilter(grp)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 border ${
                      groupFilter === grp
                        ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {grp}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن قطعة غيار (مثال: موسفيت، مكثف، فيوز)..."
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowNewForm((v) => !v)}
                className="min-h-[48px] px-3 rounded-[14px] bg-emerald-50 text-[#1A7F4B] font-extrabold text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>قطعة جديدة</span>
              </button>
            </div>

            {showNewForm && (
              <form
                onSubmit={handleCreateQuickPart}
                className="bg-emerald-50/60 border border-emerald-200 rounded-[16px] p-3.5 space-y-2.5"
              >
                <p className="text-xs font-extrabold text-[#1A7F4B]">
                  إضافة قطعة جديدة للمخزون والاختيار
                </p>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="اسم القطعة (مثال: مكثف 400V 100uf)"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold"
                />
                <CurrencyRatePicker
                  currency={newPartCurrency}
                  onCurrencyChange={(next) => {
                    setNewPartCurrency(next);
                    if (next !== 'YER') {
                      setNewPartRateStr(String(getDefaultRateForCurrency(next)));
                    }
                  }}
                  exchangeRateStr={newPartRateStr}
                  onExchangeRateChange={setNewPartRateStr}
                  label="عملة التسعير"
                  compact
                />
                <div
                  className={`grid grid-cols-2 ${
                    isAccountantMode ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
                  } gap-2`}
                >
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="الوحدة"
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    placeholder="الكمية"
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                  />
                  {!isAccountantMode && (
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={newCost}
                      onChange={(e) => setNewCost(e.target.value)}
                      placeholder={`الشراء (${getCurrencyUnit(newPartCurrency)})`}
                      className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                    />
                  )}
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={newSell}
                    onChange={(e) => setNewSell(e.target.value)}
                    placeholder={`البيع (${getCurrencyUnit(newPartCurrency)})`}
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#1A7F4B] text-white text-xs font-extrabold"
                >
                  حفظ وإكمال
                </button>
              </form>
            )}

            <div className="max-h-[48vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-[16px]">
              {filteredProducts.length === 0 ? (
                <div className="p-5 text-center text-xs font-bold text-slate-500">
                  لا توجد قطع مطابقة — استخدم &quot;قطعة جديدة&quot; لإضافتها
                </div>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePickProduct(p)}
                    className="w-full px-3.5 py-3 bg-white hover:bg-emerald-50/40 text-right flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 truncate">{p.name}</p>
                      <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        المتوفر: {p.stock !== null ? `${p.stock} ${p.unit}` : 'غير محدد'}
                        {!isAccountantMode && (
                          <>
                            {' · '}الشراء: {p.costPrice !== null ? formatRiyal(p.costPrice) : '—'}
                          </>
                        )}{' '}
                        · البيع: {p.sellingPrice !== null ? formatRiyal(p.sellingPrice) : '—'}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-[#1A7F4B] text-xs font-extrabold shrink-0">
                      اختيار
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Stage 2: Similar Items Confirmation */}
        {stage === 'similar' && selectedProduct && (
          <div className="space-y-3">
            <div className="bg-amber-50 border border-amber-200 rounded-[14px] p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs font-bold text-amber-950 leading-relaxed">
                توجد قطع متشابهة في المخزون — أكد الصنف الصحيح تماماً قبل الخصم حتى لا تختلط المقاسات أو القدرات:
              </div>
            </div>

            <div className="space-y-2 max-h-[50vh] overflow-y-auto">
              {similarCandidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => enterPriceStage(cand)}
                  className={`w-full p-3.5 rounded-[14px] border text-right flex items-center justify-between gap-2 transition-colors ${
                    cand.id === selectedProduct.id
                      ? 'border-[#1A7F4B] bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900">{cand.name}</p>
                    <p className="text-[11px] font-semibold text-slate-600 tabular-nums mt-0.5">
                      المتوفر: {cand.stock !== null ? `${cand.stock} ${cand.unit}` : 'غير محدد'}
                      {!isAccountantMode && (
                        <>
                          {' · '}الشراء:{' '}
                          {cand.costPrice !== null ? `${formatRiyal(cand.costPrice)} ${currencyUnit}` : '—'}
                        </>
                      )}{' '}
                      · البيع المقترح:{' '}
                      {cand.sellingPrice !== null ? `${formatRiyal(cand.sellingPrice)} ${currencyUnit}` : '—'}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[#1A7F4B] text-white text-xs font-extrabold shrink-0">
                    تأكيد
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setStage('browse')}
              className="text-xs font-extrabold text-slate-600 inline-flex items-center gap-1"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرجوع لقائمة القطع</span>
            </button>
          </div>
        )}

        {/* Stage 3: Mandatory Stock + Cost + Suggested Selling Price Review & Manual Editable Price */}
        {stage === 'price' && selectedProduct && (
          <form onSubmit={handleConfirmSubmit} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-4 space-y-2.5">
              <div>
                <p className="text-[11px] font-bold text-slate-500">اسم القطعة المؤكدة</p>
                <p className="text-base font-extrabold text-slate-900">{selectedProduct.name}</p>
              </div>
              <div
                className={`grid ${
                  isAccountantMode ? 'grid-cols-2' : 'grid-cols-3'
                } gap-2 pt-1 text-center`}
              >
                <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500">الكمية المتوفرة</p>
                  <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {selectedProduct.stock !== null
                      ? `${selectedProduct.stock} ${selectedProduct.unit}`
                      : 'غير محددة'}
                  </p>
                </div>
                {!isAccountantMode && (
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <p className="text-[11px] font-bold text-slate-500">سعر الشراء</p>
                    <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {selectedProduct.costPrice !== null
                        ? `${formatRiyal(selectedProduct.costPrice)} ${currencyUnit}`
                        : 'غير مسجل'}
                    </p>
                  </div>
                )}
                <div className="bg-emerald-50 rounded-xl p-2.5 border border-emerald-200">
                  <p className="text-[11px] font-bold text-[#1A7F4B]">سعر البيع المقترح</p>
                  <p className="text-sm font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                    {selectedProduct.sellingPrice !== null
                      ? `${formatRiyal(selectedProduct.sellingPrice)} ${currencyUnit}`
                      : 'غير مسجل'}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3">
              <CurrencyRatePicker
                currency={priceCurrency}
                onCurrencyChange={handlePriceCurrencyChange}
                exchangeRateStr={exchangeRateStr}
                onExchangeRateChange={setExchangeRateStr}
                label="عملة مبلغ القطعة"
                compact
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  الكمية المستخدمة ({selectedProduct.unit}) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min={0.1}
                  step="any"
                  value={qtyStr}
                  onChange={(e) => {
                    setFormError(null);
                    setQtyStr(e.target.value);
                  }}
                  className="w-full min-h-[50px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  سعر القطعة ({getCurrencyUnit(priceCurrency)}) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min={0}
                  step="any"
                  value={priceStr}
                  onChange={(e) => {
                    setFormError(null);
                    setPriceStr(e.target.value);
                  }}
                  placeholder="أدخل السعر"
                  className="w-full min-h-[50px] px-3.5 rounded-[14px] border border-[#1A7F4B]/40 bg-emerald-50/40 text-lg font-extrabold text-slate-900 tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                />
                {priceCurrency !== 'YER' && convertedUnitPriceYer !== null && (
                  <p className="text-[11px] font-bold text-[#1A7F4B] tabular-nums">
                    المعادل: {formatRiyal(convertedUnitPriceYer, 'YER')} {currencyUnit}
                  </p>
                )}
              </div>
            </div>

            {convertedUnitPriceYer !== null && Number.isFinite(Number(toAsciiDigits(qtyStr))) && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs font-extrabold gap-2">
                <span className="text-[#1A7F4B]">إجمالي هذه القطعة على الزبون:</span>
                <div className="text-left tabular-nums">
                  <span className="text-base text-[#1A7F4B] block">
                    {formatRiyal(convertedUnitPriceYer * (Number(toAsciiDigits(qtyStr)) || 0), 'YER')}{' '}
                    {currencyUnit}
                  </span>
                  {priceCurrency !== 'YER' && Number.isFinite(rawPriceNum) && (
                    <span className="text-[11px] font-bold text-slate-600 block">
                      ({formatRiyal(rawPriceNum * (Number(toAsciiDigits(qtyStr)) || 0), priceCurrency)}{' '}
                      {getCurrencyUnit(priceCurrency)})
                    </span>
                  )}
                </div>
              </div>
            )}

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs font-extrabold">
                {formError}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStage('browse')}
                className="min-h-[52px] px-4 rounded-[14px] bg-slate-100 text-slate-700 font-extrabold text-xs"
              >
                رجوع
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[52px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <Check className="w-4 h-4" />
                <span>تأكيد وخصم من المخزون</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
