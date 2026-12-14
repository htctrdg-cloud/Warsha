import { RepairDeviceCategory, RepairStatus } from '../types';

export const DEFAULT_REPAIR_CATEGORY_NAMES: string[] = [
  'انفرتر',
  'لوح شمسي',
  'بطارية',
  'مضخة - غطاسة / سطحية / دينمو',
  'محرك كهربائي',
  'منظم شحن MPPT / PWM',
  'شاحن بطارية',
  'مروحة',
  'ثلاجة / فريزر',
  'غسالة',
  'مكيف صحراوي / سبليت',
  'مولد كهربائي',
  'لمبة / كشاف طاقة شمسية',
  'رسيفر',
  'أدوات أخرى',
];

export function createPreloadedRepairCategories(): RepairDeviceCategory[] {
  const baseline = '1970-01-01T00:00:00.000Z';
  return DEFAULT_REPAIR_CATEGORY_NAMES.map((name, idx) => ({
    id: `rcat_${idx + 1}`,
    name,
    isDefault: true,
    updatedAt: baseline,
  }));
}

export const REPAIR_STATUS_META: Record<
  RepairStatus,
  { label: string; bgClass: string; textClass: string; borderClass: string }
> = {
  under_repair: {
    label: 'تحت التصليح',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-200',
  },
  ready: {
    label: 'جاهز',
    bgClass: 'bg-emerald-50',
    textClass: 'text-[#1A7F4B]',
    borderClass: 'border-emerald-200',
  },
  delivered: {
    label: 'تم التسليم',
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-200',
  },
  cancelled: {
    label: 'ملغي',
    bgClass: 'bg-red-50',
    textClass: 'text-red-700',
    borderClass: 'border-red-200',
  },
};

export interface SparePartStarterItem {
  name: string;
  unit: string;
  group: string;
}

export const DEFAULT_SPARE_PARTS: SparePartStarterItem[] = [
  // قطع الانفرتر
  { name: 'موسفيت IRF / IGBT', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'مكثف 450V / 63V / 35V', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'فيوز زجاجي / سيراميك', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'ريليه', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'مقاومة حرارية', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'مروحة تبريد انفرتر 12V / 24V', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'شاشة عرض انفرتر', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'مفتاح تشغيل', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'لوحة تحكم - كرت', unit: 'قطعة', group: 'قطع الانفرتر' },
  { name: 'كابلات توصيل', unit: 'قطعة', group: 'قطع الانفرتر' },

  // قطع اللوح الشمسي
  { name: 'وصلة MC4 ذكر / أنثى', unit: 'زوج', group: 'قطع اللوح الشمسي' },
  { name: 'ديود لوح شمسي', unit: 'قطعة', group: 'قطع اللوح الشمسي' },
  { name: 'علبة توصيل Junction Box', unit: 'قطعة', group: 'قطع اللوح الشمسي' },
  { name: 'كابل شمسي 4mm / 6mm', unit: 'متر', group: 'قطع اللوح الشمسي' },
  { name: 'قاعدة تثبيت لوح', unit: 'قطعة', group: 'قطع اللوح الشمسي' },

  // قطع البطارية
  { name: 'أسيد بطارية', unit: 'لتر', group: 'قطع البطارية' },
  { name: 'ماء مقطر', unit: 'لتر', group: 'قطع البطارية' },
  { name: 'أقطاب بطارية موجب / سالب', unit: 'قطعة', group: 'قطع البطارية' },
  { name: 'غطاء بطارية', unit: 'قطعة', group: 'قطع البطارية' },
  { name: 'مشبك بطارية', unit: 'قطعة', group: 'قطع البطارية' },
  { name: 'حساس حرارة بطارية', unit: 'قطعة', group: 'قطع البطارية' },

  // قطع المضخة والمحرك
  { name: 'رمان - بيرنج', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'سيل - مانع تسرب', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'مكثف تشغيل محرك 20uf / 35uf / 50uf', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'مكثف بدء 100uf / 200uf', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'مروحة محرك', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'ملف نحاس - سلك لف', unit: 'كيلو', group: 'قطع المضخة والمحرك' },
  { name: 'عوامة - حساس مستوى ماء', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'مفتاح ضغط - أوتوماتيك مضخة', unit: 'قطعة', group: 'قطع المضخة والمحرك' },
  { name: 'كابل مضخة غطاس', unit: 'متر', group: 'قطع المضخة والمحرك' },

  // قطع الرسيفر
  { name: 'عدسة رسيفر - LNB', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'كابل دش', unit: 'متر', group: 'قطع الرسيفر' },
  { name: 'طبق دش', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'ريموت رسيفر', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'محول كهرباء رسيفر 12V', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'مدخل HDMI', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'سلك AV', unit: 'قطعة', group: 'قطع الرسيفر' },
  { name: 'سوفت وير رسيفر - تحديث', unit: 'خدمة', group: 'قطع الرسيفر' },

  // قطع عامة
  { name: 'سلك كهرباء 1.5mm / 2.5mm / 4mm / 6mm', unit: 'متر', group: 'قطع عامة' },
  { name: 'شريط عازل - تيب', unit: 'لفة', group: 'قطع عامة' },
  { name: 'لحام - قصدير', unit: 'لفة', group: 'قطع عامة' },
  { name: 'مفاتيح - سويتش', unit: 'قطعة', group: 'قطع عامة' },
  { name: 'مقابس - فيش', unit: 'قطعة', group: 'قطع عامة' },
  { name: 'براغي وصواميل', unit: 'مجموعة', group: 'قطع عامة' },
  { name: 'قاعدة فيوز', unit: 'قطعة', group: 'قطع عامة' },
  { name: 'لمبات إشارة LED', unit: 'قطعة', group: 'قطع عامة' },
];
