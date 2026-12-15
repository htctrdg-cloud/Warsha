import {
  CurrencyCode,
  CurrencyTotals,
  emptyCurrencyTotals,
  formatCurrencyTotals,
  formatCurrencyValue,
  getActiveCurrency,
  getCurrencyUnit,
} from './lib/currency';
export type { CurrencyCode, CurrencyTotals, ExchangeRates } from './lib/currency';
export {
  CURRENCIES,
  DEFAULT_EXCHANGE_RATES,
  convertFromYer,
  convertToYer,
  emptyCurrencyTotals,
  formatCurrencyTotals,
  formatCurrencyValue,
  getActiveCurrency,
  getCurrencyMeta,
  getCurrencyUnit,
  getDefaultRateForCurrency,
  getSavedExchangeRates,
  isValidCurrencyCode,
  saveExchangeRates,
  setActiveCurrency,
} from './lib/currency';

export type AppScreen = 'home' | 'customers' | 'new_sale' | 'products' | 'debts' | 'history';
export type ActiveView = AppScreen | 'repairs';

export type ProductCategory = 'spare_part';
export type DepartmentType = 'repair' | 'direct_parts';

export type RepairStatus = 'under_repair' | 'ready' | 'delivered' | 'cancelled';

export interface RepairDeviceCategory {
  id: string;
  name: string;
  isDefault?: boolean;
  updatedAt: string;
}

export interface RepairPartUsage {
  id: string;
  productId: string;
  partName: string;
  unit: string;
  quantity: number;
  costPriceAtTime: number | null;
  suggestedSellPrice: number | null;
  appliedSellPrice: number;
  totalSelling: number;
  totalCost: number;
  originalCurrency?: CurrencyCode;
  originalUnitPrice?: number;
  exchangeRate?: number;
  addedAt: string;
}

export interface RepairOrder {
  id: string;
  trackingNumber: number;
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
  partsUsed: RepairPartUsage[];
  partsTotal: number;
  repairFee: number;
  feeCurrency?: CurrencyCode;
  feeOriginalAmount?: number;
  feeExchangeRate?: number;
  totalCost: number;
  status: RepairStatus;
  repairedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  updatedAt: string;
}

export interface ReceiptVoucher {
  id: string;
  voucherNumber: number;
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
  isReversal: boolean;
  reversesVoucherId: string | null;
  reversesVoucherNumber: number | null;
  reversedByVoucherId: string | null;
  reversedByVoucherNumber: number | null;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod =
  | 'cash'
  | 'jeeb'
  | 'onecash'
  | 'kuraimi'
  | 'mfloos'
  | 'bank'
  | 'other';

export interface PaymentMethodMeta {
  id: PaymentMethod;
  label: string;
  shortLabel: string;
  isWallet: boolean;
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
  { id: 'cash', label: 'نقدي', shortLabel: 'نقدي', isWallet: false },
  { id: 'jeeb', label: 'محفظة جيب', shortLabel: 'جيب', isWallet: true },
  { id: 'onecash', label: 'ون كاش OneCash', shortLabel: 'ون كاش', isWallet: true },
  { id: 'kuraimi', label: 'الكريمي جوالي', shortLabel: 'الكريمي', isWallet: true },
  { id: 'mfloos', label: 'أم فلوس', shortLabel: 'أم فلوس', isWallet: true },
  { id: 'bank', label: 'تحويل', shortLabel: 'تحويل', isWallet: true },
  { id: 'other', label: 'أخرى', shortLabel: 'أخرى', isWallet: false },
];

export function getPaymentMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.id === method)?.label ?? 'نقدي';
}

export function getPaymentMethodShort(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.id === method)?.shortLabel ?? 'نقدي';
}

export function isWalletPayment(method: PaymentMethod): boolean {
  return PAYMENT_METHODS.find((m) => m.id === method)?.isWallet ?? false;
}

export interface Product {
  id: string;
  name: string;
  unit: string;
  note: string;
  costPrice: number | null;
  sellingPrice: number | null;
  priceCurrency?: CurrencyCode;
  stock: number | null;
  inventoryCategory?: ProductCategory;
  isCustom?: boolean;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  totalDebt: number;
  lastPaymentDate: string | null;
  isBlocked: boolean;
  isArchived: boolean;
  updatedAt: string;
}

export interface SaleItem {
  productId: string;
  name: string;
  unit: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  totalCost: number;
  totalSelling: number;
  profit: number;
}

export interface Sale {
  id: string;
  customerId: string | null;
  customerName: string;
  totalSelling: number;
  totalCost: number;
  totalProfit: number;
  paid: number;
  remaining: number;
  paymentMethod: PaymentMethod;
  transferNote: string;
  manualNote: string;
  itemsSummary: string;
  itemsList: SaleItem[];
  department?: DepartmentType;
  currency?: CurrencyCode;
  date: string;
  isDebt: boolean;
  updatedAt: string;
}

export interface Payment {
  id: string;
  customerId: string;
  amount: number;
  currency?: CurrencyCode;
  paymentMethod: PaymentMethod;
  date: string;
  note: string;
  isForgiven: boolean;
  updatedAt: string;
}

export interface PurchaseAdjustment {
  productId?: string;
  name: string;
  quantity: number;
  isNew?: boolean;
}

export interface Purchase {
  id: string;
  amount: number;
  note: string;
  adjustedItems?: PurchaseAdjustment[];
  ignoredItems?: string[];
  department?: DepartmentType;
  date: string;
  updatedAt: string;
}

export interface ClosedDaySaleSnapshot {
  id: string;
  customerName: string;
  totalSelling: number;
  totalProfit: number;
  paid: number;
  remaining: number;
  paymentMethod: PaymentMethod;
  itemsSummary: string;
  manualNote: string;
  department?: DepartmentType;
  date: string;
}

export interface ClosedDayPurchaseSnapshot {
  id: string;
  amount: number;
  note: string;
  adjustedItems?: PurchaseAdjustment[];
  ignoredItems?: string[];
  department?: DepartmentType;
  date: string;
}

export interface ClosedDayPaymentSnapshot {
  id: string;
  customerId: string;
  customerName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note: string;
  date: string;
}

export interface ClosedDayVoucherSnapshot {
  id: string;
  voucherNumber: number;
  customerId: string;
  customerName: string;
  repairId: string | null;
  amount: number;
  paymentMethod: PaymentMethod;
  reasonLabel: string;
  note: string;
  isReversal: boolean;
  reversesVoucherNumber: number | null;
  reversedByVoucherNumber: number | null;
  paymentDate: string;
}

export interface ClosedDayRecord {
  id: string;
  dayDate: string;
  openedAt: string;
  closedAt: string;
  totalSales: number;
  totalProfit: number;
  totalPurchases: number;
  totalDebtCollected?: number;
  openingCashBalance?: number;
  cashInToday?: number;
  cashOutToday?: number;
  closingCashBalance?: number;
  salesCount: number;
  purchasesCount: number;
  paymentsCount?: number;
  vouchersCount?: number;
  saleIds: string[];
  purchaseIds: string[];
  paymentIds: string[];
  voucherIds?: string[];
  salesSnapshot: ClosedDaySaleSnapshot[];
  purchasesSnapshot: ClosedDayPurchaseSnapshot[];
  paymentsSnapshot?: ClosedDayPaymentSnapshot[];
  vouchersSnapshot?: ClosedDayVoucherSnapshot[];
  isLocked: true;
  updatedAt: string;
}

export interface ShopProfile {
  merchantName: string;
  ownerName?: string;
  shopName?: string;
  businessType?: string;
  city: string;
  currency?: CurrencyCode;
  onboardingDone: boolean;
}

export function formatRiyal(amount: number, currency?: CurrencyCode): string {
  return formatCurrencyValue(amount, currency ?? getActiveCurrency());
}

export function getRepairPartCurrency(part: RepairPartUsage): {
  currency: CurrencyCode;
  unitPrice: number;
  totalPrice: number;
} {
  const hasPreConvertedRate =
    typeof part.exchangeRate === 'number' && part.exchangeRate > 1;
  if (hasPreConvertedRate) {
    return {
      currency: 'YER',
      unitPrice: part.appliedSellPrice,
      totalPrice: part.totalSelling,
    };
  }
  const cur: CurrencyCode = part.originalCurrency ?? 'YER';
  const unitPrice =
    cur !== 'YER' && typeof part.originalUnitPrice === 'number'
      ? part.originalUnitPrice
      : part.appliedSellPrice;
  const totalPrice = unitPrice * part.quantity;
  return { currency: cur, unitPrice, totalPrice };
}

export function getRepairFeeCurrency(
  repair: Pick<RepairOrder, 'repairFee' | 'feeCurrency' | 'feeOriginalAmount' | 'feeExchangeRate'>
): {
  currency: CurrencyCode;
  amount: number;
} {
  const hasPreConvertedRate =
    typeof repair.feeExchangeRate === 'number' && repair.feeExchangeRate > 1;
  if (hasPreConvertedRate) {
    return {
      currency: 'YER',
      amount: Math.max(0, Number(repair.repairFee) || 0),
    };
  }
  const cur: CurrencyCode = repair.feeCurrency ?? 'YER';
  const amount =
    cur !== 'YER' && typeof repair.feeOriginalAmount === 'number'
      ? Math.max(0, repair.feeOriginalAmount)
      : Math.max(0, Number(repair.repairFee) || 0);
  return { currency: cur, amount };
}

export function getRepairCurrencyBreakdown(
  repair: Pick<
    RepairOrder,
    'partsUsed' | 'repairFee' | 'feeCurrency' | 'feeOriginalAmount' | 'feeExchangeRate'
  >
): {
  parts: CurrencyTotals;
  fee: CurrencyTotals;
  total: CurrencyTotals;
  primaryCurrency: CurrencyCode;
} {
  const parts = emptyCurrencyTotals();
  for (const p of repair.partsUsed) {
    const info = getRepairPartCurrency(p);
    parts[info.currency] += info.totalPrice;
  }
  const feeInfo = getRepairFeeCurrency(repair);
  const fee = emptyCurrencyTotals();
  fee[feeInfo.currency] = feeInfo.amount;

  const total: CurrencyTotals = {
    YER: parts.YER + fee.YER,
    SAR: parts.SAR + fee.SAR,
    USD: parts.USD + fee.USD,
  };

  let primaryCurrency: CurrencyCode = feeInfo.currency;
  if (total.SAR > 0 && total.YER === 0 && total.USD === 0) primaryCurrency = 'SAR';
  else if (total.USD > 0 && total.YER === 0 && total.SAR === 0) primaryCurrency = 'USD';
  else if (total.YER > 0 && total.SAR === 0 && total.USD === 0) primaryCurrency = 'YER';
  else if (total.SAR > 0) primaryCurrency = 'SAR';
  else if (total.USD > 0) primaryCurrency = 'USD';

  return { parts, fee, total, primaryCurrency };
}

export function formatRepairTotal(
  repair: Pick<
    RepairOrder,
    'partsUsed' | 'repairFee' | 'feeCurrency' | 'feeOriginalAmount' | 'feeExchangeRate'
  >
): string {
  const breakdown = getRepairCurrencyBreakdown(repair);
  return formatCurrencyTotals(breakdown.total, breakdown.primaryCurrency);
}

export function formatArabicDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const months = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر',
  ];
  return `${date.getDate()} ${months[date.getMonth()]}`;
}

export function formatArabicFullDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return `${formatArabicDate(isoDate)} ${date.getFullYear()}`;
}

export function formatArabicTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const period = hours >= 12 ? 'م' : 'ص';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${period}`;
}

export function daysSince(isoDate: string | null): number {
  if (!isoDate) return 0;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 0;
  const diffMs = Date.now() - date.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function isSameDay(isoA: string, dateB: Date): boolean {
  const a = new Date(isoA);
  return (
    a.getFullYear() === dateB.getFullYear() &&
    a.getMonth() === dateB.getMonth() &&
    a.getDate() === dateB.getDate()
  );
}

export function isWithinDays(isoA: string, days: number): boolean {
  const a = new Date(isoA);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return a.getTime() >= start.getTime();
}

export function normalizeYemenPhone(phone: string): string {
  const cleanDigits = phone.replace(/[^\d]/g, '');
  let normalized = cleanDigits;
  if (cleanDigits.startsWith('7') && cleanDigits.length === 9) {
    normalized = `967${cleanDigits}`;
  } else if (cleanDigits.startsWith('07') && cleanDigits.length === 10) {
    normalized = `967${cleanDigits.slice(1)}`;
  }
  return normalized;
}

export function buildWhatsAppUrl(
  phone: string,
  customerName: string,
  debtAmount: number,
  debtText?: string
): string {
  const normalized = normalizeYemenPhone(phone);
  const unit = getCurrencyUnit();
  const formattedDebt = debtText ?? `${formatRiyal(debtAmount)} ${unit}`;
  const message = `هلا ${customerName}، باقي عليك ${formattedDebt} من حساب الورشة، الله يحفظك مر علينا اليوم، شكراً`;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptVoucherShareText(params: {
  shopName: string;
  customerName: string;
  amount: number;
  reasonLabel: string;
  paymentDate: string;
  remainingDebt: number;
  remainingByCurrency?: Partial<CurrencyTotals>;
  invoiceCurrency?: CurrencyCode;
  paidCurrency?: CurrencyCode;
  originalAmount?: number;
  exchangeRate?: number;
}): string {
  const shop = params.shopName.trim() || 'ورشة الإصلاح';
  const dateLabel = formatArabicFullDate(params.paymentDate);
  const reason = params.reasonLabel.trim() || 'حساب الورشة';
  const unit = getCurrencyUnit('YER');
  const foreignCurrency =
    params.invoiceCurrency && params.invoiceCurrency !== 'YER'
      ? params.invoiceCurrency
      : params.paidCurrency && params.paidCurrency !== 'YER'
        ? params.paidCurrency
        : undefined;
  const conversionNote =
    foreignCurrency &&
    typeof params.originalAmount === 'number' &&
    params.originalAmount > 0 &&
    typeof params.exchangeRate === 'number' &&
    params.exchangeRate > 0
      ? ` (ما يعادل ${formatRiyal(Math.abs(params.originalAmount), foreignCurrency)} ${getCurrencyUnit(
          foreignCurrency
        )} بسعر صرف ${formatRiyal(params.exchangeRate, 'YER')})`
      : '';
  const remainingLabel = params.remainingByCurrency
    ? formatCurrencyTotals(params.remainingByCurrency, foreignCurrency ?? 'YER')
    : `${formatRiyal(Math.max(0, params.remainingDebt), 'YER')} ${unit}`;
  return [
    `ورشة ${shop} - `,
    `استلمنا من ${params.customerName} مبلغ ${formatRiyal(Math.abs(params.amount), 'YER')} ${unit}${conversionNote}، مقابل ${reason}، بتاريخ ${dateLabel}.`,
    `المتبقي عليك: ${remainingLabel}.`,
    `شكراً لتعاملك معنا.`,
  ].join('\n');
}

export function buildReceiptWhatsAppUrl(phone: string, text: string): string {
  const normalized = normalizeYemenPhone(phone);
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptSmsUrl(phone: string, text: string): string {
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(text);
  return cleanPhone ? `sms:${cleanPhone}?body=${encoded}` : `sms:?body=${encoded}`;
}

export function buildCustomerStatementWhatsAppUrl(
  shopName: string,
  customerName: string,
  phone: string,
  bankStatement: {
    totalDebit: number;
    totalCredit: number;
    finalBalance: number;
    remainingByCurrency?: Partial<CurrencyTotals>;
    rows: {
      date: string;
      description: string;
      debit: number;
      credit: number;
      runningBalance: number;
      currency?: CurrencyCode;
    }[];
  }
): string {
  const shop = shopName.trim() || 'ورشة الإصلاح';
  const unit = getCurrencyUnit('YER');
  const finalLabel = bankStatement.remainingByCurrency
    ? formatCurrencyTotals(bankStatement.remainingByCurrency, 'YER')
    : `${formatRiyal(bankStatement.finalBalance, 'YER')} ${unit}`;
  const lines = [
    `ورشة ${shop}`,
    `كشف حساب الزبون: ${customerName}`,
    `-------------------`,
    ...bankStatement.rows.slice(-12).map((r) => {
      const rUnit = getCurrencyUnit(r.currency ?? 'YER');
      return `• ${formatArabicDate(r.date)}: ${r.description} (عليه ${formatRiyal(
        r.debit,
        r.currency ?? 'YER'
      )} ${rUnit} | له ${formatRiyal(r.credit, r.currency ?? 'YER')} ${rUnit}) - الرصيد: ${formatRiyal(
        r.runningBalance,
        r.currency ?? 'YER'
      )} ${rUnit}`;
    }),
    `-------------------`,
    `الصافي المتبقي: ${finalLabel}`,
    `شكراً لتعاملك معنا.`,
  ];
  const message = lines.join('\n');
  const normalized = normalizeYemenPhone(phone);
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

