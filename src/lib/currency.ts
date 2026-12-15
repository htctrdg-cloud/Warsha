export type CurrencyCode = 'YER' | 'SAR' | 'USD';

export interface CurrencyMeta {
  code: CurrencyCode;
  buttonLabel: string;
  unitLabel: string;
}

export interface ExchangeRates {
  USD: number;
  SAR: number;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'YER', buttonLabel: 'يمني', unitLabel: 'ريال يمني' },
  { code: 'SAR', buttonLabel: 'سعودي', unitLabel: 'ريال سعودي' },
  { code: 'USD', buttonLabel: 'دولار', unitLabel: 'دولار' },
];

export const DEFAULT_EXCHANGE_RATES: ExchangeRates = {
  USD: 535,
  SAR: 140,
};

const EXCHANGE_RATES_STORAGE_KEY = 'warsha_exchange_rates_v1';

export function isValidCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'YER' || value === 'SAR' || value === 'USD';
}

export function getActiveCurrency(): CurrencyCode {
  return 'YER';
}

export function setActiveCurrency(_code: CurrencyCode): void {
  // Base accounting ledger is always Yemeni Riyal (YER).
  // Foreign currencies (SAR, USD) are selected per part price, repair fee, or receipt voucher.
}

export function getCurrencyMeta(code?: CurrencyCode): CurrencyMeta {
  const target = code ?? 'YER';
  return CURRENCIES.find((c) => c.code === target) ?? CURRENCIES[0];
}

export function getCurrencyUnit(code?: CurrencyCode): string {
  return getCurrencyMeta(code).unitLabel;
}

export function getSavedExchangeRates(): ExchangeRates {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(EXCHANGE_RATES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ExchangeRates>;
        const usd = Number(parsed.USD);
        const sar = Number(parsed.SAR);
        return {
          USD: Number.isFinite(usd) && usd > 0 ? usd : DEFAULT_EXCHANGE_RATES.USD,
          SAR: Number.isFinite(sar) && sar > 0 ? sar : DEFAULT_EXCHANGE_RATES.SAR,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_EXCHANGE_RATES };
}

export function saveExchangeRates(next: Partial<ExchangeRates>): ExchangeRates {
  const current = getSavedExchangeRates();
  const usd = Number(next.USD);
  const sar = Number(next.SAR);
  const merged: ExchangeRates = {
    USD: Number.isFinite(usd) && usd > 0 ? usd : current.USD,
    SAR: Number.isFinite(sar) && sar > 0 ? sar : current.SAR,
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(EXCHANGE_RATES_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch {
    // Ignore storage write errors
  }
  return merged;
}

export function getDefaultRateForCurrency(
  code: CurrencyCode,
  rates: ExchangeRates = getSavedExchangeRates()
): number {
  if (code === 'USD') return rates.USD > 0 ? rates.USD : DEFAULT_EXCHANGE_RATES.USD;
  if (code === 'SAR') return rates.SAR > 0 ? rates.SAR : DEFAULT_EXCHANGE_RATES.SAR;
  return 1;
}

export function convertToYer(
  amount: number,
  currency: CurrencyCode,
  exchangeRate?: number
): number {
  if (!Number.isFinite(amount)) return 0;
  if (currency === 'YER') return Math.round(amount * 100) / 100;
  const rate =
    typeof exchangeRate === 'number' && Number.isFinite(exchangeRate) && exchangeRate > 0
      ? exchangeRate
      : getDefaultRateForCurrency(currency);
  return Math.round(amount * rate * 100) / 100;
}

export function convertFromYer(
  amountYer: number,
  currency: CurrencyCode,
  exchangeRate?: number
): number {
  if (!Number.isFinite(amountYer)) return 0;
  if (currency === 'YER') return Math.round(amountYer * 100) / 100;
  const rate =
    typeof exchangeRate === 'number' && Number.isFinite(exchangeRate) && exchangeRate > 0
      ? exchangeRate
      : getDefaultRateForCurrency(currency);
  if (rate <= 0) return 0;
  return Math.round((amountYer / rate) * 100) / 100;
}

export function formatCurrencyValue(amount: number, currency: CurrencyCode = 'YER'): string {
  if (!Number.isFinite(amount)) return '0';
  if (currency === 'YER') {
    const hasFraction = Math.abs(amount - Math.round(amount)) >= 0.01;
    if (!hasFraction) {
      return Math.round(amount).toLocaleString('en-US');
    }
    return amount.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  const hasDecimals = Math.abs(amount - Math.round(amount)) >= 0.005;
  if (!hasDecimals) {
    return Math.round(amount).toLocaleString('en-US');
  }
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export type CurrencyTotals = Record<CurrencyCode, number>;

export function emptyCurrencyTotals(): CurrencyTotals {
  return { YER: 0, SAR: 0, USD: 0 };
}

export function formatCurrencyTotals(
  totals: Partial<CurrencyTotals>,
  fallbackCurrency: CurrencyCode = 'YER'
): string {
  const order: CurrencyCode[] = ['YER', 'SAR', 'USD'];
  const parts: string[] = [];
  for (const code of order) {
    const raw = Number(totals[code] ?? 0);
    if (Number.isFinite(raw) && Math.abs(raw) >= 0.005) {
      parts.push(`${formatCurrencyValue(raw, code)} ${getCurrencyUnit(code)}`);
    }
  }
  if (parts.length === 0) {
    return `0 ${getCurrencyUnit(fallbackCurrency)}`;
  }
  return parts.join(' + ');
}
