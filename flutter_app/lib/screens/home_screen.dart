import 'package:flutter/material.dart';
import '../models/dukkani_models.dart';
import '../services/local_sync_service.dart';

class HomeScreen extends StatefulWidget {
  final DukkaniStore store;
  final VoidCallback onGoNewSale;
  final VoidCallback onGoDebts;

  const HomeScreen({
    super.key,
    required this.store,
    required this.onGoNewSale,
    required this.onGoDebts,
  });

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  String _salesFilter = 'all'; // all | cash | wallet

  bool _isSameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  bool _isWithinDays(DateTime d, int days) {
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day).subtract(Duration(days: days - 1));
    return !d.isBefore(start);
  }

  void _showAddPurchaseDialog() {
    final amountCtrl = TextEditingController();
    final noteCtrl = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          right: 20,
          left: 20,
          top: 20,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'اشتريت بضاعة اليوم',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: amountCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: 'المبلغ بالريال',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: noteCtrl,
              decoration: InputDecoration(
                labelText: 'ملاحظة (اختياري)',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 54,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF1A7F4B),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                onPressed: () {
                  final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                  if (amt > 0) {
                    widget.store.addPurchase(amt, noteCtrl.text.trim());
                    Navigator.pop(ctx);
                  }
                },
                child: const Text('حفظ', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final todaySales = widget.store.sales.where((s) => _isSameDay(s.date, now)).toList();
    final todayPayments = widget.store.payments
        .where((p) => !p.isForgiven && _isSameDay(p.date, now))
        .toList();
    final todayPurchases = widget.store.purchases.where((p) => _isSameDay(p.date, now)).toList();

    final soldToday = todaySales.fold<double>(0, (s, e) => s + e.totalSelling);
    final profitToday = todaySales.fold<double>(0, (s, e) => s + e.totalProfit);
    final profitWeek = widget.store.sales
        .where((s) => _isWithinDays(s.date, 7))
        .fold<double>(0, (s, e) => s + e.totalProfit);
    final profitMonth = widget.store.sales
        .where((s) => _isWithinDays(s.date, 30))
        .fold<double>(0, (s, e) => s + e.totalProfit);

    double sumMethodToday(PaymentMethod m) =>
        todaySales.where((s) => s.paymentMethod == m).fold<double>(0, (s, e) => s + e.paid) +
        todayPayments.where((p) => p.paymentMethod == m).fold<double>(0, (s, e) => s + e.amount);

    final debtors = widget.store.customers
        .where((c) => !c.isArchived && c.totalDebt > 0)
        .toList();
    final totalDebt = debtors.fold<double>(0, (s, c) => s + c.totalDebt);
    final lateDebtors = debtors.where((c) => c.daysSinceLastPayment >= 7).toList();
    final purchasedToday = todayPurchases.fold<double>(0, (s, p) => s + p.amount);

    final filteredSales = widget.store.sales.where((s) {
      if (_salesFilter == 'cash') return s.paymentMethod == PaymentMethod.cash;
      if (_salesFilter == 'wallet') return s.paymentMethod.isWallet;
      return true;
    }).take(15).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // 3 Cards in Row
        Row(
          children: [
            Expanded(
              child: _TopMetricCard(
                title: 'بعت اليوم',
                amount: '${formatRiyal(soldToday)} ريال',
                background: Colors.white,
                textColor: Colors.black87,
                titleColor: Colors.grey.shade600,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _TopMetricCard(
                title: 'ربحك اليوم',
                amount: '${formatRiyal(profitToday)} ريال',
                background: const Color(0xFF1A7F4B),
                textColor: Colors.white,
                titleColor: Colors.white70,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: InkWell(
                onTap: widget.onGoDebts,
                borderRadius: BorderRadius.circular(16),
                child: _TopMetricCard(
                  title: 'ديون',
                  amount: '${formatRiyal(totalDebt)} ريال',
                  subtitle: '${debtors.length} زبائن',
                  background: Colors.white,
                  textColor: Colors.red.shade700,
                  titleColor: Colors.grey.shade600,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),

        // Big Center Button
        SizedBox(
          height: 60,
          child: ElevatedButton.icon(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF1A7F4B),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            ),
            onPressed: widget.onGoNewSale,
            icon: const Icon(Icons.add_rounded, size: 28),
            label: const Text(
              'بيع جديد',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
            ),
          ),
        ),
        const SizedBox(height: 14),

        if (lateDebtors.isNotEmpty) ...[
          InkWell(
            onTap: widget.onGoDebts,
            borderRadius: BorderRadius.circular(16),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.amber.shade300),
              ),
              child: Row(
                children: [
                  Icon(Icons.warning_amber_rounded, color: Colors.amber.shade800),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'هذولا الزبائن المتأخرين عليك اليوم',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        Text(
                          lateDebtors.map((d) => d.name).join(' · '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
        ],

        // Breakdown Grid
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 2.1,
          children: [
            _SmallInfoCard('استلمت نقد', '${formatRiyal(sumMethodToday(PaymentMethod.cash))} ريال'),
            _SmallInfoCard('استلمت عبر جيب', '${formatRiyal(sumMethodToday(PaymentMethod.jeeb))} ريال'),
            _SmallInfoCard('استلمت عبر ون كاش', '${formatRiyal(sumMethodToday(PaymentMethod.onecash))} ريال'),
            _SmallInfoCard('استلمت عبر الكريمي جوالي', '${formatRiyal(sumMethodToday(PaymentMethod.kuraimi))} ريال'),
            _SmallInfoCard('باقي ديون على الزبائن', '${formatRiyal(totalDebt)} ريال', valueColor: Colors.red.shade700),
            InkWell(
              onTap: _showAddPurchaseDialog,
              borderRadius: BorderRadius.circular(16),
              child: _SmallInfoCard('اشتريت بضاعة اليوم', '${formatRiyal(purchasedToday)} ريال'),
            ),
            _SmallInfoCard('ربحك هذا الأسبوع', '${formatRiyal(profitWeek)} ريال', valueColor: const Color(0xFF1A7F4B)),
            _SmallInfoCard('ربحك هذا الشهر', '${formatRiyal(profitMonth)} ريال', valueColor: const Color(0xFF1A7F4B)),
          ],
        ),
        const SizedBox(height: 16),

        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'آخر المبيعات',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            Wrap(
              spacing: 6,
              children: [
                ChoiceChip(
                  label: const Text('الكل'),
                  selected: _salesFilter == 'all',
                  onSelected: (_) => setState(() => _salesFilter = 'all'),
                ),
                ChoiceChip(
                  label: const Text('الكاش فقط'),
                  selected: _salesFilter == 'cash',
                  onSelected: (_) => setState(() => _salesFilter = 'cash'),
                ),
                ChoiceChip(
                  label: const Text('المحفظة فقط'),
                  selected: _salesFilter == 'wallet',
                  onSelected: (_) => setState(() => _salesFilter = 'wallet'),
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 10),

        if (filteredSales.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Text(
              'ما في مبيعات مسجلة بعد',
              textAlign: TextAlign.center,
              style: TextStyle(fontWeight: FontWeight.bold, color: Colors.black54),
            ),
          )
        else
          ...filteredSales.map((sale) => Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  boxShadow: [
                    BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 8),
                  ],
                ),
                child: Row(
                  children: [
                    CircleAvatar(
                      backgroundColor: const Color(0xFF1A7F4B).withValues(alpha: 0.1),
                      child: Icon(
                        sale.paymentMethod.isWallet
                            ? Icons.smartphone_rounded
                            : Icons.payments_rounded,
                        color: const Color(0xFF1A7F4B),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            sale.itemsSummary.isNotEmpty ? sale.itemsSummary : 'بيعة',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                          ),
                          Text(
                            '${sale.customerName} · ${sale.paymentMethod.shortLabel}',
                            style: const TextStyle(fontSize: 12, color: Colors.black54),
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '${formatRiyal(sale.totalSelling)} ريال',
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                        ),
                        Text(
                          sale.remaining > 0
                              ? 'باقي ${formatRiyal(sale.remaining)}'
                              : 'ربحت ${formatRiyal(sale.totalProfit)}',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: sale.remaining > 0 ? Colors.red.shade700 : const Color(0xFF1A7F4B),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              )),
      ],
    );
  }
}

class _TopMetricCard extends StatelessWidget {
  final String title;
  final String amount;
  final String? subtitle;
  final Color background;
  final Color textColor;
  final Color titleColor;

  const _TopMetricCard({
    required this.title,
    required this.amount,
    this.subtitle,
    required this.background,
    required this.textColor,
    required this.titleColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 8)],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: titleColor)),
          const SizedBox(height: 8),
          Text(
            amount,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: textColor),
          ),
          if (subtitle != null)
            Text(subtitle!, style: TextStyle(fontSize: 11, color: textColor.withValues(alpha: 0.8))),
        ],
      ),
    );
  }
}

class _SmallInfoCard extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;

  const _SmallInfoCard(this.label, this.value, {this.valueColor});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 8)],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 12, color: Colors.black54, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: valueColor ?? Colors.black87,
            ),
          ),
        ],
      ),
    );
  }
}
