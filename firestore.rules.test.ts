/**
 * Security Rules Verification Spec for ورشة الإصلاح (Standalone Repair Workshop)
 * Verifies all Dirty Dozen attack vectors defined in security_spec.md
 * against firestore.rules.
 */

const VALID_WS_A = 'a'.repeat(64);
const VALID_WS_B = 'b'.repeat(64);

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Top-Level Workshop Collection Scrape',
    path: '/workshops',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Top-Level Device Trials Scrape',
    path: '/workshop_device_trials',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. MerchantId Spoofing on Create',
    path: `/workshops/${VALID_WS_A}/spare_parts/part1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_B,
      name: 'موسفيت IRF3205',
      unit: 'قطعة',
      inventoryCategory: 'spare_part',
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow Field Injection',
    path: `/workshops/${VALID_WS_A}/customers/cust1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_A,
      name: 'أحمد',
      totalDebt: 0,
      isBlocked: false,
      isArchived: false,
      isAdmin: true,
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Oversized Document ID',
    path: `/workshops/${VALID_WS_A}/spare_parts/${'a'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Invalid ID Characters',
    path: `/workshops/${VALID_WS_A}/spare_parts/bad$id`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Oversized String Payload',
    path: `/workshops/${VALID_WS_A}/spare_parts/part1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_A,
      name: 'س'.repeat(300),
      unit: 'قطعة',
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Type Poisoning',
    path: `/workshops/${VALID_WS_A}/customers/cust1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_A,
      name: 'أحمد',
      totalDebt: '5000',
      isBlocked: false,
      isArchived: false,
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Client Timestamp Forgery',
    path: `/workshops/${VALID_WS_A}/purchases/pur1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_A,
      amount: 10000,
      department: 'direct_parts',
      date: '2026-12-13T08:00:00Z',
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable MerchantId Change on Update',
    path: `/workshops/${VALID_WS_A}/customers/cust1`,
    operation: 'update',
    payload: {
      merchantId: VALID_WS_B,
      name: 'أحمد',
      totalDebt: 0,
      isBlocked: false,
      isArchived: false,
      clientUpdatedAt: '2026-12-13T08:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Invalid Payment Method & Legacy Department Enum',
    path: `/workshops/${VALID_WS_A}/sales/sale1`,
    operation: 'create',
    payload: {
      merchantId: VALID_WS_A,
      customerName: 'زبون نقدي',
      totalSelling: 1000,
      totalCost: 800,
      totalProfit: 200,
      paid: 1000,
      remaining: 0,
      paymentMethod: 'crypto_hack',
      department: 'grocery',
      date: '2026-12-13T10:00:00Z',
      isDebt: false,
      clientUpdatedAt: '2026-12-13T10:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Immutable Audit Voucher Deletion',
    path: `/workshops/${VALID_WS_A}/receipt_vouchers/v1`,
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];
