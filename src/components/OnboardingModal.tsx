import React, { useState } from 'react';
import { BookOpen, TrendingUp, Users, ArrowLeft } from 'lucide-react';
import { YemeniShopIcon } from './YemeniShopIcon';

interface OnboardingModalProps {
  initialMerchantName: string;
  onComplete: (merchantName: string) => void;
}

const SLIDES = [
  {
    title: 'استلم أجهزة الصيانة',
    subtitle: 'سجل كل جهاز مستلم برقم متابعة تلقائي ونوع العطل والضمان وقطع الغيار المستخدمة.',
    icon: BookOpen,
  },
  {
    title: 'تابع الزبائن والسندات',
    subtitle: 'اعرف الديون المتبقية على كل زبون وأصدر سندات قبض رسمية وأرسلها بالواتساب فوراً.',
    icon: Users,
  },
  {
    title: 'احسب أرباح ورشتك',
    subtitle: 'تابع أجرة التصليح ومبيعات قطع الغيار اليومية والأسبوعية والشهرية بكل وضوح.',
    icon: TrendingUp,
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  initialMerchantName,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [merchantName, setMerchantName] = useState(initialMerchantName);

  const current = SLIDES[step];
  const Icon = current.icon;
  const isLast = step === SLIDES.length - 1;

  const handleNext = () => {
    if (!isLast) {
      setStep((s) => s + 1);
    } else {
      onComplete(merchantName.trim() || 'ورشة الإصلاح');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F4F6F5] flex flex-col justify-between p-6"
      dir="rtl"
    >
      <div className="flex items-center justify-between max-w-md mx-auto w-full">
        <div className="flex items-center gap-2.5 text-[#1A7F4B] font-extrabold text-xl">
          <YemeniShopIcon className="w-9 h-9 rounded-xl" />
          <span>ورشة الإصلاح</span>
        </div>
        <button
          type="button"
          onClick={() => onComplete(merchantName.trim() || 'ورشة الإصلاح')}
          className="min-h-[44px] px-4 text-sm font-bold text-slate-500 hover:text-slate-800 whitespace-nowrap"
        >
          تخطي
        </button>
      </div>

      <div className="max-w-md mx-auto w-full bg-white rounded-[16px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.05)] text-center space-y-5">
        <div className="w-20 h-20 rounded-2xl bg-[#1A7F4B]/10 text-[#1A7F4B] flex items-center justify-center mx-auto">
          <Icon className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold text-slate-900">{current.title}</h1>
          <p className="text-base text-slate-600 leading-relaxed">{current.subtitle}</p>
        </div>

        {isLast && (
          <div className="text-right space-y-2 pt-2">
            <label className="block text-sm font-bold text-slate-700">
              اسمك أو اسم الورشة
            </label>
            <input
              type="text"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
              placeholder="مثال: ورشة النور للصيانة"
              className="w-full min-h-[50px] px-4 rounded-[16px] border border-slate-200 bg-slate-50 text-base font-bold text-slate-900 focus:outline-none focus:border-[#1A7F4B]"
            />
          </div>
        )}

        <div className="flex items-center justify-center gap-2 pt-2">
          {SLIDES.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              aria-label={s.title}
              onClick={() => setStep(idx)}
              className={`h-2.5 rounded-full transition-all ${
                idx === step ? 'w-8 bg-[#1A7F4B]' : 'w-2.5 bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="max-w-md mx-auto w-full space-y-3">
        <button
          type="button"
          onClick={handleNext}
          className="w-full min-h-[56px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-lg flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform"
        >
          <span>{isLast ? 'ابدأ استخدام ورشة الإصلاح' : 'التالي'}</span>
          <ArrowLeft className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
