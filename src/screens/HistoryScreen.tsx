import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  Lock,
  Banknote,
  Smartphone,
  ShoppingBag,
  X,
  Wallet,
  ReceiptText,
  Wrench,
} from 'lucide-react';
import {
  ClosedDayRecord,
  DepartmentType,
  Purchase,
  ReceiptVoucher,
  RepairOrder,
  Sale,
  formatArabicDate,
  formatArabicFullDate,
  formatArabicTime,
  formatRiyal,
  getCurrencyUnit,
  getPaymentMethodShort,
  isWalletPayment,
} from '../types';
import { OpenDayContext } from '../lib/dayClosing';

interface HistoryScreenProps {
  isAccountantMode?: boolean;
  closedDays: ClosedDayRecord[];
  openDayContext?: OpenDayContext;
  sales?: Sale[];
  purchases?: Purchase[];
  repairs?: RepairOrder[];
  receiptVouchers?: ReceiptVoucher[];
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({
  isAccountantMode = false,
  closedDays,
  openDayContext,
  sales = [],
  purchases = [],
  repairs = [],
  receiptVouchers = [],
}) => {
  const currencyUnit = getCurrencyUnit();
  const [selectedDay, setSelectedDay] = useState<ClosedDayRecord | null>(null);
  const [departmentFilter, setDepartmentFilter] = useState<'all' | DepartmentType>('all');

  const sortedDays = useMemo(
    () =>
      [...closedDays].sort(
        (a, b) => new Date(a.closedAt).getTime() - new Date(b.closedAt).getTime()
      ),
    [closedDays]
  );

  // Cumulative Reports separated by department (الكل / صيانة الأجهزة / مبيعات القطع)
  const reportTotals = useMemo(() => {
    const directPartsSales = sales
      .filter((s) => (s.department ?? 'direct_parts') === 'direct_parts')
      .reduce((sum, s) => sum + s.totalSelling, 0);
    const directPartsProfit = sales
      .filter((s) => (s.department ?? 'direct_parts') === 'direct_parts')
      .reduce((sum, s) => sum + s.totalProfit, 0);
    const directPartsPurchases = purchases
      .filter((p) => (p.department ?? 'direct_parts') === 'direct_parts')
      .reduce((sum, p) => sum + p.amount, 0);

    const repairDirectSales = sales
      .filter((s) => s.department === 'repair')
      .reduce((sum, s) => sum + s.totalSelling, 0);
    const repairDirectProfit = sales
      .filter((s) => s.department === 'repair')
      .reduce((sum, s) => sum + s.totalProfit, 0);
    const repairPurchases = purchases
      .filter((p) => p.department === 'repair')
      .reduce((sum, p) => sum + p.amount, 0);

    const validRepairs = repairs.filter((r) => r.status !== 'cancelled');
    const repairOrdersTotal = validRepairs.reduce((sum, r) => sum + r.totalCost, 0);
    const repairFeesTotal = validRepairs.reduce((sum, r) => sum + r.repairFee, 0);
    const repairPartsTotal = validRepairs.reduce((sum, r) => sum + r.partsTotal, 0);
    const repairPartsCost = validRepairs.reduce(
      (sum, r) =>
        sum + r.partsUsed.reduce((pSum, pu) => pSum + (pu.totalCost || 0), 0),
      0
    );
    const repairOrdersProfit = repairOrdersTotal - repairPartsCost;

    const repairRevenue = repairOrdersTotal + repairDirectSales;
    const repairProfit = repairOrdersProfit + repairDirectProfit;

    const vouchersNet = receiptVouchers.reduce(
      (sum, v) => sum + (Number(v.amount) || 0),
      0
    );

    const activeRepairsCount = repairs.filter(
      (r) => r.status === 'under_repair' || r.status === 'ready'
    ).length;
    const deliveredRepairsCount = repairs.filter((r) => r.status === 'delivered').length;

    return {
      directPartsSales,
      directPartsProfit,
      directPartsPurchases,
      repairRevenue,
      repairProfit,
      repairFeesTotal,
      repairPartsTotal,
      repairPurchases,
      allSales: directPartsSales + repairRevenue,
      allProfit: directPartsProfit + repairProfit,
      allPurchases: directPartsPurchases + repairPurchases,
      vouchersNet,
      activeRepairsCount,
      deliveredRepairsCount,
    };
  }, [sales, purchases, repairs, receiptVouchers]);

  const filteredModalSales = useMemo(() => {
    if (!selectedDay) return [];
    const list =
      departmentFilter === 'all'
        ? selectedDay.salesSnapshot
        : selectedDay.salesSnapshot.filter(
            (s) => (s.department ?? 'direct_parts') === departmentFilter
          );
    return [...list].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [selectedDay, departmentFilter]);

  const filteredModalPurchases = useMemo(() => {
    if (!selectedDay) return [];
    const list =
      departmentFilter === 'all'
        ? selectedDay.purchasesSnapshot
        : selectedDay.purchasesSnapshot.filter(
            (p) => (p.department ?? 'direct_parts') === departmentFilter
          );
    return [...list].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [selectedDay, departmentFilter]);

  const sortedModalVouchers = useMemo(() => {
    if (!selectedDay?.vouchersSnapshot) return [];
    return [...selectedDay.vouchersSnapshot].sort(
      (a, b) => new Date(a.paymentDate).getTime() - new Date(b.paymentDate).getTime()
    );
  }, [selectedDay]);

  const sortedModalPayments = useMemo(() => {
    if (!selectedDay?.paymentsSnapshot) return [];
    return [...selectedDay.paymentsSnapshot].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [selectedDay]);

  return (
    <div className="space-y-4">
      {/* Department Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 bg-white p-1.5 rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
        {[
          { id: 'all', label: 'الكل' },
          { id: 'repair', label: 'صيانة الأجهزة' },
          { id: 'direct_parts', label: 'مبيعات القطع' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setDepartmentFilter(tab.id as 'all' | DepartmentType)}
            className={`min-h-[42px] px-2 rounded-[12px] text-xs font-extrabold transition-colors whitespace-nowrap ${
              departmentFilter === tab.id
                ? 'bg-[#1A7F4B] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Cumulative Department Reports Summary */}
      <div
        className={`grid ${
          isAccountantMode ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
        } gap-2.5`}
      >
        {departmentFilter === 'all' && (
          <>
            {!isAccountantMode && (
              <>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">إجمالي إيرادات الورشة</p>
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.allSales)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-[#1A7F4B] text-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(26,127,75,0.2)]">
                  <p className="text-[11px] font-bold text-white/90">إجمالي الأرباح التراكمي</p>
                  <p className="text-lg font-extrabold tabular-nums mt-1">
                    {formatRiyal(reportTotals.allProfit)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">مشتريات قطع الغيار</p>
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.allPurchases)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
              </>
            )}
            <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-3.5">
              <p className="text-[11px] font-bold text-[#1A7F4B]">رصيد الصندوق النقدي</p>
              <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                {formatRiyal(openDayContext?.closingCashBalance ?? 0)}{' '}
                <span className="text-[11px]">{currencyUnit}</span>
              </p>
            </div>
            {isAccountantMode && (
              <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                <p className="text-[11px] font-bold text-slate-500">تحصيل سندات القبض</p>
                <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(reportTotals.vouchersNet)} <span className="text-[11px]">{currencyUnit}</span>
                </p>
              </div>
            )}
          </>
        )}

        {departmentFilter === 'direct_parts' && (
          <>
            {!isAccountantMode && (
              <>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">مبيعات القطع المباشرة</p>
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.directPartsSales)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-[#1A7F4B] text-white rounded-[16px] p-3.5">
                  <p className="text-[11px] font-bold text-white/90">أرباح مبيعات القطع</p>
                  <p className="text-lg font-extrabold tabular-nums mt-1">
                    {formatRiyal(reportTotals.directPartsProfit)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">مشتريات قطع الغيار</p>
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.directPartsPurchases)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
              </>
            )}
            <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
              <p className="text-[11px] font-bold text-slate-500">تحصيل سندات القبض</p>
              <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                {formatRiyal(reportTotals.vouchersNet)} <span className="text-[11px]">{currencyUnit}</span>
              </p>
            </div>
            {isAccountantMode && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-3.5">
                <p className="text-[11px] font-bold text-[#1A7F4B]">رصيد الصندوق النقدي</p>
                <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(openDayContext?.closingCashBalance ?? 0)}{' '}
                  <span className="text-[11px]">{currencyUnit}</span>
                </p>
              </div>
            )}
          </>
        )}

        {departmentFilter === 'repair' && (
          <>
            {!isAccountantMode && (
              <>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">إيرادات الصيانة</p>
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.repairRevenue)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-[#1A7F4B] text-white rounded-[16px] p-3.5">
                  <p className="text-[11px] font-bold text-white/90">أرباح الصيانة</p>
                  <p className="text-lg font-extrabold tabular-nums mt-1">
                    {formatRiyal(reportTotals.repairProfit)} <span className="text-[11px]">{currencyUnit}</span>
                  </p>
                </div>
                <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  <p className="text-[11px] font-bold text-slate-500">أجرة الإصلاح / القطع</p>
                  <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRiyal(reportTotals.repairFeesTotal)} / {formatRiyal(reportTotals.repairPartsTotal)}
                  </p>
                </div>
              </>
            )}
            <div className="bg-emerald-50 border border-emerald-200 rounded-[16px] p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-[#1A7F4B]">الأجهزة</p>
                <Wrench className="w-3.5 h-3.5 text-[#1A7F4B]" />
              </div>
              <p className="text-sm font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                نشط {reportTotals.activeRepairsCount} · مُسلّم {reportTotals.deliveredRepairsCount}
              </p>
            </div>
            {isAccountantMode && (
              <div className="bg-white rounded-[16px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                <p className="text-[11px] font-bold text-slate-500">تحصيل سندات القبض</p>
                <p className="text-lg font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(reportTotals.vouchersNet)} <span className="text-[11px]">{currencyUnit}</span>
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Closed Days Header */}
      <div className="bg-white rounded-[16px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#1A7F4B] flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              سجل الأيام المقفلة
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              كل يوم مقفل محفوظ بتاريخه مع ترحيل رصيد الصندوق تلقائياً — اضغط لعرض التفاصيل
            </p>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-extrabold tabular-nums shrink-0">
          {sortedDays.length} يوم
        </span>
      </div>

      {sortedDays.length === 0 ? (
        <div className="bg-white rounded-[16px] p-8 text-center shadow-[0_2px_10px_rgba(0,0,0,0.04)] space-y-2">
          <Lock className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-base font-extrabold text-slate-700">لا توجد أيام مقفلة بعد</p>
          <p className="text-xs sm:text-sm text-slate-500">
            عندما تضغط على &quot;اقفال اليوم&quot; من الرئيسية سيُحفظ اليوم هنا تلقائياً
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-[16px] shadow-[0_2px_10px_rgba(0,0,0,0.04)] overflow-hidden">
          <div className="grid grid-cols-12 items-center px-3.5 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] sm:text-xs font-extrabold text-slate-500">
            <span className="col-span-4">التاريخ</span>
            {!isAccountantMode ? (
              <>
                <span className="col-span-3 text-center">بعت</span>
                <span className="col-span-2 text-center">ربحك</span>
                <span className="col-span-3 text-left pl-4">اشتريت</span>
              </>
            ) : (
              <>
                <span className="col-span-4 text-center">التحصيل</span>
                <span className="col-span-4 text-left pl-4">العمليات</span>
              </>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {sortedDays.map((day) => (
              <button
                key={day.id}
                type="button"
                onClick={() => setSelectedDay(day)}
                className="w-full grid grid-cols-12 items-center px-3.5 sm:px-4 py-3.5 text-right hover:bg-emerald-50/40 active:bg-emerald-50 transition-colors"
              >
                <div className="col-span-4 flex items-center gap-1.5 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate block">
                      {formatArabicDate(day.dayDate)}
                    </span>
                    {typeof day.closingCashBalance === 'number' && (
                      <span className="text-[10px] font-bold text-[#1A7F4B] tabular-nums">
                        الصندوق: {formatRiyal(day.closingCashBalance)}
                      </span>
                    )}
                  </div>
                </div>

                {!isAccountantMode ? (
                  <>
                    <div className="col-span-3 text-center">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatRiyal(day.totalSales)}
                      </span>
                    </div>

                    <div className="col-span-2 text-center">
                      <span className="text-xs sm:text-sm font-extrabold text-[#1A7F4B] tabular-nums">
                        {formatRiyal(day.totalProfit)}
                      </span>
                    </div>

                    <div className="col-span-3 flex items-center justify-end gap-1">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-700 tabular-nums">
                        {formatRiyal(day.totalPurchases)}
                      </span>
                      <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="col-span-4 text-center">
                      <span className="text-xs sm:text-sm font-extrabold text-[#1A7F4B] tabular-nums">
                        {formatRiyal(day.totalDebtCollected ?? 0)}
                      </span>
                    </div>

                    <div className="col-span-4 flex items-center justify-end gap-1">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-700 tabular-nums">
                        {(day.salesCount || 0) +
                          (day.paymentsCount ??
                            (day.paymentsSnapshot?.length ?? 0) +
                              (day.vouchersSnapshot?.length ?? 0))}{' '}
                        عملية
                      </span>
                      <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Read-only Closed Day Details Modal */}
      {selectedDay && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    تفاصيل يوم {formatArabicFullDate(selectedDay.dayDate)}
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-extrabold">
                    <Lock className="w-3 h-3" />
                    مقفل
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                  أُقفل بتاريخ {formatArabicDate(selectedDay.closedAt)} ·{' '}
                  {formatArabicTime(selectedDay.closedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Summary Cards + Cashbox Carry-Forward */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {!isAccountantMode && (
                <>
                  <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200">
                    <p className="text-[11px] font-bold text-slate-500">إجمالي البيع</p>
                    <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatRiyal(selectedDay.totalSales)}{' '}
                      <span className="text-[11px] font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                  <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200">
                    <p className="text-[11px] font-bold text-[#1A7F4B]">إجمالي الربح</p>
                    <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                      {formatRiyal(selectedDay.totalProfit)}{' '}
                      <span className="text-[11px] font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200">
                    <p className="text-[11px] font-bold text-slate-500">إجمالي المشتريات</p>
                    <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatRiyal(selectedDay.totalPurchases)}{' '}
                      <span className="text-[11px] font-semibold">{currencyUnit}</span>
                    </p>
                  </div>
                </>
              )}
              <div
                className={`bg-slate-50 rounded-2xl p-3 border border-slate-200 ${
                  isAccountantMode ? 'col-span-2 sm:col-span-4' : ''
                }`}
              >
                <p className="text-[11px] font-bold text-slate-500">عدد المبيعات</p>
                <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1">
                  {selectedDay.salesCount} عملية
                </p>
              </div>
              <div className="col-span-2 bg-slate-50 rounded-2xl p-3 border border-slate-200">
                <p className="text-[11px] font-bold text-slate-500">رصيد الصندوق الافتتاحي</p>
                <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1">
                  {formatRiyal(selectedDay.openingCashBalance ?? 0)}{' '}
                  <span className="text-[11px] font-semibold">{currencyUnit}</span>
                </p>
              </div>
              <div className="col-span-2 bg-emerald-50 rounded-2xl p-3 border border-emerald-200">
                <p className="text-[11px] font-bold text-[#1A7F4B]">
                  رصيد الصندوق الختامي (المُرحّل)
                </p>
                <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums mt-1">
                  {formatRiyal(selectedDay.closingCashBalance ?? 0)}{' '}
                  <span className="text-[11px] font-semibold">{currencyUnit}</span>
                </p>
              </div>
              <div className="col-span-2 sm:col-span-4 bg-emerald-50/70 rounded-2xl p-3 border border-emerald-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-[#1A7F4B]">حصلت ديون اليوم</p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {selectedDay.paymentsCount ?? selectedDay.paymentsSnapshot?.length ?? 0} دفعة وسند
                  </p>
                </div>
                <p className="text-base font-extrabold text-[#1A7F4B] tabular-nums">
                  {formatRiyal(selectedDay.totalDebtCollected ?? 0)}{' '}
                  <span className="text-[11px] font-semibold">{currencyUnit}</span>
                </p>
              </div>
            </div>

            {/* Sales of that closed day */}
            <div className="space-y-2">
              <h4 className="text-sm font-extrabold text-slate-900">
                عمليات البيع ({filteredModalSales.length})
              </h4>
              {filteredModalSales.length === 0 ? (
                <p className="text-xs font-semibold text-slate-500 bg-slate-50 rounded-xl p-3">
                  لا توجد عمليات بيع في هذا التصنيف لهذا اليوم
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredModalSales.map((sale) => {
                    const isWallet = isWalletPayment(sale.paymentMethod);
                    return (
                      <div
                        key={sale.id}
                        className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isWallet
                                ? 'bg-emerald-100 text-[#1A7F4B]'
                                : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                          >
                            {isWallet ? (
                              <Smartphone className="w-4 h-4" />
                            ) : (
                              <Banknote className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                              {sale.itemsSummary || sale.manualNote || 'بيعة عامة'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500 truncate">
                              {sale.customerName} · {getPaymentMethodShort(sale.paymentMethod)} ·{' '}
                              {formatArabicTime(sale.date)}
                            </p>
                          </div>
                        </div>
                        <div className="text-left shrink-0">
                          <p className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatRiyal(sale.totalSelling)} {currencyUnit}
                          </p>
                          {sale.remaining > 0 ? (
                            <p className="text-[11px] font-bold text-red-600 tabular-nums">
                              دين {formatRiyal(sale.remaining)}
                            </p>
                          ) : !isAccountantMode ? (
                            <p className="text-[11px] font-bold text-[#1A7F4B] tabular-nums">
                              ربح {formatRiyal(sale.totalProfit)}
                            </p>
                          ) : (
                            <p className="text-[11px] font-bold text-[#1A7F4B]">مدفوع</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Purchases of that closed day (Owner only) */}
            {!isAccountantMode && (
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold text-slate-900">
                  المشتريات ({filteredModalPurchases.length})
                </h4>
              {filteredModalPurchases.length === 0 ? (
                <p className="text-xs font-semibold text-slate-500 bg-slate-50 rounded-xl p-3">
                  لا توجد مشتريات مسجلة في هذا التصنيف لهذا اليوم
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredModalPurchases.map((pur) => (
                    <div
                      key={pur.id}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-slate-900">
                          <ShoppingBag className="w-4 h-4 text-[#1A7F4B]" />
                          <span className="text-xs sm:text-sm font-extrabold tabular-nums">
                            {formatRiyal(pur.amount)} {currencyUnit}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {formatArabicTime(pur.date)}
                        </span>
                      </div>
                      {pur.note && (
                        <p className="text-xs font-semibold text-slate-700">{pur.note}</p>
                      )}
                      {pur.adjustedItems && pur.adjustedItems.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {pur.adjustedItems.map((adj, idx) => (
                            <span
                              key={`${pur.id}_adj_${idx}`}
                              className="px-2 py-0.5 rounded-lg bg-emerald-100 text-[#1A7F4B] text-[11px] font-extrabold"
                            >
                              {adj.name} +{adj.quantity}
                              {adj.isNew ? ' (جديد)' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              </div>
            )}

            {/* Receipt Vouchers & Reversals in that Closed Day */}
            {sortedModalVouchers.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold text-slate-900">
                  سندات القبض والقيود العكسية ({sortedModalVouchers.length})
                </h4>
                <div className="space-y-2">
                  {sortedModalVouchers.map((v) => (
                    <div
                      key={v.id}
                      className={`border rounded-xl p-3 flex items-center justify-between gap-2 ${
                        v.isReversal
                          ? 'bg-red-50/60 border-red-200'
                          : 'bg-emerald-50/50 border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ReceiptText
                          className={`w-4 h-4 shrink-0 ${
                            v.isReversal ? 'text-red-600' : 'text-[#1A7F4B]'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                            {v.isReversal
                              ? `قيد عكسي #${v.voucherNumber} — ${v.customerName}`
                              : `سند #${v.voucherNumber} — ${v.customerName}`}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {getPaymentMethodShort(v.paymentMethod)} · {v.reasonLabel || 'سداد'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs sm:text-sm font-extrabold tabular-nums shrink-0 ${
                          v.amount < 0 ? 'text-red-600' : 'text-[#1A7F4B]'
                        }`}
                      >
                        {v.amount > 0 ? '+' : ''}
                        {formatRiyal(v.amount)} {currencyUnit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sortedModalPayments.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold text-slate-900">
                  تحصيل الديون ({sortedModalPayments.length})
                </h4>
                <div className="space-y-2">
                  {sortedModalPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Wallet className="w-4 h-4 text-[#1A7F4B] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                            {pay.customerName || 'زبون'}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {getPaymentMethodShort(pay.paymentMethod)} · {formatArabicTime(pay.date)}
                            {pay.note ? ` · ${pay.note}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs sm:text-sm font-extrabold text-[#1A7F4B] tabular-nums shrink-0">
                        +{formatRiyal(pay.amount)} {currencyUnit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
