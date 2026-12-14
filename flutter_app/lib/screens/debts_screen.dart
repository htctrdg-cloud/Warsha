import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/dukkani_models.dart';
import '../services/local_sync_service.dart';

class DebtsScreen extends StatefulWidget {
  final DukkaniStore store;
  const DebtsScreen({super.key, required this.store});

  @override
  State<DebtsScreen> createState() => _DebtsScreenState();
}

class _DebtsScreenState extends State<DebtsScreen> {
  String _filter = 'all'; // all | late | cash | wallet

  Future<void> _sendWhatsAppReminder(CustomerModel customer) async {
    var digits = customer.phone.replaceAll(RegExp(r'[^\d]'), '');
    if (digits.startsWith('7') && digits.length == 9) {
      digits = '967$digits';
    } else if (digits.startsWith('07') && digits.length == 10) {
      digits = '967${digits.substring(1)}';
    }
    final msg = Uri.encodeComponent(
      'هلا ${customer.name}، باقي عليك ${formatRiyal(customer.totalDebt)} ريال من حساب الدكان، الله يحفظك مر علينا اليوم، شكراً',
    );
    await launchUrl(Uri.parse('https://wa.me/$digits?text=$msg'), mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final debtors = widget.store.customers
        .where((c) => !c.isArchived && c.totalDebt > 0)
        .toList()
      ..sort((a, b) => b.totalDebt.compareTo(a.totalDebt));

    final totalDebts = debtors.fold<double>(0, (s, c) => s + c.totalDebt);

    final filtered = debtors.where((c) {
      if (_filter == 'late') return c.daysSinceLastPayment >= 7;
      if (_filter == 'cash') {
        return widget.store.sales
            .any((s) => s.customerId == c.id && s.paymentMethod == PaymentMethod.cash);
      }
      if (_filter == 'wallet') {
        return widget.store.sales.any((s) => s.customerId == c.id && s.paymentMethod.isWallet);
      }
      return true;
    }).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
          child: Text(
            'إجمالي الديون عليك: ${formatRiyal(totalDebts)} ريال',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Colors.red.shade700),
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          children: [
            ChoiceChip(label: const Text('الكل'), selected: _filter == 'all', onSelected: (_) => setState(() => _filter = 'all')),
            ChoiceChip(label: const Text('المتأخرين'), selected: _filter == 'late', onSelected: (_) => setState(() => _filter = 'late')),
            ChoiceChip(label: const Text('نقدي'), selected: _filter == 'cash', onSelected: (_) => setState(() => _filter = 'cash')),
            ChoiceChip(label: const Text('محفظة'), selected: _filter == 'wallet', onSelected: (_) => setState(() => _filter = 'wallet')),
          ],
        ),
        const SizedBox(height: 12),
        ...filtered.map((c) {
          final days = c.daysSinceLastPayment;
          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(c.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    Text(
                      '${formatRiyal(c.totalDebt)} ريال',
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Colors.red.shade700),
                    ),
                  ],
                ),
                if (days >= 14)
                  const Text('تأخر 14 يوم', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold))
                else if (days >= 7)
                  const Text('تأخر 7 أيام', style: TextStyle(color: Colors.orange, fontWeight: FontWeight.bold)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF1A7F4B), foregroundColor: Colors.white),
                        onPressed: () => widget.store.recordPayment(
                          customerId: c.id,
                          amount: c.totalDebt,
                          method: PaymentMethod.cash,
                        ),
                        child: const Text('سدد'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => _sendWhatsAppReminder(c),
                        child: const Text('ذكره بالواتساب'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextButton(
                        onPressed: () => widget.store.forgiveDebt(c.id),
                        child: const Text('سامح'),
                      ),
                    ),
                    Expanded(
                      child: TextButton(
                        onPressed: () => widget.store.archiveCustomer(c.id),
                        child: const Text('أرشيف'),
                      ),
                    ),
                    Expanded(
                      child: TextButton(
                        onPressed: () => widget.store.toggleBlockCustomer(c.id),
                        child: Text(c.isBlocked ? 'فك الحظر' : 'حظر - نقد فقط'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );
        }),
      ],
    );
  }
}
