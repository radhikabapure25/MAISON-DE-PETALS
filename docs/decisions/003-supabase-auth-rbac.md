# ADR-003: Supabase Auth + Multi-Role `can()` RBAC (`ADMIN`, `CUSTOMER`, `SELLER`)

- **Status:** Accepted (Phase 1 — Layer 2)
- **Date:** 2026-11-29
- **Owners:** Handicraft Architecture & Engineering
- **Related Gates:** Gate 01 (Auth Boundary), Gate 02 (IDOR/BOLA `404` Isolation), Gate 09 (50-Point Security Audit), Gate 10 (Auth Brute-Force `429`), Gate 16 (DPDP Act Compliance)

## Context

Handicraft operates with **multiple roles**—**`ADMIN`**, **`CUSTOMER`**, and **`SELLER`**—where a single user account may hold **more than one role simultaneously** (for example, an approved handmade craft `SELLER` who also places personal gift orders as a `CUSTOMER`, or a platform `ADMIN` managing catalog operations):

- **`CUSTOMER`**: Browses as guest or signed-in buyer, merges guest cart on login, creates custom gift boxes, uploads private hamper photos, places orders, and tracks shipments.
- **`SELLER`**: Manages only their own catalog SKUs/variants (`fulfillmentType`, `craftingLeadDays`, `customizationSchema`, stock, pickup pin code), fulfills order line items assigned to their `seller_id`, accesses short-lived signed URLs for custom hamper photos strictly on their assigned items, and views their own settlement/payout ledger.
- **`ADMIN`**: Approves/suspends sellers, governs platform-wide catalog moderation, COD/partial-deposit policies, refunds/disputes, corporate/bulk gifting quotes, and audit logs.

Indian B2C shoppers expect frictionless sign-in (Email/Phone OTP or Google OAuth) while security governance forbids custom cryptography, mandates `HttpOnly + Secure + SameSite` cookies, requires MFA for privileged roles, and enforces strict India DPDP Act privacy controls.

## Decision

Adopt **Supabase Auth** (`@supabase/ssr`) colocated with Handicraft's PostgreSQL database, paired with:
1. **Cookie-Based Server Sessions:** `HttpOnly`, `Secure`, `SameSite=Lax` cookies refreshed in Next.js middleware (never storing access tokens in `localStorage`).
2. **Normalized Multi-Role Assignment (`user_roles`):** Store granted roles in PostgreSQL (`user_roles(user_id, role)` with composite PK and `role IN ('CUSTOMER', 'SELLER', 'ADMIN')`) rather than a single mutable scalar column. Every new signup receives `CUSTOMER` by default; `SELLER` is granted only upon server-side onboarding/approval, and `ADMIN` is granted strictly via audited administrative provisioning.
3. **Centralized Multi-Role RBAC Policy (`/src/services/auth/rbac.ts`):** Every protected Server Action and API Route builds an `ActorContext` (`{ userId, roles: Set<Role>, sellerProfileId, aal }`) from server-side DB state and invokes `can(actor, action, resource)` before executing any domain logic.
4. **Mandatory MFA (AAL2):** Required for all `ADMIN` routes and privileged mutations, and enforced for `SELLER` payout/bank-account updates.

## Why This Choice Fits Handicraft's Goals

### Security Alignment
- **Zero Custom Auth/Crypto:** Delegates password hashing, token rotation, OTP issuance, OAuth PKCE handshakes, and session revocation to Supabase Auth (GoTrue).
- **Strict Multi-Role & Multi-Tenant Isolation (Gates 01 & 02):** `can()` evaluates **both** role membership and resource ownership:
  - `CUSTOMER` can read/cancel only orders where `order.customerId === actor.userId`.
  - `SELLER` can edit only products where `product.sellerId === actor.sellerProfileId` and view only order items / custom photo signed URLs scoped to `orderItem.sellerId === actor.sellerProfileId` (never viewing another seller's line items or another customer's unrelated PII).
  - Unauthorized direct access to `/api/orders/:id`, `/api/seller/products/:id`, or `/api/uploads/:id/signed-url` returns **`404 Not Found`** (not `403`) to prevent resource enumeration.
- **No Privilege Escalation via Client Metadata:** Roles are **never** read from client-writable `user_metadata` or JWT claims sent by the client; they are resolved from `public.user_roles` (and verified against `seller_profiles.status === 'APPROVED'` for seller write actions).
- **Defense-in-Depth with PostgreSQL RLS:** Colocating Auth and PostgreSQL enables Row-Level Security (RLS) policies referencing `user_roles` as a secondary safety net beneath `/src/services/`.
- **DPDP Act (India) Lifecycle Control:** Keeping identity, consent logs, customer orders, and seller KYC under one database simplifies verifiable data export and account anonymization.

### Performance Alignment
- **Zero Cross-Vendor Sync Lag:** Eliminates webhook-based user synchronization so newly signed-in customers merge guest carts immediately and newly approved sellers gain dashboard access without stale role caches.
- **Single-Query Actor Resolution:** Joining `profiles`, `user_roles`, and optional `seller_profiles` by indexed `user_id` resolves multi-role actor context in <5ms within the same region.
- **Cost-Predictable Indian B2C Scaling:** Handles seasonal festival shopper surges without steep per-MAU vendor cliffs.

## Alternatives Considered

| Option | Why Not Chosen |
| :--- | :--- |
| **Clerk** | Strong prebuilt UI, but introduces external user-sync webhooks into Postgres (risking stale multi-role states during seller approval or checkout) and steeper per-MAU costs at Indian B2C scale. |
| **Single Scalar `users.role` Column** | Prevents a `SELLER` or `ADMIN` from cleanly purchasing gifts as a `CUSTOMER` under one account without awkward workarounds or duplicate accounts. |
| **Custom JWT + bcrypt** | Violates Layer 4 security rules ("no custom crypto") and expands security maintenance surface. |

## Consequences & Guardrails

- **Positive:** Seamless multi-role UX (clean role switcher between Customer Storefront, Seller Studio, and Admin Console when an account holds multiple roles), airtight tenant/owner isolation, and zero user-sync lag.
- **Trade-offs:** Requires custom lavender-styled Auth UI and explicit seller-scoped sub-order projections so sellers never see sibling sellers' items in a multi-seller order.
- **Enforcement:** Automated security integration tests verify (a) Customer A reading Customer B's order returns `404`, (b) Seller A editing Seller B's SKU or reading Seller B's custom order photo returns `404`, (c) self-assigning `ADMIN`/`SELLER` via signup/profile payloads is rejected, and (d) non-MFA Admin sessions are blocked on `/admin/**`.
