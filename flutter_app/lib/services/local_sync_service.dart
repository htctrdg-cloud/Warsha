import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:uuid/uuid.dart';

import '../data/products.dart';
import '../models/dukkani_models.dart';

class DukkaniStore extends ChangeNotifier {
  static const _boxSettings = 'dukkani_settings';
  static const _boxProducts = 'dukkani_products';
  static const _boxCustomers = 'dukkani_customers';
  static const _boxSales = 'dukkani_sales';
  static const _boxPayments = 'dukkani_payments';
  static const _boxPurchases = 'dukkani_purchases';
  static const _boxSyncQueue = 'dukkani_sync_queue';

  final _uuid = const Uuid();

  late Box _settingsBox;
  late Box _productsBox;
  late Box _customersBox;
  late Box _salesBox;
  late Box _paymentsBox;
  late Box _purchasesBox;
  late Box _syncQueueBox;

  StreamSubscription<List<ConnectivityResult>>? _connectivitySub;

  String merchantName = 'أبو محمد';
  String city = 'صنعاء';
  bool onboardingDone = false;

  List<ProductModel> products = [];
  List<CustomerModel> customers = [];
  List<SaleModel> sales = [];
  List<PaymentModel> payments = [];
  List<PurchaseModel> purchases = [];

  Future<void> init() async {
    await Hive.initFlutter();
    _settingsBox = await Hive.openBox(_boxSettings);
    _productsBox = await Hive.openBox(_boxProducts);
    _customersBox = await Hive.openBox(_boxCustomers);
    _salesBox = await Hive.openBox(_boxSales);
    _paymentsBox = await Hive.openBox(_boxPayments);
    _purchasesBox = await Hive.openBox(_boxPurchases);
    _syncQueueBox = await Hive.openBox(_boxSyncQueue);

    merchantName = (_settingsBox.get('merchantName') as String?) ?? 'أبو محمد';
    city = (_settingsBox.get('city') as String?) ?? 'صنعاء';
    onboardingDone = (_settingsBox.get('onboardingDone') as bool?) ?? false;

    if (_productsBox.isEmpty) {
      final starter = buildPreloadedSanaaProducts();
      for (final p in starter) {
        await _productsBox.put(p.id, p.toMap());
      }
    }

    _reloadFromHive();

    _connectivitySub = Connectivity().onConnectivityChanged.listen((results) {
      final online = results.any((r) => r != ConnectivityResult.none);
      if (online) {
        unawaited(flushSyncQueue());
      }
    });
  }

  void _reloadFromHive() {
    products = _productsBox.values
        .map((e) => ProductModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
        .toList();
    customers = _customersBox.values
        .map((e) => CustomerModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
        .toList();
    sales = _salesBox.values
        .map((e) => SaleModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    payments = _paymentsBox.values
        .map((e) => PaymentModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    purchases = _purchasesBox.values
        .map((e) => PurchaseModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    notifyListeners();
  }

  Future<void> completeOnboarding(String name) async {
    merchantName = name.trim().isEmpty ? 'أبو محمد' : name.trim();
    onboardingDone = true;
    await _settingsBox.put('merchantName', merchantName);
    await _settingsBox.put('onboardingDone', true);
    await _enqueueSync('profile', 'profile', 'upsert', {
      'merchantName': merchantName,
      'city': city,
    });
    notifyListeners();
  }

  Future<void> updateMerchantName(String name) async {
    merchantName = name.trim().isEmpty ? 'أبو محمد' : name.trim();
    await _settingsBox.put('merchantName', merchantName);
    await _enqueueSync('profile', 'profile', 'upsert', {
      'merchantName': merchantName,
      'city': city,
    });
    notifyListeners();
  }

  Future<void> upsertProduct(ProductModel product) async {
    await _productsBox.put(product.id, product.toMap());
    _reloadFromHive();
    await _enqueueSync('products', product.id, 'upsert', product.toMap());
  }

  Future<void> deleteProduct(String productId) async {
    await _productsBox.delete(productId);
    _reloadFromHive();
    await _enqueueSync('products', productId, 'delete', null);
  }

  Future<CustomerModel> addCustomer(String name, String phone) async {
    final customer = CustomerModel(
      id: 'cust_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
      name: name.trim(),
      phone: phone.trim(),
    );
    await _customersBox.put(customer.id, customer.toMap());
    _reloadFromHive();
    await _enqueueSync('customers', customer.id, 'upsert', customer.toMap());
    return customer;
  }

  Future<void> recordSale(SaleModel sale) async {
    await _salesBox.put(sale.id, sale.toMap());

    if (sale.customerId != null) {
      final raw = _customersBox.get(sale.customerId);
      if (raw != null) {
        final cust = CustomerModel.fromMap(Map<dynamic, dynamic>.from(raw as Map));
        final updated = cust.copyWith(
          totalDebt: sale.remaining > 0 ? cust.totalDebt + sale.remaining : cust.totalDebt,
          lastPaymentDate: sale.paid > 0
              ? sale.date
              : (cust.lastPaymentDate ?? sale.date),
        );
        await _customersBox.put(updated.id, updated.toMap());
        await _enqueueSync('customers', updated.id, 'upsert', updated.toMap());
      }
    }

    for (final item in sale.itemsList) {
      final rawProd = _productsBox.get(item.productId);
      if (rawProd != null) {
        final prod = ProductModel.fromMap(Map<dynamic, dynamic>.from(rawProd as Map));
        if (prod.stock != null) {
          final nextStock = (prod.stock! - item.quantity).clamp(0, double.infinity).toDouble();
          final updatedProd = prod.copyWith(stock: nextStock);
          await _productsBox.put(updatedProd.id, updatedProd.toMap());
          await _enqueueSync('products', updatedProd.id, 'upsert', updatedProd.toMap());
        }
      }
    }

    _reloadFromHive();
    await _enqueueSync('sales', sale.id, 'upsert', sale.toMap());
  }

  Future<void> recordPayment({
    required String customerId,
    required double amount,
    required PaymentMethod method,
    String note = '',
  }) async {
    final now = DateTime.now();
    final payment = PaymentModel(
      id: 'pay_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
      customerId: customerId,
      amount: amount,
      paymentMethod: method,
      date: now,
      note: note,
      isForgiven: false,
    );
    await _paymentsBox.put(payment.id, payment.toMap());

    final raw = _customersBox.get(customerId);
    if (raw != null) {
      final cust = CustomerModel.fromMap(Map<dynamic, dynamic>.from(raw as Map));
      final nextDebt = (cust.totalDebt - amount).clamp(0, double.infinity).toDouble();
      final updated = cust.copyWith(totalDebt: nextDebt, lastPaymentDate: now);
      await _customersBox.put(updated.id, updated.toMap());
      await _enqueueSync('customers', updated.id, 'upsert', updated.toMap());
    }

    _reloadFromHive();
    await _enqueueSync('payments', payment.id, 'upsert', payment.toMap());
  }

  Future<void> forgiveDebt(String customerId) async {
    final raw = _customersBox.get(customerId);
    if (raw == null) return;
    final cust = CustomerModel.fromMap(Map<dynamic, dynamic>.from(raw as Map));
    if (cust.totalDebt <= 0) return;

    final now = DateTime.now();
    final payment = PaymentModel(
      id: 'pay_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
      customerId: customerId,
      amount: cust.totalDebt,
      paymentMethod: PaymentMethod.other,
      date: now,
      note: 'سامحته لوجه الله',
      isForgiven: true,
    );
    await _paymentsBox.put(payment.id, payment.toMap());

    final updated = cust.copyWith(totalDebt: 0, lastPaymentDate: now);
    await _customersBox.put(updated.id, updated.toMap());

    _reloadFromHive();
    await _enqueueSync('customers', updated.id, 'upsert', updated.toMap());
    await _enqueueSync('payments', payment.id, 'upsert', payment.toMap());
  }

  Future<void> archiveCustomer(String customerId) async {
    final raw = _customersBox.get(customerId);
    if (raw == null) return;
    final cust = CustomerModel.fromMap(Map<dynamic, dynamic>.from(raw as Map));
    final updated = cust.copyWith(isArchived: true);
    await _customersBox.put(updated.id, updated.toMap());
    _reloadFromHive();
    await _enqueueSync('customers', updated.id, 'upsert', updated.toMap());
  }

  Future<void> toggleBlockCustomer(String customerId) async {
    final raw = _customersBox.get(customerId);
    if (raw == null) return;
    final cust = CustomerModel.fromMap(Map<dynamic, dynamic>.from(raw as Map));
    final updated = cust.copyWith(isBlocked: !cust.isBlocked);
    await _customersBox.put(updated.id, updated.toMap());
    _reloadFromHive();
    await _enqueueSync('customers', updated.id, 'upsert', updated.toMap());
  }

  Future<void> addPurchase(double amount, String note) async {
    final purchase = PurchaseModel(
      id: 'pur_${_uuid.v4().replaceAll('-', '').substring(0, 12)}',
      amount: amount,
      note: note,
    );
    await _purchasesBox.put(purchase.id, purchase.toMap());
    _reloadFromHive();
    await _enqueueSync('purchases', purchase.id, 'upsert', purchase.toMap());
  }

  Future<void> _enqueueSync(
    String collection,
    String docId,
    String action,
    Map<String, dynamic>? payload,
  ) async {
    final key = '${collection}_$docId';
    await _syncQueueBox.put(key, {
      'collection': collection,
      'docId': docId,
      'action': action,
      'payload': payload,
    });
    unawaited(flushSyncQueue());
  }

  String? activatedShopId;

  Future<void> flushSyncQueue() async {
    final shopId = activatedShopId;
    if (shopId == null || shopId.isEmpty) return;

    final connectivity = await Connectivity().checkConnectivity();
    if (connectivity.every((c) => c == ConnectivityResult.none)) return;

    final db = FirebaseFirestore.instance;
    final keys = _syncQueueBox.keys.toList();

    for (final key in keys) {
      final raw = _syncQueueBox.get(key);
      if (raw == null) continue;
      final item = Map<dynamic, dynamic>.from(raw as Map);
      final col = item['collection'] as String;
      final docId = item['docId'] as String;
      final action = item['action'] as String;
      final payload = item['payload'] != null
          ? Map<String, dynamic>.from(item['payload'] as Map)
          : null;

      try {
        final ref = col == 'profile'
            ? db.collection('shops').doc(shopId)
            : db.collection('shops').doc(shopId).collection(col).doc(docId);

        if (action == 'delete') {
          await ref.delete();
        } else if (payload != null) {
          payload['shopId'] = shopId;
          payload['updatedAt'] = FieldValue.serverTimestamp();
          await ref.set(payload, SetOptions(merge: true));
        }
        await _syncQueueBox.delete(key);
      } catch (_) {
        break;
      }
    }
  }

  @override
  void dispose() {
    _connectivitySub?.cancel();
    super.dispose();
  }
}
