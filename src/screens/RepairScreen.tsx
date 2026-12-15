import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Wrench,
  Plus,
  Search,
  CheckCircle2,
  PackageCheck,
  X,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Pencil,
  Trash2,
  ReceiptText,
  UserPlus,
  AlertTriangle,
  Package,
  Phone,
  Calendar,
  Printer,
} from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  Product,
  ReceiptVoucher,
  RepairDeviceCategory,
  RepairOrder,
  RepairPartUsage,
  RepairStatus,
  convertFromYer,
  convertToYer,
  formatArabicFullDate,
  formatArabicTime,
  formatRiyal,
  getCurrencyUnit,
  getDefaultRateForCurrency,
  getPaymentMethodShort,
  getSavedExchangeRates,
} from '../types';
import { CurrencyRatePicker } from '../components/CurrencyRatePicker';
import { REPAIR_STATUS_META } from '../data/repairCatalog';
import { CustomerDebtSummary } from '../lib/debtLedger';
import {
  ConfirmedPartSelection,
  SimilarPartConfirmModal,
} from '../components/SimilarPartConfirmModal';
import {
  CreateVoucherInput,
  CreateVoucherResult,
  ReceiptVoucherModal,
} from '../components/ReceiptVoucherModal';
import { makeSafeId } from '../services/shopStore';
import { toAsciiDigits } from '../lib/smartPurchaseParser';

export interface CreateRepairPayload {
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceCategory: string;
  model: string;
  power: string;
  faultDescription: string;
  receivedAt: string;
  hasWarranty: boolean;
  warrantyDuration: string;
  parts: ConfirmedPartSelection[];
  repairFee: number;
  feeCurrency?: CurrencyCode;
  feeOriginalAmount?: number;
  feeExchangeRate?: number;
  notes: string;
}

interface RepairScreenProps {
  shopName: string;
  isAccountantMode?: boolean;
  repairs: RepairOrder[];
  repairCategories: RepairDeviceCategory[];
  customers: Customer[];
  products: Product[];
  receiptVouchers: ReceiptVoucher[];
  debtLedgers: Map<string, CustomerDebtSummary>;
  nextTrackingNumber: number;
  nextVoucherNumber: number;
  initialRepairId?: string | null;
  onClearInitialRepair?: () => void;
  onBackHome: () => void;
  onAddCustomer: (name: string, phone: string) => Customer;
  onUpsertProduct: (product: Product) => void;
  onUpsertCategory: (category: RepairDeviceCategory) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCreateRepair: (payload: CreateRepairPayload) => RepairOrder;
  onUpdateRepair: (repair: RepairOrder) => void;
  onAddPartToRepair: (repairId: string, selection: ConfirmedPartSelection) => void;
  onCreateVoucher: (input: CreateVoucherInput) => CreateVoucherResult;
  onReverseVoucher: (voucherId: string) => {
    ok: boolean;
    error?: string;
    reversalVoucher?: ReceiptVoucher;
  };
}

const STATUS_TABS: { id: RepairStatus; label: string }[] = [
  { id: 'under_repair', label: 'تحت التصليح' },
  { id: 'ready', label: 'جاهز' },
  { id: 'delivered', label: 'تم التسليم' },
  { id: 'cancelled', label: 'ملغي' },
];

export const RepairScreen: React.FC<RepairScreenProps> = ({
  shopName,
  isAccountantMode = false,
  repairs,
  repairCategories,
  customers,
  products,
  receiptVouchers,
  debtLedgers,
  nextTrackingNumber,
  nextVoucherNumber,
  initialRepairId = null,
  onClearInitialRepair,
  onBackHome,
  onAddCustomer,
  onUpsertProduct,
  onUpsertCategory,
  onDeleteCategory,
  onCreateRepair,
  onUpdateRepair,
  onAddPartToRepair,
  onCreateVoucher,
  onReverseVoucher,
}) => {
  const currencyUnit = getCurrencyUnit();
  const [statusFilter, setStatusFilter] = useState<RepairStatus>('under_repair');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRepairId, setActiveRepairId] = useState<string | null>(initialRepairId);

  // Category Management Modal
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCat, setEditingCat] = useState<RepairDeviceCategory | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // New Repair Intake Modal
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [intakeCustomerMode, setIntakeCustomerMode] = useState<'existing' | 'new'>('existing');
  const [intakeCustomerId, setIntakeCustomerId] = useState('');
  const [intakeNewCustName, setIntakeNewCustName] = useState('');
  const [intakeNewCustPhone, setIntakeNewCustPhone] = useState('');
  const [intakeCategory, setIntakeCategory] = useState('');
  const [intakeModel, setIntakeModel] = useState('');
  const [intakePower, setIntakePower] = useState('');
  const [intakeFault, setIntakeFault] = useState('');
  const [intakeDate, setIntakeDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });
  const [intakeHasWarranty, setIntakeHasWarranty] = useState(false);
  const [intakeWarrantyDuration, setIntakeWarrantyDuration] = useState('');
  const [intakeParts, setIntakeParts] = useState<ConfirmedPartSelection[]>([]);
  const [intakeRepairFeeStr, setIntakeRepairFeeStr] = useState('');
  const [intakeFeeCurrency, setIntakeFeeCurrency] = useState<CurrencyCode>('YER');
  const [intakeFeeRateStr, setIntakeFeeRateStr] = useState<string>(() =>
    String(getSavedExchangeRates().USD)
  );
  const [intakeNotes, setIntakeNotes] = useState('');
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [showIntakePartModal, setShowIntakePartModal] = useState(false);

  // Repair Sheet ("ورقة التصليح") interactive controls
  const [showSheetPartModal, setShowSheetPartModal] = useState(false);
  const [feeDraft, setFeeDraft] = useState('');
  const [sheetFeeCurrency, setSheetFeeCurrency] = useState<CurrencyCode>('YER');
  const [sheetFeeRateStr, setSheetFeeRateStr] = useState<string>(() =>
    String(getSavedExchangeRates().USD)
  );
  const [notesDraft, setNotesDraft] = useState('');
  const [feeSavedMsg, setFeeSavedMsg] = useState(false);
  const [confirmCancelRepair, setConfirmCancelRepair] = useState(false);
  const [showThermalStickerModal, setShowThermalStickerModal] = useState(false);

  // Receipt Voucher modal state
  const [voucherModalState, setVoucherModalState] = useState<{
    mode: 'create' | 'view';
    voucher?: ReceiptVoucher;
  } | null>(null);

  useEffect(() => {
    if (initialRepairId) {
      setActiveRepairId(initialRepairId);
      onClearInitialRepair?.();
    }
  }, [initialRepairId, onClearInitialRepair]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.isArchived),
    [customers]
  );

  const activeRepair = useMemo(
    () => repairs.find((r) => r.id === activeRepairId) ?? null,
    [repairs, activeRepairId]
  );

  useEffect(() => {
    if (activeRepair) {
      const savedFeeCurrency: CurrencyCode =
        activeRepair.feeCurrency && activeRepair.feeCurrency !== 'YER'
          ? activeRepair.feeCurrency
          : 'YER';
      const savedRate =
        savedFeeCurrency === 'YER'
          ? getSavedExchangeRates().USD
          : activeRepair.feeExchangeRate && activeRepair.feeExchangeRate > 0
            ? activeRepair.feeExchangeRate
            : getDefaultRateForCurrency(savedFeeCurrency);

      setSheetFeeCurrency(savedFeeCurrency);
      setSheetFeeRateStr(String(savedRate));
      if (savedFeeCurrency !== 'YER') {
        const origAmt =
          typeof activeRepair.feeOriginalAmount === 'number' && activeRepair.feeOriginalAmount >= 0
            ? activeRepair.feeOriginalAmount
            : convertFromYer(activeRepair.repairFee, savedFeeCurrency, savedRate);
        setFeeDraft(String(origAmt));
      } else {
        setFeeDraft(String(activeRepair.repairFee));
      }
      setNotesDraft(activeRepair.notes || '');
      setFeeSavedMsg(false);
      setConfirmCancelRepair(false);
    }
  }, [
    activeRepair?.id,
    activeRepair?.repairFee,
    activeRepair?.feeCurrency,
    activeRepair?.feeOriginalAmount,
    activeRepair?.feeExchangeRate,
    activeRepair?.notes,
  ]);

  const statusCounts = useMemo(() => {
    const counts: Record<RepairStatus, number> = {
      under_repair: 0,
      ready: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const r of repairs) {
      if (counts[r.status] !== undefined) {
        counts[r.status] += 1;
      }
    }
    return counts;
  }, [repairs]);

  const filteredRepairs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repairs
      .filter((r) => r.status === statusFilter)
      .filter((r) => {
        if (!q) return true;
        const tracking = `#${r.trackingNumber}`;
        return (
          tracking.includes(q) ||
          String(r.trackingNumber).includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.customerPhone.includes(q) ||
          r.deviceCategory.toLowerCase().includes(q) ||
          r.model.toLowerCase().includes(q) ||
          r.power.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  }, [repairs, statusFilter, searchQuery]);

  const openIntakeModal = () => {
    setIntakeCustomerMode(activeCustomers.length > 0 ? 'existing' : 'new');
    setIntakeCustomerId(activeCustomers[0]?.id ?? '');
    setIntakeNewCustName('');
    setIntakeNewCustPhone('');
    setIntakeCategory(repairCategories[0]?.name ?? 'انفرتر');
    setIntakeModel('');
    setIntakePower('');
    setIntakeFault('');
    const d = new Date();
    setIntakeDate(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
    );
    setIntakeHasWarranty(false);
    setIntakeWarrantyDuration('');
    setIntakeParts([]);
    setIntakeRepairFeeStr('');
    setIntakeFeeCurrency('YER');
    setIntakeFeeRateStr(String(getSavedExchangeRates().USD));
    setIntakeNotes('');
    setIntakeError(null);
    setShowIntakeModal(true);
  };

  const intakePartsTotal = useMemo(
    () =>
      intakeParts.reduce((sum, p) => sum + p.appliedSellPrice * p.quantity, 0),
    [intakeParts]
  );

  const activeIntakeFeeRate =
    intakeFeeCurrency === 'YER'
      ? 1
      : Math.max(
          0.01,
          Number(toAsciiDigits(intakeFeeRateStr)) || getDefaultRateForCurrency(intakeFeeCurrency)
        );

  const intakeRepairFeeRaw = useMemo(() => {
    const val = Number(toAsciiDigits(intakeRepairFeeStr));
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }, [intakeRepairFeeStr]);

  const intakeRepairFeeNum = useMemo(
    () =>
      intakeFeeCurrency === 'YER'
        ? Math.round(intakeRepairFeeRaw)
        : Math.round(convertToYer(intakeRepairFeeRaw, intakeFeeCurrency, activeIntakeFeeRate)),
    [intakeRepairFeeRaw, intakeFeeCurrency, activeIntakeFeeRate]
  );

  const handleIntakeFeeCurrencyChange = (nextCurrency: CurrencyCode) => {
    const nextRate = getDefaultRateForCurrency(nextCurrency);
    if (intakeRepairFeeStr.trim() !== '') {
      const converted =
        nextCurrency === 'YER'
          ? Math.round(intakeRepairFeeNum)
          : convertFromYer(intakeRepairFeeNum, nextCurrency, nextRate);
      setIntakeRepairFeeStr(String(converted));
    }
    setIntakeFeeCurrency(nextCurrency);
    if (nextCurrency !== 'YER') {
      setIntakeFeeRateStr(String(nextRate));
    }
  };

  const intakeTotalEstimate = intakePartsTotal + intakeRepairFeeNum;

  // Adjust displayed stock in intake parts modal by subtracting already-staged quantities
  const productsWithStagedDeduction = useMemo(() => {
    if (intakeParts.length === 0) return products;
    const stagedQty = new Map<string, number>();
    for (const item of intakeParts) {
      stagedQty.set(
        item.product.id,
        (stagedQty.get(item.product.id) ?? 0) + item.quantity
      );
    }
    return products.map((p) => {
      const used = stagedQty.get(p.id);
      if (!used || p.stock === null) return p;
      return { ...p, stock: Math.max(0, p.stock - used) };
    });
  }, [products, intakeParts]);

  const handleSubmitIntake = (e: React.FormEvent) => {
    e.preventDefault();
    setIntakeError(null);

    let resolvedCustomer: Customer | null = null;
    if (intakeCustomerMode === 'existing') {
      resolvedCustomer =
        activeCustomers.find((c) => c.id === intakeCustomerId) ?? null;
      if (!resolvedCustomer) {
        setIntakeError('اختر الزبون أو أنشئ زبوناً جديداً');
        return;
      }
    } else {
      const cleanName = intakeNewCustName.trim();
      if (!cleanName) {
        setIntakeError('أدخل اسم الزبون');
        return;
      }
      resolvedCustomer = onAddCustomer(cleanName, intakeNewCustPhone.trim());
    }

    if (!intakeCategory.trim()) {
      setIntakeError('اختر نوع الجهاز الرئيسي');
      return;
    }

    const now = new Date();
    const receivedIso = intakeDate
      ? new Date(
          `${intakeDate}T${String(now.getHours()).padStart(2, '0')}:${String(
            now.getMinutes()
          ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        ).toISOString()
      : now.toISOString();

    const created = onCreateRepair({
      customerId: resolvedCustomer.id,
      customerName: resolvedCustomer.name,
      customerPhone: resolvedCustomer.phone,
      deviceCategory: intakeCategory.trim(),
      model: intakeModel.trim(),
      power: intakePower.trim(),
      faultDescription: intakeFault.trim(),
      receivedAt: receivedIso,
      hasWarranty: intakeHasWarranty,
      warrantyDuration: intakeHasWarranty ? intakeWarrantyDuration.trim() : '',
      parts: intakeParts,
      repairFee: intakeRepairFeeNum,
      feeCurrency: intakeFeeCurrency,
      feeOriginalAmount: intakeRepairFeeRaw,
      feeExchangeRate: intakeFeeCurrency === 'YER' ? 1 : activeIntakeFeeRate,
      notes: intakeNotes.trim(),
    });

    setShowIntakeModal(false);
    setStatusFilter('under_repair');
    setActiveRepairId(created.id);
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    onUpsertCategory({
      id: makeSafeId('rcat'),
      name: clean,
      isDefault: false,
      updatedAt: new Date().toISOString(),
    });
    setNewCategoryName('');
  };

  const handleSaveEditedCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editingCatName.trim()) return;
    onUpsertCategory({
      ...editingCat,
      name: editingCatName.trim(),
      updatedAt: new Date().toISOString(),
    });
    setEditingCat(null);
    setEditingCatName('');
  };

  // ==================== REPAIR SHEET VIEW ("ورقة التصليح") ====================
  if (activeRepair) {
    const statusMeta = REPAIR_STATUS_META[activeRepair.status];
    const customer =
      customers.find((c) => c.id === activeRepair.customerId) ?? null;
    const ledger = debtLedgers.get(activeRepair.customerId);
    const customerRemaining = ledger?.remainingDebt ?? customer?.totalDebt ?? 0;

    const repairVouchers = receiptVouchers
      .filter(
        (v) =>
          v.repairId === activeRepair.id ||
          (v.customerId === activeRepair.customerId && v.repairId === null)
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt || b.paymentDate).getTime() -
          new Date(a.createdAt || a.paymentDate).getTime()
      );

    const directRepairPaid = receiptVouchers
      .filter((v) => v.repairId === activeRepair.id)
      .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    const deviceTitle = [
      activeRepair.deviceCategory,
      activeRepair.model,
      activeRepair.power,
    ]
      .filter(Boolean)
      .join(' · ');

    const activeSheetFeeRate =
      sheetFeeCurrency === 'YER'
        ? 1
        : Math.max(
            0.01,
            Number(toAsciiDigits(sheetFeeRateStr)) || getDefaultRateForCurrency(sheetFeeCurrency)
          );
    const feeDraftRawNum = Math.max(0, Number(toAsciiDigits(feeDraft)) || 0);
    const feeDraftYer =
      sheetFeeCurrency === 'YER'
        ? Math.round(feeDraftRawNum)
        : Math.round(convertToYer(feeDraftRawNum, sheetFeeCurrency, activeSheetFeeRate));

    const handleSheetFeeCurrencyChange = (nextCurrency: CurrencyCode) => {
      const nextRate = getDefaultRateForCurrency(nextCurrency);
      if (feeDraft.trim() !== '') {
        const converted =
          nextCurrency === 'YER'
            ? Math.round(feeDraftYer)
            : convertFromYer(feeDraftYer, nextCurrency, nextRate);
        setFeeDraft(String(converted));
      }
      setSheetFeeCurrency(nextCurrency);
      if (nextCurrency !== 'YER') {
        setSheetFeeRateStr(String(nextRate));
      }
    };

    const suggestedForeignPart = activeRepair.partsUsed.find(
      (p) => p.originalCurrency && p.originalCurrency !== 'YER'
    );
    const suggestedInvoiceCurrency: CurrencyCode =
      activeRepair.feeCurrency && activeRepair.feeCurrency !== 'YER'
        ? activeRepair.feeCurrency
        : suggestedForeignPart?.originalCurrency || 'YER';
    const suggestedExchangeRate: number | undefined =
      activeRepair.feeCurrency && activeRepair.feeCurrency !== 'YER'
        ? activeRepair.feeExchangeRate
        : suggestedForeignPart?.exchangeRate;

    const handleSaveFeeAndNotes = () => {
      const nextFeeRaw = Number(toAsciiDigits(feeDraft));
      const safeRaw =
        Number.isFinite(nextFeeRaw) && nextFeeRaw >= 0 ? nextFeeRaw : 0;
      const nextFeeYer =
        sheetFeeCurrency === 'YER'
          ? Math.round(safeRaw)
          : Math.round(convertToYer(safeRaw, sheetFeeCurrency, activeSheetFeeRate));
      const nextTotalCost = activeRepair.partsTotal + nextFeeYer;
      onUpdateRepair({
        ...activeRepair,
        repairFee: nextFeeYer,
        feeCurrency: sheetFeeCurrency,
        feeOriginalAmount: safeRaw,
        feeExchangeRate: sheetFeeCurrency === 'YER' ? 1 : activeSheetFeeRate,
        totalCost: nextTotalCost,
        notes: notesDraft.trim(),
        updatedAt: new Date().toISOString(),
      });
      setFeeSavedMsg(true);
      window.setTimeout(() => setFeeSavedMsg(false), 2000);
    };

    const handleChangeStatus = (nextStatus: RepairStatus) => {
      const nowIso = new Date().toISOString();
      onUpdateRepair({
        ...activeRepair,
        status: nextStatus,
        repairedAt:
          nextStatus === 'ready'
            ? activeRepair.repairedAt || nowIso
            : activeRepair.repairedAt,
        deliveredAt:
          nextStatus === 'delivered' ? nowIso : activeRepair.deliveredAt,
        updatedAt: nowIso,
      });
      setConfirmCancelRepair(false);
    };

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveRepairId(null)}
            className="min-h-[44px] px-3 rounded-[12px] bg-white shadow-xs text-slate-700 font-extrabold text-sm inline-flex items-center gap-2"
          >
            <ArrowRight className="w-4 h-4" />
            <span>رجوع لقائمة التصليح</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowThermalStickerModal(true)}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 active:scale-[0.98]"
            >
              <Printer className="w-4 h-4" />
              <span>ملصق الجهاز</span>
            </button>
            <span
              className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>

        {/* Device & Customer Header Card */}
        <div className="bg-white rounded-[18px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#1A7F4B]/10 text-[#1A7F4B] text-xs font-extrabold tabular-nums">
                  متابعة #{activeRepair.trackingNumber}
                </span>
                <span className="text-xs font-bold text-slate-500 inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatArabicFullDate(activeRepair.receivedAt)}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                {deviceTitle || activeRepair.deviceCategory}
              </h2>
            </div>

            {activeRepair.hasWarranty ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-[#1A7F4B] border border-emerald-200 text-xs font-extrabold shrink-0">
                <ShieldCheck className="w-4 h-4" />
                <span>ضمان {activeRepair.warrantyDuration || 'موجود'}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold shrink-0">
                <ShieldOff className="w-3.5 h-3.5" />
                <span>بدون ضمان</span>
              </span>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-slate-500">الزبون</p>
              <p className="text-sm font-extrabold text-slate-900">
                {activeRepair.customerName}
              </p>
            </div>
            {activeRepair.customerPhone && (
              <a
                href={`tel:${activeRepair.customerPhone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-extrabold text-slate-700 tabular-nums"
              >
                <Phone className="w-3.5 h-3.5 text-[#1A7F4B]" />
                <span>{activeRepair.customerPhone}</span>
              </a>
            )}
          </div>

          {activeRepair.faultDescription && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-[14px] p-3">
              <p className="text-[11px] font-extrabold text-amber-800">وصف العطل</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">
                {activeRepair.faultDescription}
              </p>
            </div>
          )}

          {/* Customer Financial Snapshot */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
              <p className="text-[11px] font-bold text-slate-500">تكلفة هذا التصليح</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatRiyal(activeRepair.totalCost)} {currencyUnit}
              </p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
              <p className="text-[11px] font-bold text-[#1A7F4B]">المستلم لهذا الجهاز</p>
              <p className="text-sm sm:text-base font-extrabold text-[#1A7F4B] tabular-nums mt-0.5">
                {formatRiyal(Math.max(0, directRepairPaid))} {currencyUnit}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
              <p className="text-[11px] font-bold text-slate-500">إجمالي حساب الزبون</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatRiyal(ledger?.totalDebt ?? activeRepair.totalCost)} {currencyUnit}
              </p>
            </div>
            <div
              className={`rounded-xl p-2.5 border ${
                customerRemaining > 0
                  ? 'bg-red-50 border-red-200'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <p
                className={`text-[11px] font-bold ${
                  customerRemaining > 0 ? 'text-red-700' : 'text-[#1A7F4B]'
                }`}
              >
                باقي عليه الكلي
              </p>
              <p
                className={`text-sm sm:text-base font-extrabold tabular-nums mt-0.5 ${
                  customerRemaining > 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                }`}
              >
                {customerRemaining > 0
                  ? `${formatRiyal(customerRemaining)} ${currencyUnit}`
                  : 'مسدد (0)'}
              </p>
            </div>
          </div>
        </div>

        {/* Parts Used Section ("القطع المستخدمة") */}
        <div className="bg-white rounded-[18px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                القطع المستخدمة ({activeRepair.partsUsed.length})
              </h3>
              <p className="text-xs font-semibold text-slate-500 tabular-nums">
                إجمالي القطع: {formatRiyal(activeRepair.partsTotal)} {currencyUnit}
              </p>
            </div>

            {activeRepair.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setShowSheetPartModal(true)}
                className="min-h-[44px] px-3.5 rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة قطعة من المخزون</span>
              </button>
            )}
          </div>

          {activeRepair.partsUsed.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-4 text-center text-xs font-bold text-slate-500">
              لم تُضف قطع غيار لهذا الجهاز بعد
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-[14px] overflow-hidden">
              {activeRepair.partsUsed.map((part: RepairPartUsage) => (
                <div
                  key={part.id}
                  className="px-3.5 py-3 bg-white flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {part.partName}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      الكمية: {part.quantity} {part.unit} × سعر القطعة{' '}
                      {formatRiyal(part.appliedSellPrice)} {currencyUnit}
                      {part.originalCurrency &&
                        part.originalCurrency !== 'YER' &&
                        typeof part.originalUnitPrice === 'number' &&
                        typeof part.exchangeRate === 'number' && (
                          <span className="text-[#1A7F4B] font-bold mr-1">
                            ({formatRiyal(part.originalUnitPrice, part.originalCurrency)}{' '}
                            {getCurrencyUnit(part.originalCurrency)} × {part.exchangeRate})
                          </span>
                        )}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold text-[#1A7F4B] tabular-nums shrink-0">
                    {formatRiyal(part.totalSelling)} {currencyUnit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Repair Fee ("أجرة الإصلاح") & Total Cost Card */}
        <div className="bg-white rounded-[18px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3.5">
          <h3 className="text-base font-extrabold text-slate-900">
            أجرة الإصلاح والإجمالي
          </h3>

          <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3">
            <CurrencyRatePicker
              currency={sheetFeeCurrency}
              onCurrencyChange={handleSheetFeeCurrencyChange}
              exchangeRateStr={sheetFeeRateStr}
              onExchangeRateChange={setSheetFeeRateStr}
              disabled={activeRepair.status === 'cancelled'}
              label="عملة أجرة الإصلاح"
              compact
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700">
                أجرة الإصلاح ({getCurrencyUnit(sheetFeeCurrency)})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={activeRepair.status === 'cancelled'}
                value={feeDraft}
                onChange={(e) => setFeeDraft(e.target.value)}
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-lg font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
              />
              {sheetFeeCurrency !== 'YER' && (
                <p className="text-[11px] font-bold text-[#1A7F4B] tabular-nums">
                  المعادل باليمني: {formatRiyal(feeDraftYer, 'YER')} {currencyUnit}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700">
                ملاحظات الفحص / الإصلاح
              </label>
              <input
                type="text"
                disabled={activeRepair.status === 'cancelled'}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="مثال: تم فحص الدائرة وتجربة الحمل"
                className="w-full min-h-[50px] px-4 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
              />
            </div>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-[14px] p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-700 tabular-nums">
              القطع ({formatRiyal(activeRepair.partsTotal)}) + أجرة الإصلاح (
              {formatRiyal(feeDraftYer)})
            </div>
            <div className="text-lg font-extrabold text-[#1A7F4B] tabular-nums">
              الإجمالي:{' '}
              {formatRiyal(activeRepair.partsTotal + feeDraftYer)}{' '}
              {currencyUnit}
            </div>
          </div>

          {activeRepair.status !== 'cancelled' && (
            <button
              type="button"
              onClick={handleSaveFeeAndNotes}
              className="w-full min-h-[48px] rounded-[14px] bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {feeSavedMsg
                  ? 'تم تحديث أجرة الإصلاح وحساب الزبون'
                  : 'حفظ أجرة الإصلاح والملاحظات'}
              </span>
            </button>
          )}
        </div>

        {/* Workflow Status Actions + Receipt Voucher Button */}
        <div className="bg-white rounded-[18px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeRepair.status === 'under_repair' && (
              <button
                type="button"
                onClick={() => handleChangeStatus('ready')}
                className="min-h-[52px] rounded-[14px] bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>تم التصليح</span>
              </button>
            )}

            {(activeRepair.status === 'under_repair' ||
              activeRepair.status === 'ready') && (
              <button
                type="button"
                onClick={() => handleChangeStatus('delivered')}
                className="min-h-[52px] rounded-[14px] bg-[#1A7F4B] text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <PackageCheck className="w-5 h-5" />
                <span>تم التسليم</span>
              </button>
            )}

            <button
              type="button"
              disabled={customerRemaining <= 0 || !customer}
              onClick={() => setVoucherModalState({ mode: 'create' })}
              className={`min-h-[52px] rounded-[14px] bg-emerald-50 border border-[#1A7F4B]/30 text-[#1A7F4B] font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed ${
                activeRepair.status === 'delivered' ||
                activeRepair.status === 'cancelled'
                  ? 'sm:col-span-2'
                  : ''
              }`}
            >
              <ReceiptText className="w-5 h-5" />
              <span>
                {customerRemaining > 0
                  ? `سند قبض جديد (#${nextVoucherNumber})`
                  : 'الحساب مسدد بالكامل'}
              </span>
            </button>
          </div>

          {activeRepair.status !== 'cancelled' &&
            activeRepair.status !== 'delivered' && (
              <div>
                {!confirmCancelRepair ? (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelRepair(true)}
                    className="w-full min-h-[44px] rounded-[12px] bg-red-50 text-red-700 font-extrabold text-xs"
                  >
                    إلغاء أمر التصليح
                  </button>
                ) : (
                  <div className="bg-red-50 border border-red-200 rounded-[14px] p-3 space-y-2">
                    <p className="text-xs font-extrabold text-red-900">
                      هل تريد إلغاء أمر التصليح؟ لن تُحتسب تكلفته في مديونية الزبون.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleChangeStatus('cancelled')}
                        className="min-h-[42px] rounded-xl bg-red-600 text-white text-xs font-extrabold"
                      >
                        تأكيد الإلغاء
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelRepair(false)}
                        className="min-h-[42px] rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-extrabold"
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
            onClick={() => setShowThermalStickerModal(true)}
            className="w-full min-h-[48px] rounded-[14px] bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة ملصق الجهاز (طابعة حرارية)</span>
          </button>
        </div>

        {/* Receipt Vouchers Linked to this Repair / Customer */}
        <div className="bg-white rounded-[18px] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900">
              سندات القبض ({repairVouchers.length})
            </h3>
          </div>

          {repairVouchers.length === 0 ? (
            <p className="text-xs font-semibold text-slate-500">
              لا توجد سندات قبض مسجلة لهذا الزبون بعد
            </p>
          ) : (
            <div className="space-y-2">
              {repairVouchers.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() =>
                    setVoucherModalState({ mode: 'view', voucher: v })
                  }
                  className={`w-full rounded-[14px] p-3.5 border text-right flex items-center justify-between gap-3 ${
                    v.isReversal
                      ? 'bg-red-50/60 border-red-200'
                      : v.reversedByVoucherNumber
                        ? 'bg-slate-50 border-slate-200 opacity-85'
                        : 'bg-emerald-50/50 border-emerald-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {v.isReversal
                          ? `قيد عكسي #${v.voucherNumber}`
                          : `سند قبض #${v.voucherNumber}`}
                      </span>
                      {v.reversedByVoucherNumber && (
                        <span className="px-2 py-0.5 rounded-lg bg-red-100 text-red-700 text-[10px] font-extrabold">
                          ملغي بقيد عكسي رقم {v.reversedByVoucherNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5 truncate">
                      {getPaymentMethodShort(v.paymentMethod)} ·{' '}
                      {formatArabicFullDate(v.paymentDate)} ·{' '}
                      {formatArabicTime(v.createdAt)} ·{' '}
                      {v.reasonLabel || 'سداد'}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-extrabold tabular-nums shrink-0 ${
                      v.amount < 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                    }`}
                  >
                    {v.amount > 0 ? '+' : ''}
                    {formatRiyal(v.amount)} {currencyUnit}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {showSheetPartModal && (
          <SimilarPartConfirmModal
            products={products}
            isAccountantMode={isAccountantMode}
            onUpsertProduct={onUpsertProduct}
            onConfirmPart={(selection) => {
              onAddPartToRepair(activeRepair.id, selection);
              setShowSheetPartModal(false);
            }}
            onClose={() => setShowSheetPartModal(false)}
          />
        )}

        {voucherModalState && customer && (
          <ReceiptVoucherModal
            mode={voucherModalState.mode}
            shopName={shopName}
            nextVoucherNumber={nextVoucherNumber}
            initialVoucher={voucherModalState.voucher ?? null}
            customer={customer}
            customerRemainingDebt={customerRemaining}
            defaultRepairId={activeRepair.id}
            defaultReasonLabel={`إصلاح ${activeRepair.deviceCategory}${
              activeRepair.power ? ` ${activeRepair.power}` : ''
            }`}
            defaultInvoiceCurrency={suggestedInvoiceCurrency}
            defaultExchangeRate={suggestedExchangeRate}
            onCreateVoucher={onCreateVoucher}
            onReverseVoucher={onReverseVoucher}
            onClose={() => setVoucherModalState(null)}
          />
        )}

        {showThermalStickerModal && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 print:bg-transparent print:p-0">
            <div
              id="thermal-sticker-print-area"
              className="bg-white text-slate-900 w-full max-w-sm rounded-[20px] p-6 space-y-4 shadow-2xl border-2 border-slate-900"
              dir="rtl"
            >
              <div className="text-center pb-3 border-b-2 border-dashed border-slate-300 space-y-1">
                <h3 className="text-lg font-black tracking-tight">{shopName}</h3>
                <p className="text-xs font-bold text-slate-600">ملصق فني لصيانة الأجهزة</p>
              </div>

              <div className="space-y-2 text-sm font-extrabold">
                <div className="flex justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 shrink-0">رقم المتابعة:</span>
                  <span className="text-lg text-emerald-700 tabular-nums">
                    #{activeRepair.trackingNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 shrink-0">اسم الزبون:</span>
                  <span className="text-left break-words">{activeRepair.customerName}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 shrink-0">مواصفات الجهاز:</span>
                  <span className="text-left break-words">
                    {[activeRepair.deviceCategory, activeRepair.power]
                      .filter(Boolean)
                      .join(' - ') || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 shrink-0">الرقم التسلسلي:</span>
                  <span className="tabular-nums font-mono text-left break-all">
                    {activeRepair.model || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pb-1">
                  <span className="text-slate-500 shrink-0">تاريخ الاستلام:</span>
                  <span className="text-xs tabular-nums">
                    {formatArabicFullDate(activeRepair.receivedAt)}
                  </span>
                </div>
              </div>

              <div className="no-print pt-3 border-t-2 border-dashed border-slate-300 flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة الملصق</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowThermalStickerModal(false)}
                  className="min-h-[48px] px-4 rounded-xl bg-slate-100 text-slate-700 font-extrabold text-sm"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== MAIN REPAIR LIST & INTAKE VIEW ====================
  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] px-3 rounded-[12px] bg-white shadow-xs text-slate-700 font-extrabold text-sm inline-flex items-center gap-2"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرئيسية</span>
        </button>

        <button
          type="button"
          onClick={() => setShowCategoriesModal(true)}
          className="min-h-[44px] px-3.5 rounded-[12px] bg-white border border-slate-200 text-slate-800 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#1A7F4B]" />
          <span>الأصناف الرئيسية ({repairCategories.length})</span>
        </button>
      </div>

      {/* Primary Action CTA */}
      <button
        type="button"
        onClick={openIntakeModal}
        className="w-full h-[60px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg sm:text-xl flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(26,127,75,0.25)] active:scale-[0.98] transition-transform"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
        <span>استلام جهاز جديد</span>
      </button>

      {/* Search Box */}
      <div className="relative">
        <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث برقم المتابعة، اسم الزبون، الجوال، أو نوع الجهاز..."
          className="w-full min-h-[50px] pr-11 pl-4 rounded-[16px] bg-white border border-slate-200 text-sm font-semibold focus:outline-none focus:border-[#1A7F4B]"
        />
      </div>

      {/* 4 Status Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[44px] px-2 rounded-[12px] text-xs font-extrabold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#1A7F4B] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label} ({statusCounts[tab.id]})
            </button>
          );
        })}
      </div>

      {/* Repairs List */}
      {filteredRepairs.length === 0 ? (
        <div className="bg-white rounded-[16px] p-8 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
          <Wrench className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-base font-extrabold text-slate-700">
            لا توجد أجهزة في قسم &quot;{REPAIR_STATUS_META[statusFilter].label}&quot;
          </p>
          <p className="text-xs sm:text-sm text-slate-500">
            اضغط على &quot;استلام جهاز جديد&quot; لتسجيل أول جهاز وفتح ورقة التصليح
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRepairs.map((repair) => {
            const meta = REPAIR_STATUS_META[repair.status];
            const deviceDesc = [repair.deviceCategory, repair.model, repair.power]
              .filter(Boolean)
              .join(' · ');
            return (
              <button
                key={repair.id}
                type="button"
                onClick={() => setActiveRepairId(repair.id)}
                className="w-full bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] text-right flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-[#1A7F4B] text-[11px] font-extrabold tabular-nums">
                      #{repair.trackingNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                    >
                      {meta.label}
                    </span>
                    {repair.hasWarranty && (
                      <span className="text-[11px] font-bold text-[#1A7F4B]">
                        ضمان
                      </span>
                    )}
                  </div>

                  <p className="text-base font-extrabold text-slate-900 truncate">
                    {deviceDesc}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 truncate">
                    {repair.customerName} · {formatArabicFullDate(repair.receivedAt)}
                    {repair.partsUsed.length > 0
                      ? ` · ${repair.partsUsed.length} قطع`
                      : ''}
                  </p>
                </div>

                <div className="text-left shrink-0">
                  <p className="text-base font-extrabold text-slate-900 tabular-nums">
                    {formatRiyal(repair.totalCost)} {currencyUnit}
                  </p>
                  <span className="text-[11px] font-bold text-[#1A7F4B]">
                    فتح ورقة التصليح
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== DEVICE INTAKE MODAL ==================== */}
      {showIntakeModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitIntake}
            className="bg-white w-full sm:max-w-xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    استلام جهاز للتصليح
                  </h3>
                  <p className="text-xs font-bold text-[#1A7F4B] tabular-nums">
                    رقم المتابعة التلقائي: #{nextTrackingNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIntakeModal(false)}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Customer Selection / Auto Link with زبائني */}
            <div className="bg-slate-50 border border-slate-200 rounded-[16px] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  بيانات الزبون (تربط تلقائياً مع زبائني)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setIntakeCustomerMode((m) =>
                      m === 'existing' ? 'new' : 'existing'
                    )
                  }
                  className="text-xs font-extrabold text-[#1A7F4B] inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {intakeCustomerMode === 'existing'
                      ? 'زبون جديد +'
                      : 'اختيار من زبائني'}
                  </span>
                </button>
              </div>

              {intakeCustomerMode === 'existing' ? (
                <select
                  value={intakeCustomerId}
                  onChange={(e) => setIntakeCustomerId(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] border border-slate-200 bg-white text-sm font-bold focus:outline-none focus:border-[#1A7F4B]"
                >
                  <option value="">اختر الزبون...</option>
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={intakeNewCustName}
                    onChange={(e) => setIntakeNewCustName(e.target.value)}
                    placeholder="اسم الزبون *"
                    className="w-full min-h-[46px] px-3.5 rounded-[12px] border border-slate-200 bg-white text-sm font-bold"
                  />
                  <input
                    type="tel"
                    value={intakeNewCustPhone}
                    onChange={(e) => setIntakeNewCustPhone(e.target.value)}
                    placeholder="رقم التلفون"
                    className="w-full min-h-[46px] px-3.5 rounded-[12px] border border-slate-200 bg-white text-sm font-bold tabular-nums"
                  />
                </div>
              )}
            </div>

            {/* Device Category + Model + Power */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  الصنف الرئيسي للجهاز *
                </label>
                <select
                  value={intakeCategory}
                  onChange={(e) => setIntakeCategory(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold focus:outline-none focus:border-[#1A7F4B]"
                >
                  {repairCategories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-slate-700">
                    الرقم التسلسلي
                  </label>
                  <input
                    type="text"
                    value={intakeModel}
                    onChange={(e) => setIntakeModel(e.target.value)}
                    placeholder="مثال: SN-847291"
                    className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-slate-700">
                    الموديل والمواصفات
                  </label>
                  <input
                    type="text"
                    value={intakePower}
                    onChange={(e) => setIntakePower(e.target.value)}
                    placeholder="مثال: Voltronic / 3 كيلو"
                    className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Fault Description & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  وصف العطل
                </label>
                <input
                  type="text"
                  value={intakeFault}
                  onChange={(e) => setIntakeFault(e.target.value)}
                  placeholder="مثال: لا يخرج كهرباء / فصل شحن"
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  تاريخ الاستلام
                </label>
                <input
                  type="date"
                  value={intakeDate}
                  onChange={(e) => setIntakeDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold tabular-nums"
                />
              </div>
            </div>

            {/* Warranty */}
            <div className="bg-slate-50 border border-slate-200 rounded-[14px] p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIntakeHasWarranty(false)}
                  className={`min-h-[42px] rounded-xl text-xs font-extrabold border ${
                    !intakeHasWarranty
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  بدون ضمان
                </button>
                <button
                  type="button"
                  onClick={() => setIntakeHasWarranty(true)}
                  className={`min-h-[42px] rounded-xl text-xs font-extrabold border ${
                    intakeHasWarranty
                      ? 'bg-[#1A7F4B] text-white border-[#1A7F4B]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  يوجد ضمان
                </button>
              </div>
              {intakeHasWarranty && (
                <input
                  type="text"
                  value={intakeWarrantyDuration}
                  onChange={(e) => setIntakeWarrantyDuration(e.target.value)}
                  placeholder="مدة الضمان (مثال: شهر / 3 أشهر)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                />
              )}
            </div>

            {/* Cost Builder: Parts + أجرة الإصلاح = الإجمالي */}
            <div className="bg-emerald-50/50 border border-emerald-200 rounded-[16px] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  التكلفة التقديرية (قطع الغيار + أجرة الإصلاح)
                </span>
                <button
                  type="button"
                  onClick={() => setShowIntakePartModal(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-[#1A7F4B] text-white text-xs font-extrabold inline-flex items-center gap-1"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>إضافة قطعة</span>
                </button>
              </div>

              {intakeParts.length > 0 && (
                <div className="space-y-1.5">
                  {intakeParts.map((part, idx) => (
                    <div
                      key={`${part.product.id}_${idx}`}
                      className="bg-white rounded-xl px-3 py-2 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-slate-900 truncate">
                          {part.product.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                          {part.quantity} {part.product.unit} ×{' '}
                          {formatRiyal(part.appliedSellPrice)} ={' '}
                          {formatRiyal(part.appliedSellPrice * part.quantity)} {currencyUnit}
                          {part.originalCurrency &&
                            part.originalCurrency !== 'YER' &&
                            typeof part.originalUnitPrice === 'number' &&
                            typeof part.exchangeRate === 'number' && (
                              <span className="text-[#1A7F4B] font-bold mr-1">
                                ({formatRiyal(part.originalUnitPrice, part.originalCurrency)}{' '}
                                {getCurrencyUnit(part.originalCurrency)} × {part.exchangeRate})
                              </span>
                            )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setIntakeParts((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="إزالة"
                        className="p-1.5 text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-white border border-emerald-200 rounded-xl p-2.5">
                <CurrencyRatePicker
                  currency={intakeFeeCurrency}
                  onCurrencyChange={handleIntakeFeeCurrencyChange}
                  exchangeRateStr={intakeFeeRateStr}
                  onExchangeRateChange={setIntakeFeeRateStr}
                  label="عملة أجرة الإصلاح"
                  compact
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold text-slate-700">
                    سعر القطع ({currencyUnit})
                  </label>
                  <div className="min-h-[46px] px-3 rounded-xl bg-white border border-slate-200 flex items-center text-sm font-extrabold text-slate-800 tabular-nums">
                    {formatRiyal(intakePartsTotal)} {currencyUnit}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold text-slate-700">
                    أجرة الإصلاح ({getCurrencyUnit(intakeFeeCurrency)})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={intakeRepairFeeStr}
                    onChange={(e) => setIntakeRepairFeeStr(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 bg-white text-base font-extrabold tabular-nums focus:outline-none focus:border-[#1A7F4B]"
                  />
                  {intakeFeeCurrency !== 'YER' && intakeRepairFeeNum > 0 && (
                    <p className="text-[11px] font-bold text-[#1A7F4B] tabular-nums">
                      = {formatRiyal(intakeRepairFeeNum, 'YER')} {currencyUnit}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-emerald-200 text-sm font-extrabold text-[#1A7F4B]">
                <span>الإجمالي المعتمد:</span>
                <span className="text-lg tabular-nums">
                  {formatRiyal(intakeTotalEstimate)} {currencyUnit}
                </span>
              </div>
            </div>

            <input
              type="text"
              value={intakeNotes}
              onChange={(e) => setIntakeNotes(e.target.value)}
              placeholder="ملاحظة إضافية (اختياري)"
              className="w-full min-h-[46px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-xs font-semibold"
            />

            {intakeError && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 flex items-center gap-2 text-xs font-extrabold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{intakeError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[54px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base shadow-[0_4px_14px_rgba(26,127,75,0.22)] active:scale-[0.98]"
            >
              استلام واعتماد الطلب (#{nextTrackingNumber})
            </button>
          </form>
        </div>
      )}

      {showIntakePartModal && (
        <SimilarPartConfirmModal
          products={productsWithStagedDeduction}
          isAccountantMode={isAccountantMode}
          onUpsertProduct={onUpsertProduct}
          onConfirmPart={(selection) => {
            setIntakeParts((prev) => [...prev, selection]);
            setShowIntakePartModal(false);
          }}
          onClose={() => setShowIntakePartModal(false)}
        />
      )}

      {/* ==================== MANAGE MAIN DEVICE CATEGORIES MODAL ==================== */}
      {showCategoriesModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-slate-900">
                الأصناف الرئيسية للأجهزة
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCategoriesModal(false);
                  setEditingCat(null);
                }}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleAddCategory} className="flex items-center gap-2">
              <input
                type="text"
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="إضافة صنف جهاز جديد..."
                className="flex-1 min-h-[48px] px-3.5 rounded-[14px] border border-slate-200 bg-slate-50 text-sm font-bold"
              />
              <button
                type="submit"
                className="min-h-[48px] px-4 rounded-[14px] bg-[#1A7F4B] text-white text-xs font-extrabold shrink-0"
              >
                إضافة
              </button>
            </form>

            {editingCat && (
              <form
                onSubmit={handleSaveEditedCategory}
                className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  required
                  value={editingCatName}
                  onChange={(e) => setEditingCatName(e.target.value)}
                  className="flex-1 min-h-[42px] px-3 rounded-lg border border-slate-200 bg-white text-sm font-bold"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-3 rounded-lg bg-[#1A7F4B] text-white text-xs font-extrabold"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCat(null)}
                  className="min-h-[42px] px-2.5 rounded-lg bg-white text-slate-600 text-xs font-bold"
                >
                  إلغاء
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-[16px] max-h-[50vh] overflow-y-auto">
              {repairCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <span className="text-sm font-extrabold text-slate-800 truncate">
                    {cat.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(cat);
                        setEditingCatName(cat.name);
                      }}
                      aria-label="تعديل الصنف"
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      aria-label="حذف الصنف"
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-red-50 text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
