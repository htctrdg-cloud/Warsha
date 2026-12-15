import React from 'react';
import { CURRENCIES, CurrencyCode, DEFAULT_EXCHANGE_RATES } from '../types';

interface CurrencyRatePickerProps {
  currency: CurrencyCode;
  onCurrencyChange: (next: CurrencyCode) => void;
  exchangeRateStr: string;
  onExchangeRateChange: (next: string) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}

export const CurrencyRatePicker: React.FC<CurrencyRatePickerProps> = ({
  currency,
  onCurrencyChange,
  exchangeRateStr,
  onExchangeRateChange,
  disabled = false,
  label = 'العملة',
  compact = false,
}) => {
  const defaultPlaceholder =
    currency === 'USD'
      ? String(DEFAULT_EXCHANGE_RATES.USD)
      : currency === 'SAR'
        ? String(DEFAULT_EXCHANGE_RATES.SAR)
        : '1';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold text-slate-600 shrink-0">{label}:</span>
        <div className="grid grid-cols-3 gap-1 flex-1 max-w-[230px]">
          {CURRENCIES.map((cur) => {
            const active = currency === cur.code;
            return (
              <button
                key={cur.code}
                type="button"
                disabled={disabled}
                onClick={() => onCurrencyChange(cur.code)}
                className={`${
                  compact ? 'min-h-[30px] text-[11px]' : 'min-h-[34px] text-xs'
                } px-2 rounded-[10px] font-extrabold transition-colors disabled:opacity-50 ${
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
      </div>

      {currency !== 'YER' && (
        <div className="flex items-center justify-between gap-2 bg-amber-50/80 border border-amber-200 rounded-xl px-3 py-2">
          <label className="text-[11px] font-extrabold text-amber-950 shrink-0">
            سعر الصرف (1 {currency === 'USD' ? 'دولار' : 'سعودي'} =)
          </label>
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              type="number"
              inputMode="decimal"
              min={0.01}
              step="any"
              disabled={disabled}
              value={exchangeRateStr}
              onChange={(e) => onExchangeRateChange(e.target.value)}
              placeholder={defaultPlaceholder}
              className="w-20 min-h-[34px] px-2 rounded-lg border border-amber-300 bg-white text-center text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums focus:outline-none focus:border-[#1A7F4B] disabled:opacity-60"
            />
            <span className="text-[11px] font-bold text-amber-900 shrink-0">ريال يمني</span>
          </div>
        </div>
      )}
    </div>
  );
};
