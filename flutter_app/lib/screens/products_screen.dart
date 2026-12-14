import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../models/dukkani_models.dart';
import '../services/local_sync_service.dart';

class ProductsScreen extends StatefulWidget {
  final DukkaniStore store;
  const ProductsScreen({super.key, required this.store});

  @override
  State<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends State<ProductsScreen> {
  final _uuid = const Uuid();
  String _query = '';

  void _openEditDialog({ProductModel? product}) {
    final isNew = product == null;
    final nameCtrl = TextEditingController(text: product?.name ?? '');
    final unitCtrl = TextEditingController(text: product?.unit ?? 'حبة');
    final noteCtrl = TextEditingController(text: product?.note ?? '');
    final costCtrl = TextEditingController(
      text: product?.costPrice != null ? product!.costPrice!.round().toString() : '',
    );
    final sellCtrl = TextEditingController(
      text: product?.sellingPrice != null ? product!.sellingPrice!.round().toString() : '',
    );
    final stockCtrl = TextEditingController(
      text: product?.stock != null ? product!.stock!.round().toString() : '',
    );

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
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                isNew ? 'أضف بضاعة جديدة' : 'تعديل البضاعة',
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: nameCtrl,
                decoration: InputDecoration(
                  labelText: 'اسم البضاعة',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: unitCtrl,
                      decoration: InputDecoration(
                        labelText: 'الوحدة',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: stockCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: 'الكمية',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: costCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: 'سعر التكلفة',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: sellCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: 'سعر البيع',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: noteCtrl,
                decoration: InputDecoration(
                  labelText: 'ملاحظة',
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
                    if (nameCtrl.text.trim().isEmpty) return;
                    final cost = double.tryParse(costCtrl.text.trim());
                    final sell = double.tryParse(sellCtrl.text.trim());
                    final stock = double.tryParse(stockCtrl.text.trim());

                    final updated = ProductModel(
                      id: product?.id ?? 'prod_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
                      name: nameCtrl.text.trim(),
                      unit: unitCtrl.text.trim().isEmpty ? 'حبة' : unitCtrl.text.trim(),
                      note: noteCtrl.text.trim(),
                      costPrice: cost,
                      sellingPrice: sell,
                      stock: stock,
                      isCustom: isNew ? true : product.isCustom,
                    );
                    widget.store.upsertProduct(updated);
                    Navigator.pop(ctx);
                  },
                  child: const Text('حفظ', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _confirmDelete(ProductModel p) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف البضاعة'),
        content: Text('هل تريد حذف ${p.name}؟'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('إلغاء')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () {
              widget.store.deleteProduct(p.id);
              Navigator.pop(ctx);
            },
            child: const Text('حذف', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final list = widget.store.products
        .where((p) => _query.isEmpty || p.name.contains(_query))
        .toList();

    return Column(
      children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: const Color(0xFF1A7F4B).withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(16),
          ),
          child: const Text(
            'اضغط على أي بضاعة لتعديل اسمها أو سعرها، واضغط مطولاً لحذفها',
            style: TextStyle(color: Color(0xFF1A7F4B), fontWeight: FontWeight.bold, fontSize: 13),
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  onChanged: (v) => setState(() => _query = v.trim()),
                  decoration: InputDecoration(
                    hintText: 'دور على بضاعة...',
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
                  onPressed: () => _openEditDialog(),
                  child: const Text('أضف بضاعة جديدة +', style: TextStyle(fontWeight: FontWeight.bold)),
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
              final p = list[index];
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                child: ListTile(
                  onTap: () => _openEditDialog(product: p),
                  onLongPress: () => _confirmDelete(p),
                  title: Text('${p.name} - ${p.unit}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text(
                    'التكلفة: ${p.costPrice != null ? formatRiyal(p.costPrice!) : "—"} · البيع: ${p.sellingPrice != null ? formatRiyal(p.sellingPrice!) : "—"}',
                  ),
                  trailing: p.isSellingAtLoss
                      ? const Text('تبيع بخسارة!', style: TextStyle(color: Colors.red, fontWeight: FontWeight.w800))
                      : Text(
                          p.profit != null ? 'ربح ${formatRiyal(p.profit!)}' : 'أضف السعر',
                          style: const TextStyle(color: Color(0xFF1A7F4B), fontWeight: FontWeight.w800),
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
