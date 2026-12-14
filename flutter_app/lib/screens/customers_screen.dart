import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/dukkani_models.dart';
import '../services/local_sync_service.dart';

class CustomersScreen extends StatefulWidget {
  final DukkaniStore store;
  const CustomersScreen({super.key, required this.store});

  @override
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends State<CustomersScreen> {
  String _query = '';
  String? _selectedCustomerId;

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
    final url = Uri.parse('https://wa.me/$digits?text=$msg');
    await launchUrl(url, mode: LaunchMode.externalApplication);
  }

  void _showAddCustomerSheet() {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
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
            const Text('زبون جديد', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(
              controller: nameCtrl,
              decoration: InputDecoration(
                labelText: 'اسم الزبون',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: InputDecoration(
                labelText: 'رقم الجوال',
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
                  if (nameCtrl.text.trim().isNotEmpty) {
                    widget.store.addCustomer(nameCtrl.text.trim(), phoneCtrl.text.trim());
                    Navigator.pop(ctx);
                  }
                },
                child: const Text('حفظ الزبون', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showPaySheet(CustomerModel customer) {
    final amountCtrl = TextEditingController(
      text: customer.totalDebt > 0 ? customer.totalDebt.round().toString() : '',
    );
    final noteCtrl = TextEditingController();
    var method = PaymentMethod.cash;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            right: 20,
            left: 20,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'سداد دين: ${customer.name}',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: amountCtrl,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    labelText: 'كم دفع؟ (ريال)',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                ),
                const SizedBox(height: 12),
                const Text('كيف دفع؟', style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: PaymentMethod.values.map((m) {
                    final selected = method == m;
                    return ChoiceChip(
                      label: Text(m.arabicLabel),
                      selected: selected,
                      onSelected: (_) => setModalState(() => method = m),
                    );
                  }).toList(),
                ),
                if (method.isWallet) ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: noteCtrl,
                    decoration: InputDecoration(
                      labelText: 'رقم الحوالة أو ملاحظة',
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                    ),
                  ),
                ],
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
                        widget.store.recordPayment(
                          customerId: customer.id,
                          amount: amt,
                          method: method,
                          note: noteCtrl.text.trim(),
                        );
                        Navigator.pop(ctx);
                      }
                    },
                    child: const Text('تأكيد السداد', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_selectedCustomerId != null) {
      final customer = widget.store.customers.firstWhere(
        (c) => c.id == _selectedCustomerId,
        orElse: () => CustomerModel(id: '', name: ''),
      );
      if (customer.id.isNotEmpty) {
        final custSales = widget.store.sales.where((s) => s.customerId == customer.id).toList();
        final custPayments =
            widget.store.payments.where((p) => p.customerId == customer.id).toList();
        final profitFromCust = custSales.fold<double>(0, (s, e) => s + e.totalProfit);

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => setState(() => _selectedCustomerId = null),
                icon: const Icon(Icons.arrow_forward_rounded),
                label: const Text('رجوع إلى زبائني'),
              ),
            ),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(customer.name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                  Text(
                    customer.totalDebt > 0
                        ? 'باقي عليه: ${formatRiyal(customer.totalDebt)} ريال'
                        : 'مسدد',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: customer.totalDebt > 0 ? Colors.red.shade700 : const Color(0xFF1A7F4B),
                    ),
                  ),
                  Text('ربحت منه: ${formatRiyal(profitFromCust)} ريال'),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: SizedBox(
                          height: 52,
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF1A7F4B),
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                            onPressed: () => _showPaySheet(customer),
                            child: const Text('سدد', style: TextStyle(fontWeight: FontWeight.bold)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: SizedBox(
                          height: 52,
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                            onPressed: () => _sendWhatsAppReminder(customer),
                            child: const Text('ذكره بالواتساب', style: TextStyle(fontWeight: FontWeight.bold)),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const Text('سجل الدفعات', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            const SizedBox(height: 8),
            ...custPayments.map((p) => Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                  child: Text(
                    p.isForgiven
                        ? 'سامحته لوجه الله (${formatRiyal(p.amount)} ريال)'
                        : 'سدد ${formatRiyal(p.amount)} عبر ${p.paymentMethod.shortLabel} - بتاريخ ${formatArabicDate(p.date)}',
                    style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF1A7F4B)),
                  ),
                )),
          ],
        );
      }
    }

    final list = widget.store.customers
        .where((c) => !c.isArchived && (_query.isEmpty || c.name.contains(_query)))
        .toList()
      ..sort((a, b) => b.totalDebt.compareTo(a.totalDebt));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  onChanged: (v) => setState(() => _query = v.trim()),
                  decoration: InputDecoration(
                    hintText: 'دور على زبون...',
                    prefixIcon: const Icon(Icons.search_rounded),
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              SizedBox(
                height: 52,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF1A7F4B),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  onPressed: _showAddCustomerSheet,
                  child: const Text('زبون جديد +', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: list.length,
            itemBuilder: (context, index) {
              final c = list[index];
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                child: ListTile(
                  onTap: () => setState(() => _selectedCustomerId = c.id),
                  leading: CircleAvatar(
                    backgroundColor: const Color(0xFF1A7F4B).withValues(alpha: 0.12),
                    child: Text(
                      c.name.isNotEmpty ? c.name[0] : 'ز',
                      style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF1A7F4B)),
                    ),
                  ),
                  title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text(c.phone.isEmpty ? 'بدون رقم' : c.phone),
                  trailing: Text(
                    c.totalDebt > 0 ? '${formatRiyal(c.totalDebt)} ريال' : 'مسدد',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: c.totalDebt > 0 ? Colors.red.shade700 : const Color(0xFF1A7F4B),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
