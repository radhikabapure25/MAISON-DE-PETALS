# CLAUDE.md — Handicraft Project Memory & Engineering Constitution

> **Project:** Handicraft — Indian Handcrafted Gifting Marketplace & Boutique Storefront  
> **Architecture:** Modular Monolith (Next.js App Router + TypeScript + Tailwind CSS + shadcn/ui + PostgreSQL/Drizzle + Supabase Auth + Upstash Redis + Cloudflare R2 + Razorpay + Shiprocket)  
> **Roles:** Multi-role RBAC (`ADMIN`, `CUSTOMER`, `SELLER` — users may hold multiple roles simultaneously via `user_roles`)

---

## 1. Non-Negotiable Governance Rules

1. **Architect vs. Builder (Golden Rule 1):** Never alter accepted ADRs (`/docs/decisions/`), payment/COD policies, or DB schema boundaries without architect sign-off.
2. **6-Step Delivery Loop:** Every change follows `Plan → Review → Branch → Verify → Diff → Record`. Keep PRs focused (<300 lines of logic per PR) with raw test/lint/typecheck output attached.
3. **Server-Authoritative Enforcement (Golden Rule 8):** Never trust client-supplied prices, shipping fees, `codEligible`, `role`, `sellerId`, or gift-box slot totals. All domain invariants live exclusively in `/src/services/**` (marked with `import 'server-only'`).
4. **Migrations-Only Database:** Zero manual production DB edits. Every schema change goes through `drizzle-kit` SQL migrations in `/drizzle`, using UUIDv4 PKs, indexed FKs, integer paise amounts, and soft deletes (`deleted_at`).
5. **No Custom Crypto & Strict RBAC:** Use Supabase Auth (`@supabase/ssr`, `HttpOnly + Secure + SameSite=Lax` cookies). Every protected API route and Server Action must call `can(actor, action, resource)` from `/src/services/auth/rbac.ts`. Unauthorized access to another customer's order or another seller's SKU/order-item MUST return `404 Not Found`.

---

## 2. Domain Invariants (Handicraft Commerce Rules)

### Multi-Role RBAC (`ADMIN`, `CUSTOMER`, `SELLER`)
- Roles are stored in `public.user_roles(user_id, role)` — never read from client-writable `user_metadata`.
- A single user can hold multiple roles (e.g., `CUSTOMER` + `SELLER`). UI exposes a clean role/workspace switcher only for granted roles.
- **`SELLER`** write access requires `seller_profiles.status === 'APPROVED'` and strict `seller_id` ownership scoping.
- **`ADMIN`** routes and **`SELLER`** payout/bank mutations require MFA (`aal2`).

### Mixed Cart & Pin-Code Delivery ETA
- Every SKU/variant defines `fulfillmentType` (`READY_TO_SHIP` | `MADE_TO_ORDER`) and `craftingLeadDays`.
- Default mixed-cart mode: **Consolidated Delivery** = `Today + max(craftingLeadDays) + shiprocketTransitDays`.
- Opt-in mixed-cart mode: **Split Shipment** = separate `READY_TO_SHIP` and `MADE_TO_ORDER` quotes & delivery windows, dual shipping charges computed server-side.
- Pin-code serviceability cached in Upstash Redis by `eta:{originPincode}:{destPincode}:{weightSlab}` (6h TTL).

### COD Restrictions & RTO Protection
- `finalCodEligible = shiprocketPin.codAvailable && !cartHasCustomizableOrGiftBox`.
- Any cart with `isCustomizable = true` or a Custom Gift Box forces `codEligible = false` server-side.
- Client payloads attempting `paymentMethod: "COD"` on ineligible carts MUST return `400 Bad Request` (Security Checks #7 & #33).
- If Hybrid Partial Deposit mode is enabled for hampers `> ₹1,500` (30% non-refundable UPI upfront + 70% COD), track both as two linked `payment_intents` rows inside one ACID order transaction.

### Gift Box Builder & Composite Cart Keys
- Gift-box items define `giftBoxEligible: boolean` and `giftBoxSizeSlot: 'TINY' | 'SMALL' | 'MEDIUM' | 'LARGE'` (`TINY=1`, `SMALL=1`, `MEDIUM=2`, `LARGE=3`; Classic Lavender Box capacity = `6` slot points).
- Cart line items are uniquely keyed by:
  `SHA-256(productId + variantId + canonicalJson(customizationPayload) + giftBoxGroupId)`
- User-uploaded hamper/frame photos MUST pass server-side MIME, file-size, and **magic-byte** validation (Security Check #5), have EXIF metadata stripped, and be stored in a **private Cloudflare R2 bucket** served strictly via short-lived signed URLs gated by `can()`.

---

## 3. Repository Boundaries

```text
/docs/decisions/       # Accepted ADRs (001–005)
/docs/system-design.md # RADIO spec, RBAC matrix, DB schema, Mermaid diagrams
/src/app/              # Next.js App Router pages, layouts, thin API Route Handlers
/src/components/       # Presentational UI & client islands (no DB or secret imports)
/src/services/         # Pure server-only domain logic (cart, checkout, rbac, logistics, payments, uploads)
/src/db/               # Drizzle schema, migrations config, typed queries
```

---

## 4. Universal Verification Prompt (0.4 — Run Before Every PR / Merge)

Before marking any task complete, verify and paste raw output for:
1. `npm run typecheck` — zero TypeScript errors.
2. `npm run lint` — zero ESLint / boundary violations.
3. `npm run test` — unit & integration tests green (including RBAC `404` isolation, COD tamper rejection `400`, composite cart key hashing, gift-box slot validation, and webhook replay idempotency).
4. Security spot-check: zero secrets in client bundle, zero PII in Redis/CDN shared cache, `Cache-Control: private, no-store` on `/cart`, `/checkout`, `/account`, `/seller`, `/admin`, `/orders/*`.
