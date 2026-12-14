# Security Specification — ورشة الإصلاح (Standalone Repair Workshop)

## Data Invariants
1. Every document under `/workshops/{merchantId}` and its subcollections (`spare_parts`, `customers`, `sales`, `debts`, `purchases`, `repair_categories`, `repairs`, `receipt_vouchers`, `closed_days`) is strictly isolated from any other tenant (`data.merchantId == merchantId`) and completely separated from legacy `/merchants` collections.
2. Parent `{merchantId}` MUST be a deterministic SHA-256 workshop identifier derived from `warsha:workshop:{normalizedPhone}` matching `^[a-zA-Z0-9_\-]+$` (32–128 chars). Sub-document IDs MUST match `^[a-zA-Z0-9_\-]+$` (1–128 chars).
3. Blanket `list` queries on top-level `/workshops` and `/workshop_device_trials` are explicitly denied (`allow list: if false`).
4. Subcollection `allow list` rules explicitly enforce `isValidMerchantId(merchantId) && resource.data.merchantId == merchantId`.
5. Every write validates exact required + allowed keys (`hasAll` + `hasOnly`), field types, string `.size()` bounds, numeric non-negative bounds, enum allowlists (`inventoryCategory == 'spare_part'`, `department in ['repair', 'direct_parts']`), and server timestamp `updatedAt == request.time`.
6. Immutable audit records (`receipt_vouchers`, `closed_days`, `repairs`, `workshop_device_trials`) forbid deletion (`allow delete: if false`) and restrict updates strictly via `affectedKeys().hasOnly(...)` + immutable ID checks.

## The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Top-Level Workshop Collection Scrape**: Attempt `list(/workshops)`.
2. **Top-Level Device Trials Scrape**: Attempt `list(/workshop_device_trials)`.
3. **MerchantId Spoofing on Create**: Write `/workshops/wsA.../spare_parts/part1` with `merchantId: "wsB..."`.
4. **Shadow Field Injection**: Write `/workshops/wsA.../customers/cust1` with extra field `isAdmin: true`.
5. **Oversized Document ID**: Write `/workshops/wsA.../spare_parts/${'a'.repeat(200)}`.
6. **Invalid ID Characters**: Attempt path variable with spaces or `$` (`/workshops/wsA.../spare_parts/bad$id`).
7. **Oversized String Payload**: Write `name` with 300 characters (> 120 max).
8. **Type Poisoning**: Write `totalDebt: "5000"` (string instead of number).
9. **Client Timestamp Forgery**: Write `updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable MerchantId Change on Update**: Update `/workshops/wsA.../customers/cust1` changing `merchantId` to `"wsB..."`.
11. **Invalid Payment Method / Legacy Department Enum**: Write `paymentMethod: "crypto_hack"` or `department: "grocery"` on `/workshops/wsA.../sales/sale1`.
12. **Audit Record Deletion**: Attempt `delete(/workshops/wsA.../receipt_vouchers/v1)` or `delete(/workshops/wsA.../closed_days/day1)`.
