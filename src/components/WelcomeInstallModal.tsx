import React, { useState } from 'react';
import {
  Download,
  Share,
  MoreVertical,
  BookOpen,
  X,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';
import { YemeniShopIcon } from './YemeniShopIcon';

interface WelcomeInstallModalProps {
  onContinue: (dontShowAgain: boolean) => void;
  onOpenGuide: () => void;
}

export const WelcomeInstallModal: React.FC<WelcomeInstallModalProps> = ({
  onContinue,
  onOpenGuide,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);

  const handleInstallClick = async () => {
    const ok = await install();
    if (ok) {
      setInstalledNow(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[22px] p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <YemeniShopIcon className="w-12 h-12 rounded-2xl shadow-xs ring-1 ring-[#1A7F4B]/20" />
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                أهلاً بك في تطبيق ورشة الإصلاح
              </h2>
              <p className="text-xs font-bold text-[#1A7F4B] mt-0.5">
                إدارة الصيانة وقطع الغيار والضمانات بسهولة وأمان
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onContinue(dontShowAgain)}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Visual Homescreen Preview */}
        <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#0E5E36] via-[#1A7F4B] to-[#0B4D2B] border border-[#1A7F4B]/30 p-5 flex items-center justify-between gap-4 text-white">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-emerald-200 text-xs font-extrabold">
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>أيقونة سريعة على شاشة جوالك</span>
            </div>
            <p className="text-sm font-extrabold leading-relaxed">
              افتح حسابات الورشة وأوامر التصليح بضغطة واحدة بدون نت أو متصفح
            </p>
          </div>
          <div className="flex flex-col items-center gap-1.5 bg-white/15 backdrop-blur-xs rounded-2xl p-3 border border-white/20 shrink-0">
            <YemeniShopIcon className="w-14 h-14 rounded-2xl shadow-md" />
            <span className="text-[11px] font-extrabold text-white whitespace-nowrap">
              ورشة الإصلاح
            </span>
          </div>
        </div>

        {/* Advice Message */}
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-1.5">
          <p className="text-sm font-extrabold text-emerald-950 leading-relaxed">
            ننصحك بتثبيت التطبيق على سطح الشاشة كأيقونة، ثم الدخول من خلالها يومياً.
          </p>
          <p className="text-xs font-semibold text-emerald-800 leading-relaxed">
            التثبيت كأيقونة يجعل فتح ورشتك أسرع بضغطة واحدة، بملء الشاشة، ويساعد في الحفاظ على بياناتك دون إضاعة رابط المتصفح.
          </p>
        </div>

        {/* Install Action or Guided Browser Steps */}
        {installedNow || isInstalled ? (
          <div className="bg-emerald-100 text-[#1A7F4B] rounded-2xl p-3.5 flex items-center gap-2 text-sm font-extrabold">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>تم تثبيت التطبيق بنجاح — يمكنك فتحه من أيقونة الشاشة الرئيسية!</span>
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={handleInstallClick}
            className="w-full min-h-[52px] rounded-[16px] bg-[#1A7F4B] text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(26,127,75,0.25)] active:scale-[0.98] transition-transform"
          >
            <Download className="w-5 h-5" />
            <span>تثبيت التطبيق كأيقونة على الشاشة</span>
          </button>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
            <p className="text-xs font-extrabold text-slate-900">طريقة التثبيت السريعة:</p>
            {isIOS ? (
              <div className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 leading-relaxed">
                <Share className="w-4 h-4 text-[#1A7F4B] shrink-0 mt-0.5" />
                <span>
                  في متصفح Safari اضغط زر <strong>المشاركة</strong> بالأعلى أو الأسفل ثم اختر{' '}
                  <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen)</strong>.
                </span>
              </div>
            ) : (
              <div className="space-y-2 text-xs font-semibold text-slate-700 leading-relaxed">
                <div className="flex items-start gap-2">
                  <MoreVertical className="w-4 h-4 text-[#1A7F4B] shrink-0 mt-0.5" />
                  <span>
                    في جوال الأندرويد (Chrome): اضغط قائمة المتصفح (⋮) ثم اختر{' '}
                    <strong>إضافة إلى الشاشة الرئيسية</strong> أو <strong>تثبيت التطبيق</strong>.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Share className="w-4 h-4 text-[#1A7F4B] shrink-0 mt-0.5" />
                  <span>
                    في الآيفون (Safari): اضغط زر <strong>المشاركة</strong> ثم{' '}
                    <strong>إضافة إلى الصفحة الرئيسية</strong>.
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="w-4 h-4 accent-[#1A7F4B] rounded"
          />
          <span>عدم إظهار هذه الرسالة عند الفتح لاحقاً</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onContinue(dontShowAgain)}
            className="min-h-[48px] rounded-[14px] bg-slate-900 text-white font-extrabold text-sm active:scale-[0.98]"
          >
            الدخول إلى التطبيق
          </button>
          <button
            type="button"
            onClick={() => {
              onContinue(dontShowAgain);
              onOpenGuide();
            }}
            className="min-h-[48px] rounded-[14px] bg-emerald-50 text-[#1A7F4B] border border-[#1A7F4B]/20 font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98]"
          >
            <BookOpen className="w-4 h-4" />
            <span>دليل الاستخدام بالصور</span>
          </button>
        </div>
      </div>
    </div>
  );
};
