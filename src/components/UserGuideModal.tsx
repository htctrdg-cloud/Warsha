import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  Wrench,
  ShoppingBag,
  Package,
  Lock,
  Check,
  Pencil,
  Trash2,
  BookOpen,
  ShieldCheck,
  ReceiptText,
  Printer,
  UserCheck,
  MessageCircle,
  HardDriveDownload,
} from 'lucide-react';
import { getCurrencyUnit } from '../lib/currency';

type GuideSectionId = 'repairs' | 'purchases' | 'parts' | 'close_day' | 'permissions';

interface GuideChapter {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  badgeText: string;
  summary: string;
  steps: {
    title: string;
    caption: string;
  }[];
}

const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'repairs',
    title: 'استلام جهاز للتصليح وطباعة الملصق',
    shortTitle: 'التصليح',
    badgeText: 'رقم متابعة + ملصق حراري + ضمان',
    summary:
      'سجل كل جهاز مستلم بالاسم ورقم التلفون والموديل والمواصفات والرقم التسلسلي والعطل وأجرة الإصلاح، واطبع ملصق الجهاز للصقه عليه ثم تابع حالته وأصدر سند قبض.',
    steps: [
      {
        title: '1. أدخل بيانات الجهاز والرقم التسلسلي',
        caption: 'اختر الصنف، وأدخل "الموديل والمواصفات" و"الرقم التسلسلي" والعطل وأجرة الإصلاح مع تحديد عملتها مباشرة (يمني / سعودي / دولار) دون تحويل تلقائي.',
      },
      {
        title: '2. طباعة ملصق الجهاز وتركيب القطع',
        caption: 'اضغط "ملصق الجهاز" لطباعة ملصق حراري برقم المتابعة واسم الزبون ومواصفات الجهاز والرقم التسلسلي، وأضف القطع وحدد عملة سعرها مباشرة عند الحاجة.',
      },
      {
        title: '3. جاهز للتسليم وإصدار سند قبض',
        caption: 'عند التسليم أصدر سند قبض مرقّم؛ وهنا فقط يظهر محول سعر الصرف القابل للتعديل (مثلاً الدولار 535 والسعودي 140) عند سداد فاتورة بعملة أخرى، ثم يُثبّت نهائياً بعد الحفظ.',
      },
    ],
  },
  {
    id: 'purchases',
    title: 'توريد قطع الغيار بالملاحظة الذكية',
    shortTitle: 'المشتريات',
    badgeText: 'مطابقة تلقائية لمخزون الورشة',
    summary:
      'سجل إجمالي فاتورة شراء القطع واكتب ملاحظتك بحرية (مثل: موسفيت 20، فيوز 50)، وسيستخرج التطبيق كل قطعة وكميتها محلياً ويسألك للتأكيد قبل تعديل المخزون.',
    steps: [
      {
        title: '1. افتح "اشتريت اليوم" في الرئيسية',
        caption: 'أدخل المبلغ الإجمالي، ثم اكتب القطع وكمياتها مثل: "موسفيت 20، فيوز 50".',
      },
      {
        title: '2. استخراج القطعة والكمية محلياً',
        caption: 'يفصل التطبيق الكلمات والأرقام تلقائياً، وإذا نسيت الرقم يسألك عن الكمية دون تخمين.',
      },
      {
        title: '3. تأكيدك قبل أي تعديل في قطع الغيار',
        caption: 'يعرض لك "هل تقصد هذه القطعة؟" مع خيار التعديل أو الاختيار من قطع الغيار أو إضافة قطعة جديدة.',
      },
      {
        title: '4. الحفظ وتحديث المخزون فوراً',
        caption: 'بعد تأكيدك تزيد الكميات في "قطع الغيار" وتظهر رسالة: "تم تعديل: موسفيت +20، فيوز +50".',
      },
    ],
  },
  {
    id: 'parts',
    title: 'إدارة قطع الغيار والبيع المباشر',
    shortTitle: 'قطع الغيار',
    badgeText: 'تسعير + مخزون + بيع مباشر',
    summary:
      'من شاشة "قطع الغيار" يمكنك إضافة قطع جديدة أو تعديل أو حذف أي قطعة بضغطة، كما يمكنك البيع المباشر لزبون من زر "بيع قطعة غيار مباشرة" في الرئيسية.',
    steps: [
      {
        title: '1. افتح تبويب "قطع الغيار" أو البيع من الرئيسية',
        caption: 'ابحث عن القطعة في المخزون، أو اضغط "بيع قطعة غيار مباشرة" من الشاشة الرئيسية.',
      },
      {
        title: '2. تعديل اسم القطعة أو سعرها وعملتها',
        caption: 'اضغط ضغطة واحدة على القطعة لتعديل اسمها أو تكلفتها أو سعر بيعها واختيار عملتها مباشرة (يمني / سعودي / دولار) ثم اضغط "حفظ".',
      },
      {
        title: '3. حذف قطعة غير مستخدمة',
        caption: 'اضغط مطولاً على البطاقة (أو افتحها واضغط "حذف") ثم أكّد بـ "نعم، احذفها".',
      },
    ],
  },
  {
    id: 'close_day',
    title: 'الإقفال اليومي وحفظ النسخة الاحتياطية',
    shortTitle: 'الإقفال',
    badgeText: 'سجل سفلي + ترحيل + نسخة احتياطية',
    summary:
      'تتراكم أرقام يومك حتى تقفله يدوياً فيُحفظ في تبويب "السجل" بالشريط السفلي بجوار الديون، وتُحفظ نسخة احتياطية (باك أب) على جهازك ويُرحّل الصندوق.',
    steps: [
      {
        title: '1. تراكم الحسابات طوال عملك',
        caption: 'تبقى الكروت تتراكم ولا تصفر تلقائياً، ويمكنك مراجعة الأيام السابقة من تبويب "السجل" في الشريط السفلي.',
      },
      {
        title: '2. اضغط "اقفال اليوم" في الرئيسية',
        caption: 'يظهر ملخص اليوم ورصيد الصندوق المرحّل مع تنبيه بحفظ نسخة احتياطية تلقائياً على جهازك.',
      },
      {
        title: '3. حفظ السجل ونسخة الباك أب في جهازك',
        caption: 'بمجرد تأكيد الإقفال يُحفظ اليوم في السجل، وتُحفظ نسخة باك أب في الهاتف أو الكمبيوتر مع إشعار تأكيد فوري.',
      },
    ],
  },
  {
    id: 'permissions',
    title: 'دخول المالك متعدد الأجهزة وكود المحاسب',
    shortTitle: 'المحاسب',
    badgeText: 'دخول المالك + كود المحاسب للكمبيوتر + كشف واتساب',
    summary:
      'يدخل صاحب الورشة برقم تلفونه ورمز قفله الشخصي واسمه من أي جهاز، بينما يُربط كود المحاسب برقم التلفون ويعمل من جهاز الكمبيوتر المثبت فيه التطبيق فقط.',
    steps: [
      {
        title: '1. دخول صاحب الورشة من أي جهاز',
        caption: 'سجّل الدخول من أي هاتف أو كمبيوتر باستخدام الاسم ورقم التلفون ورمز القفل الشخصي، واضبط أسعار الصرف الافتراضية لسندات القبض من الإعدادات.',
      },
      {
        title: '2. كود المحاسب لجهاز الكمبيوتر فقط',
        caption: 'يفعّل صاحب الورشة كود المحاسب مربوطاً برقم تلفونه، ويعمل كود المحاسب من جهاز الكمبيوتر المثبت فيه التطبيق فقط دون إمكانية تعديل أو حذف أسعار القطع.',
      },
      {
        title: '3. تصدير كشف حساب الزبون عبر واتساب',
        caption: 'لصاحب الورشة فقط: من تبويب "الزبائن" اضغط زر كشف الحساب واتساب لإرسال تفاصيل الدائن والمدين للزبون.',
      },
    ],
  },
];

const ChapterBannerIllustration: React.FC<{ chapterId: GuideSectionId }> = ({ chapterId }) => {
  if (chapterId === 'repairs') {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#0F5E36] to-[#1A7F4B] p-4 sm:p-5 flex items-center justify-between gap-3 text-white">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-200">
            <Wrench className="w-3.5 h-3.5" />
            أمر تصليح #1024
          </span>
          <p className="text-sm sm:text-base font-extrabold">إنفرتر 3000W · SN: VLT-9921</p>
          <p className="text-xs font-semibold text-white/85">ملصق الجهاز الحراري · سند قبض · واتساب</p>
        </div>
        <div className="bg-white/15 border border-white/25 rounded-2xl p-3 text-center shrink-0">
          <Printer className="w-7 h-7 mx-auto text-emerald-200" />
          <span className="text-[11px] font-extrabold block mt-1">ملصق الجهاز</span>
        </div>
      </div>
    );
  }
  if (chapterId === 'purchases') {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 p-4 sm:p-5 flex items-center justify-between gap-3 text-white">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-300">
            <ShoppingBag className="w-3.5 h-3.5" />
            توريد قطع غيار للمخزون
          </span>
          <p className="text-sm sm:text-base font-extrabold">&quot;موسفيت 20، فيوز 50&quot;</p>
          <p className="text-xs font-semibold text-slate-300">يتعرف على الأسماء والكميات تلقائياً</p>
        </div>
        <div className="bg-emerald-500/20 border border-emerald-400/35 rounded-2xl p-3 text-center shrink-0">
          <span className="text-sm font-extrabold text-emerald-300 block tabular-nums">+20</span>
          <span className="text-[11px] font-bold text-white/90">تأكيد ذكي</span>
        </div>
      </div>
    );
  }
  if (chapterId === 'parts') {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#1A7F4B] to-[#0D4F2E] p-4 sm:p-5 flex items-center justify-between gap-3 text-white">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-200">
            <Package className="w-3.5 h-3.5" />
            مخزون قطع الغيار
          </span>
          <p className="text-sm sm:text-base font-extrabold">ترانزستور · مكثف · رولمان بلي</p>
          <p className="text-xs font-semibold text-white/85">تحديث فوري عند التركيب أو البيع من الرئيسية</p>
        </div>
        <div className="bg-white/15 border border-white/25 rounded-2xl p-3 text-center shrink-0">
          <ReceiptText className="w-7 h-7 mx-auto text-emerald-200" />
          <span className="text-[11px] font-extrabold block mt-1">بيع مباشر</span>
        </div>
      </div>
    );
  }
  if (chapterId === 'permissions') {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-900 to-[#14532D] p-4 sm:p-5 flex items-center justify-between gap-3 text-white">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-300">
            <UserCheck className="w-3.5 h-3.5" />
            دخول المالك وكود المحاسب
          </span>
          <p className="text-sm sm:text-base font-extrabold">المالك من أي جهاز · المحاسب من الكمبيوتر فقط</p>
          <p className="text-xs font-semibold text-slate-300">مربوط برقم التلفون مع حماية أسعار القطع</p>
        </div>
        <div className="bg-white/15 border border-white/25 rounded-2xl p-3 text-center shrink-0">
          <MessageCircle className="w-7 h-7 mx-auto text-emerald-200" />
          <span className="text-[11px] font-extrabold block mt-1">واتساب</span>
        </div>
      </div>
    );
  }
  return (
    <div className="w-full h-full bg-gradient-to-br from-slate-900 to-[#0F5E36] p-4 sm:p-5 flex items-center justify-between gap-3 text-white">
      <div className="space-y-1.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-300">
          <HardDriveDownload className="w-3.5 h-3.5" />
          إقفال اليوم والنسخة الاحتياطية
        </span>
        <p className="text-sm sm:text-base font-extrabold">ترحيل الصندوق + حفظ باك أب في جهازك</p>
        <p className="text-xs font-semibold text-slate-300">السجل متاح دائماً في الشريط السفلي</p>
      </div>
      <div className="bg-white/15 border border-white/25 rounded-2xl p-3 text-center shrink-0">
        <Lock className="w-7 h-7 mx-auto text-emerald-200" />
        <span className="text-[11px] font-extrabold block mt-1">السجل</span>
      </div>
    </div>
  );
};

const AnimatedWalkthroughStage: React.FC<{
  chapterId: GuideSectionId;
  stepIndex: number;
}> = ({ chapterId, stepIndex }) => {
  const prefersReducedMotion = useReducedMotion();
  const transition = prefersReducedMotion ? { duration: 0 } : { duration: 0.35 };
  const currencyUnit = getCurrencyUnit();

  if (chapterId === 'repairs') {
    return (
      <AnimatePresence mode="wait">
        {stepIndex === 0 && (
          <motion.div
            key="rep-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <div className="bg-white rounded-xl p-2.5 border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">الموديل والمواصفات</span>
              <span className="text-xs font-extrabold text-[#1A7F4B]">إنفرتر 3000W</span>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-900">الرقم التسلسلي: VLT-9921</span>
              <span className="text-xs font-extrabold text-amber-900 tabular-nums">أجرة: 6,000</span>
            </div>
          </motion.div>
        )}
        {stepIndex === 1 && (
          <motion.div
            key="rep-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <div className="bg-white border border-slate-300 rounded-xl p-2.5 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Printer className="w-4 h-4 text-[#1A7F4B]" />
                ملصق #1024 · SN: VLT-9921
              </span>
              <span className="text-[11px] font-extrabold text-[#1A7F4B]">طباعة حرارية</span>
            </div>
            <div className="bg-emerald-50 border border-[#1A7F4B]/30 rounded-xl p-2.5 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                <ShieldCheck className="w-4 h-4 text-[#1A7F4B]" />
                موسفيت × 2 · ضمان 30 يوم
              </span>
              <span className="text-xs font-extrabold text-slate-900 tabular-nums">9,000</span>
            </div>
          </motion.div>
        )}
        {stepIndex >= 2 && (
          <motion.div
            key="rep-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <div className="bg-emerald-50 border border-[#1A7F4B] rounded-xl p-2.5 flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1A7F4B]">الحالة: جاهز للتسليم ✓</span>
              <span className="text-xs font-extrabold text-slate-900">سند قبض #105</span>
            </div>
            <motion.div
              animate={prefersReducedMotion ? {} : { scale: [1, 0.98, 1] }}
              transition={{ duration: 1.2, repeat: Infinity }}
              className="rounded-xl bg-[#1A7F4B] text-white py-2 text-center text-xs font-extrabold"
            >
              إرسال إشعار الجاهزية عبر واتساب
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  if (chapterId === 'purchases') {
    return (
      <AnimatePresence mode="wait">
        {stepIndex === 0 && (
          <motion.div
            key="pur-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <div className="bg-white rounded-xl p-2.5 border border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500">المبلغ الإجمالي:</span>
              <span className="text-xs font-extrabold text-slate-900 tabular-nums">25,000 {currencyUnit}</span>
            </div>
            <div className="bg-white rounded-xl p-2.5 border border-[#1A7F4B]">
              <p className="text-[10px] font-bold text-slate-400">الملاحظة الحرة:</p>
              <motion.p
                initial={{ opacity: 0.4 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.9, repeat: Infinity, repeatType: 'reverse' }}
                className="text-xs font-extrabold text-slate-900 mt-0.5"
              >
                موسفيت 20، فيوز 50
              </motion.p>
            </div>
          </motion.div>
        )}
        {stepIndex === 1 && (
          <motion.div
            key="pur-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <p className="text-[11px] font-bold text-[#1A7F4B]">
              استخراج ذكي محلي للقطع والأرقام:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <motion.div
                animate={prefersReducedMotion ? {} : { y: [0, -3, 0] }}
                transition={{ duration: 1.2, repeat: Infinity }}
                className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center"
              >
                <p className="text-xs font-extrabold text-slate-900">موسفيت</p>
                <p className="text-xs font-extrabold text-[#1A7F4B] mt-0.5">الكمية: +20</p>
              </motion.div>
              <motion.div
                animate={prefersReducedMotion ? {} : { y: [0, -3, 0] }}
                transition={{ duration: 1.2, delay: 0.2, repeat: Infinity }}
                className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center"
              >
                <p className="text-xs font-extrabold text-slate-900">فيوز</p>
                <p className="text-xs font-extrabold text-[#1A7F4B] mt-0.5">الكمية: +50</p>
              </motion.div>
            </div>
          </motion.div>
        )}
        {stepIndex === 2 && (
          <motion.div
            key="pur-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-white border-2 border-[#1A7F4B]/30 rounded-xl p-3 space-y-2"
          >
            <p className="text-xs font-extrabold text-slate-900">
              هل تقصد هذه القطعة؟ (موسفيت قدرة +20)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <motion.div
                animate={prefersReducedMotion ? {} : { scale: [1, 1.05, 1] }}
                transition={{ duration: 1.1, repeat: Infinity }}
                className="rounded-lg bg-[#1A7F4B] text-white py-2 text-center text-[11px] font-extrabold flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>نعم، عدّل</span>
              </motion.div>
              <div className="rounded-lg bg-slate-100 text-slate-700 py-2 text-center text-[11px] font-extrabold">
                لا، اختر قطعة أخرى
              </div>
            </div>
          </motion.div>
        )}
        {stepIndex >= 3 && (
          <motion.div
            key="pur-3"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1.5"
          >
            <p className="text-xs font-extrabold text-emerald-950">تم حفظ المشتريات (25,000 {currencyUnit})</p>
            <p className="text-xs font-extrabold text-[#1A7F4B]">
              تم تعديل: موسفيت قدرة +20، فيوز زجاجي +50
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  if (chapterId === 'parts') {
    return (
      <AnimatePresence mode="wait">
        {stepIndex === 0 && (
          <motion.div
            key="prod-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-white rounded-xl p-3 border border-slate-200 flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-extrabold text-slate-900">موسفيت قدرة 80A - قطعة</p>
              <p className="text-[11px] font-semibold text-slate-500">التكلفة: 900 · البيع: 1,500</p>
            </div>
            <Package className="w-5 h-5 text-[#1A7F4B]" />
          </motion.div>
        )}
        {stepIndex === 1 && (
          <motion.div
            key="prod-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-white rounded-xl p-3 border border-[#1A7F4B] space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#1A7F4B] flex items-center gap-1">
                <Pencil className="w-3.5 h-3.5" />
                ضغطة واحدة للتعديل
              </span>
              <span className="text-[11px] font-extrabold text-white bg-[#1A7F4B] px-2.5 py-0.5 rounded-lg">
                حفظ
              </span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-1.5 text-xs font-extrabold text-slate-900 border border-slate-200">
              موسفيت إنفرتر 100A أصلي
            </div>
          </motion.div>
        )}
        {stepIndex >= 2 && (
          <motion.div
            key="prod-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-red-50 rounded-xl p-3 border border-red-200 flex items-center justify-between"
          >
            <div className="flex items-center gap-2 text-red-700">
              <Trash2 className="w-4 h-4 shrink-0" />
              <span className="text-xs font-extrabold">ضغطة مطولة أو زر حذف</span>
            </div>
            <motion.span
              animate={prefersReducedMotion ? {} : { scale: [1, 1.06, 1] }}
              transition={{ duration: 1.1, repeat: Infinity }}
              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-extrabold"
            >
              نعم، احذفها
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  if (chapterId === 'permissions') {
    return (
      <AnimatePresence mode="wait">
        {stepIndex === 0 && (
          <motion.div
            key="perm-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-white rounded-xl p-3 border border-slate-200 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1A7F4B]" />
                دخول صاحب الورشة من أي جهاز
              </span>
              <span className="text-[11px] font-extrabold text-[#1A7F4B] bg-emerald-50 px-2 py-0.5 rounded-lg">
                متعدد الأجهزة
              </span>
            </div>
            <p className="text-[11px] font-semibold text-slate-500">
              الاسم + رقم التلفون + رمز القفل الشخصي
            </p>
          </motion.div>
        )}
        {stepIndex === 1 && (
          <motion.div
            key="perm-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5"
          >
            <p className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-amber-800" />
              <span>كود المحاسب (جهاز الكمبيوتر فقط)</span>
            </p>
            <p className="text-[11px] font-bold text-amber-900 leading-relaxed">
              مربوط برقم تلفون المالك — يعمل على جهاز الكمبيوتر المثبت فيه التطبيق فقط مع حماية أسعار القطع.
            </p>
          </motion.div>
        )}
        {stepIndex >= 2 && (
          <motion.div
            key="perm-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-2"
          >
            <div className="bg-white rounded-xl p-2.5 border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900">كشف حساب — محمد علي</span>
              <span className="text-[11px] font-bold text-[#1A7F4B]">صاحب الورشة فقط</span>
            </div>
            <motion.div
              animate={prefersReducedMotion ? {} : { scale: [1, 0.98, 1] }}
              transition={{ duration: 1.2, repeat: Infinity }}
              className="rounded-xl bg-[#1A7F4B] text-white py-2 text-center text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>تصدير كشف الحساب واتساب</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  // close_day
  return (
    <AnimatePresence mode="wait">
      {stepIndex === 0 && (
        <motion.div
          key="close-0"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={transition}
          className="grid grid-cols-3 gap-2"
        >
          <div className="bg-white rounded-xl p-2 border border-slate-200 text-center">
            <p className="text-[10px] font-bold text-slate-500">بعت اليوم</p>
            <p className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">45,000</p>
          </div>
          <div className="bg-[#1A7F4B] text-white rounded-xl p-2 text-center">
            <p className="text-[10px] font-bold text-white/90">ربحك اليوم</p>
            <p className="text-xs font-extrabold tabular-nums mt-0.5">14,500</p>
          </div>
          <div className="bg-white rounded-xl p-2 border border-slate-200 text-center">
            <p className="text-[10px] font-bold text-slate-500">اشتريت</p>
            <p className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">25,000</p>
          </div>
        </motion.div>
      )}
      {stepIndex === 1 && (
        <motion.div
          key="close-1"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={transition}
          className="bg-white rounded-xl p-3 border border-[#1A7F4B]/30 space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
            <span className="flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-[#1A7F4B]" />
              ملخص إقفال اليوم
            </span>
            <span className="text-[11px] text-[#1A7F4B]">+ نسخة باك أب على جهازك</span>
          </div>
          <motion.div
            animate={prefersReducedMotion ? {} : { scale: [1, 1.03, 1] }}
            transition={{ duration: 1.2, repeat: Infinity }}
            className="rounded-lg bg-[#1A7F4B] text-white py-2 text-center text-xs font-extrabold"
          >
            نعم، اقفل واحفظ
          </motion.div>
        </motion.div>
      )}
      {stepIndex >= 2 && (
        <motion.div
          key="close-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={transition}
          className="space-y-2"
        >
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between text-[11px] font-extrabold">
            <span className="text-emerald-950 flex items-center gap-1.5">
              <HardDriveDownload className="w-3.5 h-3.5 text-[#1A7F4B]" />
              تم الإقفال وحفظ نسخة باك أب في جهازك
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white rounded-lg p-1.5 text-center border border-slate-200 text-[11px] font-extrabold">
              بعت: 0
            </div>
            <div className="bg-white rounded-lg p-1.5 text-center border border-slate-200 text-[11px] font-extrabold text-[#1A7F4B]">
              ربحك: 0
            </div>
            <div className="bg-white rounded-lg p-1.5 text-center border border-slate-200 text-[11px] font-extrabold">
              اشتريت: 0
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface UserGuideModalProps {
  initialSection?: GuideSectionId;
  onClose: () => void;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  initialSection = 'repairs',
  onClose,
}) => {
  const [activeId, setActiveId] = useState<GuideSectionId>(initialSection);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const prefersReducedMotion = useReducedMotion();

  const chapter = GUIDE_CHAPTERS.find((c) => c.id === activeId) ?? GUIDE_CHAPTERS[0];

  useEffect(() => {
    setStepIndex(0);
  }, [activeId]);

  useEffect(() => {
    if (!isPlaying || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => (prev + 1) % chapter.steps.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [isPlaying, chapter.steps.length, prefersReducedMotion]);

  const currentStep = chapter.steps[stepIndex] ?? chapter.steps[0];
  const progressPct = ((stepIndex + 1) / chapter.steps.length) * 100;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[22px] p-5 sm:p-6 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">دليل استخدام ورشة الإصلاح</h2>
              <p className="text-xs font-semibold text-slate-500">
                شرح تفاعلي خطوة بخطوة لكل عمليات ورشتك
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الدليل"
            className="min-h-[42px] min-w-[42px] flex items-center justify-center text-slate-500"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="grid grid-cols-5 gap-1 bg-slate-100 p-1 rounded-[14px]">
          {GUIDE_CHAPTERS.map((c) => {
            const active = c.id === activeId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveId(c.id);
                  setIsPlaying(true);
                }}
                className={`min-h-[40px] px-1 rounded-[10px] text-[10.5px] sm:text-xs font-extrabold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#1A7F4B] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c.shortTitle}
              </button>
            );
          })}
        </div>

        {/* Chapter Title & Summary */}
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900">{chapter.title}</h3>
          <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
            {chapter.summary}
          </p>
        </div>

        {/* Illustrated Visual Guide Card */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 min-h-[118px]">
          <ChapterBannerIllustration chapterId={chapter.id} />
        </div>

        {/* Animated Video Walkthrough Player */}
        <div className="bg-slate-900 rounded-2xl p-4 space-y-3 text-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-emerald-300">
                شرح متحرك تفاعلي
              </span>
              <span className="text-[11px] font-bold text-slate-400">
                مشهد {stepIndex + 1} من {chapter.steps.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-extrabold flex items-center gap-1"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'إيقاف' : 'تشغيل'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStepIndex(0);
                  setIsPlaying(true);
                }}
                aria-label="إعادة التشغيل"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Animated UI Frame */}
          <div className="bg-[#F4F6F5] text-slate-900 rounded-xl p-3 min-h-[108px] flex flex-col justify-center">
            <AnimatedWalkthroughStage chapterId={chapter.id} stepIndex={stepIndex} />
          </div>

          {/* Active Step Narration */}
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-extrabold text-white">{currentStep.title}</p>
            <p className="text-xs font-semibold text-slate-300 leading-relaxed">
              {currentStep.caption}
            </p>
          </div>

          {/* Video Progress Bar + Step Dots */}
          <div className="space-y-2 pt-0.5">
            <div className="h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1A7F4B] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center gap-1.5">
              {chapter.steps.map((st, idx) => (
                <button
                  key={st.title}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                    idx === stepIndex
                      ? 'bg-[#1A7F4B] text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  خطوة {idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] rounded-[14px] bg-slate-100 text-slate-900 font-extrabold text-sm"
        >
          فهمت، إغلاق الدليل
        </button>
      </div>
    </div>
  );
};
