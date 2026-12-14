import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../models/dukkani_models.dart';
import '../services/local_sync_service.dart';

class NewSaleScreen extends StatefulWidget {
  final DukkaniStore store;
  const NewSaleScreen({super.key, required this.store});

  @override
  State<NewSaleScreen> createState() => _NewSaleScreenState();
}

class _NewSaleScreenState extends State<NewSaleScreen> {
  final _uuid = const Uuid();
  final _manualNoteCtrl = TextEditingController();
  final _sellingCtrl = TextEditingController();
  final _paidCtrl = TextEditingController();
  final _transferNoteCtrl = TextEditingController();

  String _selectedCustomerId = 'cash_anon';
  String _productQuery = '';
  bool _sellingEdited = false;
  bool _paidEdited = false;
  PaymentMethod _method = PaymentMethod.cash;
  final List<SaleItemModel> _items = [];

  static const _quickKeywords = ['زبادي', 'خبز', 'دجاج', 'بيض', 'حليب', 'سكر'];

  double get _computedCost => _items.fold(0, (s, i) => s + i.totalCost);
  double get _computedSelling => _items.fold(0, (s, i) => s + i.totalSelling);

  double get _effectiveSelling =>
      _sellingEdited ? (double.tryParse(_sellingCtrl.text.trim()) ?? 0) : _computedSelling;

  double get _effectivePaid =>
      _paidEdited ? (double.tryParse(_paidCtrl.text.trim()) ?? 0) : _effectiveSelling;

  void _addProduct(ProductModel p) {
    setState(() {
      final idx = _items.indexWhere((e) => e.productId == p.id);
      if (idx >= 0) {
        _items[idx] = _items[idx].copyWith(quantity: _items[idx].quantity + 1);
      } else {
        _items.add(SaleItemModel(
          productId: p.id,
          name: p.name,
          unit: p.unit,
          quantity: 1,
          costPrice: p.costPrice ?? 0,
          sellingPrice: p.sellingPrice ?? 0,
        ));
      }
      _productQuery = '';
      if (!_sellingEdited) _sellingCtrl.text = _computedSelling.round().toString();
      if (!_paidEdited) _paidCtrl.text = _effectiveSelling.round().toString();
    });
  }

  void _saveSale() async {
    final totalSell = _effectiveSelling;
    if (totalSell <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('اكتب مبلغ البيع في خانة بكم بعت')),
      );
      return;
    }

    final paid = _effectivePaid;
    final remaining = (totalSell - paid).clamp(0, double.infinity).toDouble();

    CustomerModel? customer;
    if (_selectedCustomerId != 'cash_anon') {
      customer = widget.store.customers.firstWhere((c) => c.id == _selectedCustomerId);
    }

    if (remaining > 0 && customer == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('الدين يحتاج اختيار زبون')),
      );
      return;
    }

    if (customer != null && customer.isBlocked && remaining > 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('هذا الزبون محظور — البيع نقد فقط')),
      );
      return;
    }

    if (customer != null && customer.totalDebt > 0 && remaining > 0) {
      final confirm = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('تنبيه دين قديم'),
          content: Text(
            'تنبيه: هذا الزبون عليه ${formatRiyal(customer!.totalDebt)} ريال قديم، هل تريد تعطيه دين جديد؟',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('لا')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('نعم')),
          ],
        ),
      );
      if (confirm != true) return;
    }

    final profit = totalSell - _computedCost;
    final summary = _items.map((i) => '${i.name} (${i.quantity.round()} ${i.unit})').join('، ');

    final sale = SaleModel(
      id: 'sale_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
      customerId: customer?.id,
      customerName: customer?.name ?? 'زبون نقدي',
      totalSelling: totalSell,
      totalCost: _computedCost,
      totalProfit: profit,
      paid: paid,
      remaining: remaining,
      paymentMethod: _method,
      transferNote: _transferNoteCtrl.text.trim(),
      manualNote: _manualNoteCtrl.text.trim(),
      itemsSummary: summary.isNotEmpty ? summary : _manualNoteCtrl.text.trim(),
      itemsList: List.from(_items),
      isDebt: remaining > 0,
    );

    await widget.store.recordSale(sale);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: const Color(0xFF1A7F4B),
        content: Text('تم تسجيل البيع، ربحك ${formatRiyal(profit)} ريال'),
      ),
    );
    setState(() {
      _items.clear();
      _manualNoteCtrl.clear();
      _sellingCtrl.clear();
      _paidCtrl.clear();
      _transferNoteCtrl.clear();
      _sellingEdited = false;
      _paidEdited = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final activeCustomers = widget.store.customers.where((c) => !c.isArchived).toList();
    final remaining = (_effectiveSelling - _effectivePaid).clamp(0, double.infinity).toDouble();
    final profit = _effectiveSelling - _computedCost;
    final matches = _productQuery.isEmpty
        ? <ProductModel>[]
        : widget.store.products.where((p) => p.name.contains(_productQuery)).take(6).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
          child: DropdownButtonFormField<String>(
            initialValue: _selectedCustomerId,
            decoration: const InputDecoration(labelText: 'الزبون'),
            items: [
              const DropdownMenuItem(value: 'cash_anon', child: Text('زبون نقدي - بدون اسم')),
              ...activeCustomers.map((c) => DropdownMenuItem(
                    value: c.id,
                    child: Text('${c.name}${c.totalDebt > 0 ? " (${formatRiyal(c.totalDebt)})" : ""}'),
                  )),
            ],
            onChanged: (v) => setState(() => _selectedCustomerId = v ?? 'cash_anon'),
          ),
        ),
        const SizedBox(height: 12),

        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('أصناف سريعة', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _quickKeywords.map((kw) {
                  return ActionChip(
                    label: Text('+ $kw', style: const TextStyle(fontWeight: FontWeight.bold)),
                    onPressed: () {
                      final found = widget.store.products.firstWhere(
                        (p) => p.name.contains(kw),
                        orElse: () => ProductModel(id: kw, name: kw, unit: 'حبة'),
                      );
                      _addProduct(found);
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              TextField(
                onChanged: (v) => setState(() => _productQuery = v.trim()),
                decoration: InputDecoration(
                  hintText: 'دور على بضاعة...',
                  prefixIcon: const Icon(Icons.search_rounded),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                ),
              ),
              ...matches.map((p) => ListTile(
                    title: Text('${p.name} (${p.unit})'),
                    trailing: Text(
                      p.sellingPrice != null ? '${formatRiyal(p.sellingPrice!)} ريال' : 'بدون سعر',
                    ),
                    onTap: () => _addProduct(p),
                  )),
              const SizedBox(height: 10),
              TextField(
                controller: _manualNoteCtrl,
                decoration: InputDecoration(
                  labelText: 'ايش بعت؟ (اختياري)',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),

        if (_items.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
            child: Column(
              children: _items.asMap().entries.map((entry) {
                final idx = entry.key;
                final item = entry.value;
                return Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        '${item.name} (${item.unit}) · ${formatRiyal(item.totalSelling)} ريال',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                    Row(
                      children: [
                        IconButton(
                          onPressed: () => setState(() {
                            if (item.quantity <= 1) {
                              _items.removeAt(idx);
                            } else {
                              _items[idx] = item.copyWith(quantity: item.quantity - 1);
                            }
                          }),
                          icon: const Icon(Icons.remove_circle_outline),
                        ),
                        Text(item.quantity.round().toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                        IconButton(
                          onPressed: () => setState(() {
                            _items[idx] = item.copyWith(quantity: item.quantity + 1);
                          }),
                          icon: const Icon(Icons.add_circle_outline, color: Color(0xFF1A7F4B)),
                        ),
                      ],
                    ),
                  ],
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 12),
        ],

        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _sellingCtrl,
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() => _sellingEdited = true),
                decoration: InputDecoration(
                  labelText: 'بكم بعت؟ (ريال)',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _paidCtrl,
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() => _paidEdited = true),
                decoration: InputDecoration(
                  labelText: 'كم دفع؟ (ريال)',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                ),
              ),
              const SizedBox(height: 12),
              const Text('كيف دفع؟', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: PaymentMethod.values.map((m) {
                  return ChoiceChip(
                    label: Text(m.arabicLabel),
                    selected: _method == m,
                    onSelected: (_) => setState(() => _method = m),
                  );
                }).toList(),
              ),
              if (_method.isWallet) ...[
                const SizedBox(height: 10),
                TextField(
                  controller: _transferNoteCtrl,
                  decoration: InputDecoration(
                    labelText: 'رقم الحوالة أو ملاحظة',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'باقي عليه: ${formatRiyal(remaining)} ريال',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: remaining > 0 ? Colors.red.shade700 : const Color(0xFF1A7F4B),
                    ),
                  ),
                  Text(
                    'ربحك: ${formatRiyal(profit)} ريال',
                    style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF1A7F4B)),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              SizedBox(
                height: 58,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF1A7F4B),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  onPressed: _saveSale,
                  child: const Text('سجل البيع', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
