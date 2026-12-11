# Maison de Petals — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Single-Email Admin Lock & Privilege Escalation Guard:** Admin role, dashboard visibility, and Admin CRUD operations are locked exclusively to `bapureradhika6@gmail.com` (with `email_verified == true`). A newly created `/users/{userId}` document may NEVER grant `'ADMIN'` or `sellerApproved: true` for any other email, and Admin updates may NEVER grant `'ADMIN'` to another user.
2. **PII Isolation:** `/users/{userId}` contains `email` and is strictly readable only by `request.auth.uid == userId` or `isAdmin()`.
3. **RTO / COD Enforcement in Rules:** Any `/orders/{orderId}` write where `hasCustomizableItems == true` MUST enforce `codEligible == false` and forbid `paymentMethod == 'COD'`.
4. **Seller Ownership Isolation:** A Seller can only create/update `/products/{productId}` where `sellerId == request.auth.uid` and their user profile has `'SELLER'` in `roles` with `sellerApproved == true`.
5. **Terminal State Locking & Admin CRUD:** Orders in `DELIVERED` or `CANCELLED` status cannot be mutated by non-Admins. Full Admin CRUD (including `update` and `delete` with ID validation) on `/products`, `/orders`, `/corporateQuotes`, and non-self `/users` is restricted solely to `isAdmin()`.
6. **Temporal Integrity:** `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Assigned Admin on Signup:** Create `/users/{uid}` with `roles: ['CUSTOMER', 'ADMIN']` by non-admin.
2. **Self-Approved Seller on Update:** Update `/users/{uid}` changing `sellerApproved: true` by non-admin.
3. **Ghost Shadow Field on User:** Create `/users/{uid}` with extra field `isSuperAdmin: true`.
4. **PII Snooping:** Authenticated user B calling `get /users/userA`.
5. **COD Tampering on Custom Order:** Create `/orders/{id}` with `hasCustomizableItems: true, codEligible: false, paymentMethod: 'COD'`.
6. **Cross-Customer Order Spoofing:** Create `/orders/{id}` with `customerId: 'victim_uid'` while signed in as `attacker_uid`.
7. **Cross-Customer Order Read:** User B reading `/orders/{orderId}` belonging to User A.
8. **Terminal Order Re-Open:** Customer updating `/orders/{id}` when existing `status == 'DELIVERED'` back to `'CONFIRMED'`.
9. **Seller Cross-Tenant SKU Hijack:** Seller A updating `/products/{id}` owned by Seller B (`sellerId: 'sellerB'`).
10. **ID Poisoning:** Creating `/orders/invalid$id..` with >128 chars or illegal characters.
11. **Backdated Timestamp Forgery:** Creating `/orders/{id}` with client-forged `createdAt` != `request.time`.
12. **Unbounded Array Flood:** Creating `/orders/{id}` with `sellerIds` array exceeding 10 elements.
