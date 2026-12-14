enum PaymentMethod {
  cash,
  jeeb,
  onecash,
  kuraimi,
  mfloos,
  bank,
  other,
}

extension PaymentMethodX on PaymentMethod {
  String get arabicLabel {
    switch (this) {
      case PaymentMethod.cash:
        return 'نقدي';
      case PaymentMethod.jeeb:
        return 'محفظة جيب';
      case PaymentMethod.onecash:
        return 'ون كاش OneCash';
      case PaymentMethod.kuraimi:
        return 'الكريمي جوالي';
      case PaymentMethod.mfloos:
        return 'أم فلوس';
      case PaymentMethod.bank:
        return 'حوالة بنكية';
      case PaymentMethod.other:
        return 'أخرى';
    }
  }

  String get shortLabel {
    switch (this) {
      case PaymentMethod.cash:
        return 'نقدي';
      case PaymentMethod.jeeb:
        return 'جيب';
      case PaymentMethod.onecash:
        return 'ون كاش';
      case PaymentMethod.kuraimi:
        return 'الكريمي';
      case PaymentMethod.mfloos:
        return 'أم فلوس';
      case PaymentMethod.bank:
        return 'حوالة';
      case PaymentMethod.other:
        return 'أخرى';
    }
  }

  bool get isWallet =>
      this == PaymentMethod.jeeb ||
      this == PaymentMethod.onecash ||
      this == PaymentMethod.kuraimi ||
      this == PaymentMethod.mfloos ||
      this == PaymentMethod.bank;
}

PaymentMethod paymentMethodFromName(String? value) {
  return PaymentMethod.values.firstWhere(
    (e) => e.name == value,
    orElse: () => PaymentMethod.cash,
  );
}

class ProductModel {
  final String id;
  final String name;
  final String unit;
  final String note;
  final double? costPrice;
  final double? sellingPrice;
  final double? stock;
  final bool isCustom;
  final DateTime updatedAt;

  ProductModel({
    required this.id,
    required this.name,
    required this.unit,
    this.note = '',
    this.costPrice,
    this.sellingPrice,
    this.stock,
    this.isCustom = false,
    DateTime? updatedAt,
  }) : updatedAt = updatedAt ?? DateTime.now();

  double? get profit {
    if (costPrice == null || sellingPrice == null) return null;
    return sellingPrice! - costPrice!;
  }

  double? get profitPercentage {
    if (profit == null || costPrice == null || costPrice == 0) return null;
    return (profit! / costPrice!) * 100;
  }

  bool get isSellingAtLoss => profit != null && profit! < 0;

  ProductModel copyWith({
    String? name,
    String? unit,
    String? note,
    double? costPrice,
    double? sellingPrice,
    double? stock,
    bool clearCost = false,
    bool clearSelling = false,
    bool clearStock = false,
  }) {
    return ProductModel(
      id: id,
      name: name ?? this.name,
      unit: unit ?? this.unit,
      note: note ?? this.note,
      costPrice: clearCost ? null : (costPrice ?? this.costPrice),
      sellingPrice: clearSelling ? null : (sellingPrice ?? this.sellingPrice),
      stock: clearStock ? null : (stock ?? this.stock),
      isCustom: isCustom,
      updatedAt: DateTime.now(),
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'name': name,
        'unit': unit,
        'note': note,
        'costPrice': costPrice,
        'sellingPrice': sellingPrice,
        'profit': profit,
        'stock': stock,
        'isCustom': isCustom,
        'updatedAt': updatedAt.toIso8601String(),
      };

  factory ProductModel.fromMap(Map<dynamic, dynamic> map) {
    return ProductModel(
      id: map['id'] as String,
      name: map['name'] as String,
      unit: (map['unit'] as String?) ?? 'حبة',
      note: (map['note'] as String?) ?? '',
      costPrice: (map['costPrice'] as num?)?.toDouble(),
      sellingPrice: (map['sellingPrice'] as num?)?.toDouble(),
      stock: (map['stock'] as num?)?.toDouble(),
      isCustom: (map['isCustom'] as bool?) ?? false,
      updatedAt: DateTime.tryParse((map['updatedAt'] as String?) ?? '') ?? DateTime.now(),
    );
  }
}

class CustomerModel {
  final String id;
  final String name;
  final String phone;
  final double totalDebt;
  final DateTime? lastPaymentDate;
  final bool isBlocked;
  final bool isArchived;
  final DateTime updatedAt;

  CustomerModel({
    required this.id,
    required this.name,
    this.phone = '',
    this.totalDebt = 0,
    this.lastPaymentDate,
    this.isBlocked = false,
    this.isArchived = false,
    DateTime? updatedAt,
  }) : updatedAt = updatedAt ?? DateTime.now();

  int get daysSinceLastPayment {
    if (lastPaymentDate == null) return 0;
    return DateTime.now().difference(lastPaymentDate!).inDays;
  }

  CustomerModel copyWith({
    String? name,
    String? phone,
    double? totalDebt,
    DateTime? lastPaymentDate,
    bool? isBlocked,
    bool? isArchived,
  }) {
    return CustomerModel(
      id: id,
      name: name ?? this.name,
      phone: phone ?? this.phone,
      totalDebt: totalDebt ?? this.totalDebt,
      lastPaymentDate: lastPaymentDate ?? this.lastPaymentDate,
      isBlocked: isBlocked ?? this.isBlocked,
      isArchived: isArchived ?? this.isArchived,
      updatedAt: DateTime.now(),
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'name': name,
        'phone': phone,
        'totalDebt': totalDebt,
        'lastPaymentDate': lastPaymentDate?.toIso8601String(),
        'isBlocked': isBlocked,
        'isArchived': isArchived,
        'updatedAt': updatedAt.toIso8601String(),
      };

  factory CustomerModel.fromMap(Map<dynamic, dynamic> map) {
    return CustomerModel(
      id: map['id'] as String,
      name: map['name'] as String,
      phone: (map['phone'] as String?) ?? '',
      totalDebt: ((map['totalDebt'] as num?) ?? 0).toDouble(),
      lastPaymentDate: map['lastPaymentDate'] != null
          ? DateTime.tryParse(map['lastPaymentDate'] as String)
          : null,
      isBlocked: (map['isBlocked'] as bool?) ?? false,
      isArchived: (map['isArchived'] as bool?) ?? false,
      updatedAt: DateTime.tryParse((map['updatedAt'] as String?) ?? '') ?? DateTime.now(),
    );
  }
}

class SaleItemModel {
  final String productId;
  final String name;
  final String unit;
  final double quantity;
  final double costPrice;
  final double sellingPrice;

  SaleItemModel({
    required this.productId,
    required this.name,
    required this.unit,
    required this.quantity,
    required this.costPrice,
    required this.sellingPrice,
  });

  double get totalCost => quantity * costPrice;
  double get totalSelling => quantity * sellingPrice;
  double get profit => totalSelling - totalCost;

  SaleItemModel copyWith({double? quantity}) => SaleItemModel(
        productId: productId,
        name: name,
        unit: unit,
        quantity: quantity ?? this.quantity,
        costPrice: costPrice,
        sellingPrice: sellingPrice,
      );

  Map<String, dynamic> toMap() => {
        'productId': productId,
        'name': name,
        'unit': unit,
        'quantity': quantity,
        'costPrice': costPrice,
        'sellingPrice': sellingPrice,
      };

  factory SaleItemModel.fromMap(Map<dynamic, dynamic> map) {
    return SaleItemModel(
      productId: map['productId'] as String,
      name: map['name'] as String,
      unit: (map['unit'] as String?) ?? 'حبة',
      quantity: ((map['quantity'] as num?) ?? 1).toDouble(),
      costPrice: ((map['costPrice'] as num?) ?? 0).toDouble(),
      sellingPrice: ((map['sellingPrice'] as num?) ?? 0).toDouble(),
    );
  }
}

class SaleModel {
  final String id;
  final String? customerId;
  final String customerName;
  final double totalSelling;
  final double totalCost;
  final double totalProfit;
  final double paid;
  final double remaining;
  final PaymentMethod paymentMethod;
  final String transferNote;
  final String manualNote;
  final String itemsSummary;
  final List<SaleItemModel> itemsList;
  final DateTime date;
  final bool isDebt;

  SaleModel({
    required this.id,
    this.customerId,
    required this.customerName,
    required this.totalSelling,
    required this.totalCost,
    required this.totalProfit,
    required this.paid,
    required this.remaining,
    required this.paymentMethod,
    this.transferNote = '',
    this.manualNote = '',
    this.itemsSummary = '',
    this.itemsList = const [],
    DateTime? date,
    required this.isDebt,
  }) : date = date ?? DateTime.now();

  Map<String, dynamic> toMap() => {
        'id': id,
        'customerId': customerId,
        'customerName': customerName,
        'totalSelling': totalSelling,
        'totalCost': totalCost,
        'totalProfit': totalProfit,
        'paid': paid,
        'remaining': remaining,
        'paymentMethod': paymentMethod.name,
        'transferNote': transferNote,
        'manualNote': manualNote,
        'itemsSummary': itemsSummary,
        'itemsList': itemsList.map((e) => e.toMap()).toList(),
        'date': date.toIso8601String(),
        'isDebt': isDebt,
      };

  factory SaleModel.fromMap(Map<dynamic, dynamic> map) {
    final rawItems = (map['itemsList'] as List?) ?? [];
    return SaleModel(
      id: map['id'] as String,
      customerId: map['customerId'] as String?,
      customerName: (map['customerName'] as String?) ?? 'زبون نقدي',
      totalSelling: ((map['totalSelling'] as num?) ?? 0).toDouble(),
      totalCost: ((map['totalCost'] as num?) ?? 0).toDouble(),
      totalProfit: ((map['totalProfit'] as num?) ?? 0).toDouble(),
      paid: ((map['paid'] as num?) ?? 0).toDouble(),
      remaining: ((map['remaining'] as num?) ?? 0).toDouble(),
      paymentMethod: paymentMethodFromName(map['paymentMethod'] as String?),
      transferNote: (map['transferNote'] as String?) ?? '',
      manualNote: (map['manualNote'] as String?) ?? '',
      itemsSummary: (map['itemsSummary'] as String?) ?? '',
      itemsList: rawItems
          .map((e) => SaleItemModel.fromMap(Map<dynamic, dynamic>.from(e as Map)))
          .toList(),
      date: DateTime.tryParse((map['date'] as String?) ?? '') ?? DateTime.now(),
      isDebt: (map['isDebt'] as bool?) ?? false,
    );
  }
}

class PaymentModel {
  final String id;
  final String customerId;
  final double amount;
  final PaymentMethod paymentMethod;
  final DateTime date;
  final String note;
  final bool isForgiven;

  PaymentModel({
    required this.id,
    required this.customerId,
    required this.amount,
    required this.paymentMethod,
    DateTime? date,
    this.note = '',
    this.isForgiven = false,
  }) : date = date ?? DateTime.now();

  Map<String, dynamic> toMap() => {
        'id': id,
        'customerId': customerId,
        'amount': amount,
        'paymentMethod': paymentMethod.name,
        'date': date.toIso8601String(),
        'note': note,
        'isForgiven': isForgiven,
      };

  factory PaymentModel.fromMap(Map<dynamic, dynamic> map) {
    return PaymentModel(
      id: map['id'] as String,
      customerId: map['customerId'] as String,
      amount: ((map['amount'] as num?) ?? 0).toDouble(),
      paymentMethod: paymentMethodFromName(map['paymentMethod'] as String?),
      date: DateTime.tryParse((map['date'] as String?) ?? '') ?? DateTime.now(),
      note: (map['note'] as String?) ?? '',
      isForgiven: (map['isForgiven'] as bool?) ?? false,
    );
  }
}

class PurchaseModel {
  final String id;
  final double amount;
  final String note;
  final DateTime date;

  PurchaseModel({
    required this.id,
    required this.amount,
    this.note = '',
    DateTime? date,
  }) : date = date ?? DateTime.now();

  Map<String, dynamic> toMap() => {
        'id': id,
        'amount': amount,
        'note': note,
        'date': date.toIso8601String(),
      };

  factory PurchaseModel.fromMap(Map<dynamic, dynamic> map) {
    return PurchaseModel(
      id: map['id'] as String,
      amount: ((map['amount'] as num?) ?? 0).toDouble(),
      note: (map['note'] as String?) ?? '',
      date: DateTime.tryParse((map['date'] as String?) ?? '') ?? DateTime.now(),
    );
  }
}

String formatRiyal(num amount) {
  final rounded = amount.round().toString();
  final buffer = StringBuffer();
  int count = 0;
  for (int i = rounded.length - 1; i >= 0; i--) {
    buffer.write(rounded[i]);
    count++;
    if (count % 3 == 0 && i != 0 && rounded[i - 1] != '-') {
      buffer.write(',');
    }
  }
  return buffer.toString().split('').reversed.join();
}

String formatArabicDate(DateTime date) {
  const months = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر',
  ];
  return '${date.day} ${months[date.month - 1]}';
}
