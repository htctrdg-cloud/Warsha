import React from 'react';
import { CURRENCIES, CurrencyCode } from '../types';

interface CurrencyRatePickerProps {
  currency: CurrencyCode;
  onCurrencyChange: (next: CurrencyCode) => void;
  exchangeRateStr?: string;
  onExchangeRateChange?: (next: string) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}

export const CurrencyRatePicker: React.FC<CurrencyRatePickerProps> = ({
  currency,
  onCurrencyChange,
  disabled = false,
  label = 'العملة',
  compact = false,
}) => {
  return (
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
                compact ? 'min-h-[32px] text-[11px]' : 'min-h-[36px] text-xs'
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
  );
};
