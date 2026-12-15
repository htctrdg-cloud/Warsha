export type CurrencyCode = 'YER' | 'SAR' | 'USD';

export interface CurrencyMeta {
  code: CurrencyCode;
  buttonLabel: string;
  unitLabel: string;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'YER', buttonLabel: 'يمني', unitLabel: 'ريال يمني' },
  { code: 'SAR', buttonLabel: 'سعودي', unitLabel: 'ريال سعودي' },
  { code: 'USD', buttonLabel: 'دولار', unitLabel: 'دولار' },
];

const CURRENCY_STORAGE_KEY = 'warsha_active_currency_v1';

let cachedCurrency: CurrencyCode = (() => {
  try {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved === 'YER' || saved === 'SAR' || saved === 'USD') {
        return saved;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return 'YER';
})();

export function isValidCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'YER' || value === 'SAR' || value === 'USD';
}

export function getActiveCurrency(): CurrencyCode {
  return cachedCurrency;
}

export function setActiveCurrency(code: CurrencyCode): void {
  cachedCurrency = code;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, code);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function getCurrencyMeta(code?: CurrencyCode): CurrencyMeta {
  const target = code ?? cachedCurrency;
  return CURRENCIES.find((c) => c.code === target) ?? CURRENCIES[0];
}

export function getCurrencyUnit(code?: CurrencyCode): string {
  return getCurrencyMeta(code).unitLabel;
}
