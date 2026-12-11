# Maison de Petals — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Primary Owner Admin & Bounded 10-Slot Google Sub-Admin Registry:**
   - Primary Owner Admin is strictly locked to verified `bapureradhika6@gmail.com` (`email_verified == true`).
   - Only the Primary Owner Admin can create or update `/adminTeam/registry`, which stores a strictly bounded list of up to **10 Sub-Admin Google accounts** (`activeEmails.size() <= 10`, `members.size() <= 10`, `maxSubAdmins == 10`).
   - Sub-Admin elevation requires **verified Google Sign-In** (`request.auth.token.firebase.sign_in_provider == 'google.com' && request.auth.token.email_verified == true`) and active membership in `/adminTeam/registry.data.activeEmails`.
   - Sub-Admins can perform store CRUD (`/products`, `/orders`, `/users`, `/corporateQuotes`, `/storeConfig`) but can **never** modify `/adminTeam/registry`, grant `'ADMIN'` to others, or edit/delete the Primary Owner Admin profile.
   - Pausing or removing a Sub-Admin removes their email from `activeEmails` and immediately revokes all Firestore admin access.
2. **PII Isolation:**
   - `/users/{userId}` contains `email` and is strictly readable only by `request.auth.uid == userId` or `isAdmin()`.
   - `/adminTeam/registry` contains Sub-Admin emails and is readable only by Primary Admin or an active Google-signed-in Sub-Admin (`allow list: if false`).
3. **RTO / COD Enforcement in Rules:** Any `/orders/{orderId}` write where `hasCustomizableItems == true` MUST enforce `codEligible == false` and forbid `paymentMethod == 'COD'`.
4. **Seller Ownership Isolation:** A Seller can only create/update `/products/{productId}` where `sellerId == request.auth.uid` and their user profile has `'SELLER'` in `roles` with `sellerApproved == true`.
5. **Terminal State Locking & Admin CRUD:** Orders in `DELIVERED` or `CANCELLED` status cannot be mutated by non-Admins. Full Admin CRUD (including `update` and `delete` with ID validation) on `/products`, `/orders`, `/corporateQuotes`, and non-primary `/users` is restricted strictly to `isAdmin()`.
6. **Temporal Integrity:** `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen+" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Assigned Admin on Signup:** Create `/users/{uid}` with `roles: ['CUSTOMER', 'ADMIN']` by non-admin.
2. **Self-Approved Seller on Update:** Update `/users/{uid}` changing `sellerApproved: true` by non-admin.
3. **Ghost Shadow Field on User:** Create `/users/{uid}` with extra field `isSuperAdmin: true`.
4. **PII Snooping:** Authenticated user B calling `get /users/userA` or `get /adminTeam/registry`.
5. **COD Tampering on Custom Order:** Create `/orders/{id}` with `hasCustomizableItems: true, codEligible: false, paymentMethod: 'COD'`.
6. **Cross-Customer Order Spoofing:** Create `/orders/{id}` with `customerId: 'victim_uid'` while signed in as `attacker_uid`.
7. **Cross-Customer Order Read:** User B reading `/orders/{orderId}` belonging to User A.
8. **Terminal Order Re-Open:** Customer updating `/orders/{id}` when existing `status == 'DELIVERED'` back to `'CONFIRMED'`.
9. **Seller Cross-Tenant SKU Hijack:** Seller A updating `/products/{id}` owned by Seller B (`sellerId: 'sellerB'`).
10. **ID Poisoning:** Creating `/orders/invalid$id..` with >128 chars or illegal characters.
11. **Backdated Timestamp Forgery:** Creating `/orders/{id}` with client-forged `createdAt` != `request.time`.
12. **Unbounded Array Flood / 11th Sub-Admin Overflow:** Writing `/adminTeam/registry` with 11 `activeEmails` or 11 `members`, or `/orders/{id}` with >10 `sellerIds`.
13. **Sub-Admin Privilege Escalation:** Sub-Admin attempting to update `/adminTeam/registry` or delete/edit Primary Admin's `/users/{uid}` document.
14. **Non-Google Sub-Admin Spoofing:** Sub-Admin email authenticating via non-Google provider (`sign_in_provider != 'google.com'`) or unverified email (`email_verified == false`).
