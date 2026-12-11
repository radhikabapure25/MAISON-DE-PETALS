# Handicraft — System Design & Architecture Specification (RADIO)

**Version:** 2.0 (Phase 1 — Layers 1 & 2)  
**Status:** Locked with ADRs 001–005 (`Accepted`)  
**Roles:** Multi-Role RBAC (`ADMIN`, `CUSTOMER`, `SELLER`)

---

## 1. Requirements & Scope (R)

### Functional Core
1. **Multi-Role Marketplace & Boutique (`ADMIN`, `CUSTOMER`, `SELLER`):**
   - A single account can hold multiple roles simultaneously (e.g., `CUSTOMER` + `SELLER`).
   - Approved `SELLER` accounts manage their own handcrafted catalog, `fulfillmentType` (`READY_TO_SHIP` vs `MADE_TO_ORDER`), `craftingLeadDays`, and fulfillment queue.
   - `ADMIN` accounts (MFA required) govern seller approvals, catalog moderation, RTO/COD policies, refunds, and corporate gifting quotes.
2. **100+ SKU Faceted Catalog & Dual Landing Architecture:**
   - Main Boutique Storefront (Soft Lavender / Baby Blue / Deep Lavender editorial palette).
   - Type 1 Ad-Driven Product Landing Pages (`/offers/[slug]` — 11-section distraction-free funnel).
   - Type 2 Bulk / Corporate Gifting Page (`/corporate-gifting` — 15-section trust blueprint + quote form + WhatsApp CTA).
3. **Create Your Own Gift Box Builder:**
   - Physical capacity enforced server-side via slot points (`TINY=1`, `SMALL=1`, `MEDIUM=2`, `LARGE=3`; Classic Lavender Box = `6` max slot points).
4. **Composite-Key Cart & Mixed-Cart Fulfillment:**
   - Line-item uniqueness via `SHA-256(productId + variantId + canonicalJson(customizationPayload) + giftBoxGroupId)`.
   - Mixed Cart defaults to **Consolidated Delivery** (`Today + max(craftingLeadDays) + transitDays`) with optional **Split Shipment** (dual shipping fees + two delivery dates).
5. **Pin-Code Serviceability & RTO-Protected Checkout:**
   - 6-digit Indian pin-code check via Shiprocket + Upstash Redis 6h cache.
   - Server-enforced `codEligible = false` for any cart with `isCustomizable = true` or a Custom Gift Box (default 100% Prepaid via Razorpay; optional configurable 30% UPI deposit + 70% COD for hampers `> ₹1,500`).

### Non-Functional Targets
- **Performance:** Catalog/Landing LCP `< 2.0s` on Indian 4G; cached pin-code ETA `< 25ms`; checkout p95 `< 400ms` under peak festival load (k6 Gate 14).
- **Security:** 50/50 Pre-Deploy Security Checklist (Gate 09), zero IDOR/BOLA (`404` on cross-tenant access), magic-byte + EXIF-stripped private R2 photo uploads, idempotent HMAC Razorpay webhooks, DPDP Act (India) compliance.

---

## 2. High-Level Modular Monolith Architecture (A)

```mermaid
flowchart TB
  subgraph Client["Client Surfaces (Next.js App Router)"]
    Store["Boutique Storefront & Gift Box Builder"]
    Landing["/offers/[slug] & /corporate-gifting"]
    SellerUI["/seller Studio (SELLER role)"]
    AdminUI["/admin Console (ADMIN + MFA)"]
  end

  subgraph Edge["Edge / Middleware Layer"]
    MW["CSP, HSTS, CSRF, Session Refresh, Cache-Control"]
    RL["Upstash Redis: Tiered Rate Limiter & 6h ETA Cache"]
  end

  subgraph Server["Next.js Server — /src/services (server-only)"]
    RBAC["Auth & Multi-Role can() Policy"]
    CatalogSvc["Catalog & Gift Box Slot Service"]
    CartSvc["Composite SHA-256 Cart & Mixed-Cart Service"]
    CheckoutSvc["Order, COD/RTO & Payment Service"]
    LogisticsSvc["Logistics Adapter (Shiprocket)"]
    UploadSvc["Photo Validation (Magic Bytes + EXIF Strip)"]
  end

  subgraph Infra["External & Data Infrastructure"]
    PG[("PostgreSQL (Supabase + Drizzle)")]
    Auth["Supabase Auth (GoTrue + TOTP MFA)"]
    R2Pub["Cloudflare R2 Public CDN (Catalog)"]
    R2Priv["Cloudflare R2 Private Bucket (Custom Photos)"]
    RZP["Razorpay (Payments + HMAC Webhooks)"]
    SR["Shiprocket API (Serviceability + Tracking)"]
    Jobs["Inngest / Trigger.dev (Emails, WhatsApp, Inventory Release)"]
  end

  Client --> MW --> RL
  MW --> RBAC
  RBAC --> CatalogSvc & CartSvc & CheckoutSvc & LogisticsSvc & UploadSvc
  RBAC <--> Auth
  CatalogSvc & CartSvc & CheckoutSvc <--> PG
  LogisticsSvc <--> RL
  LogisticsSvc <--> SR
  CheckoutSvc <--> RZP
  UploadSvc --> R2Priv
  CatalogSvc --> R2Pub
  CheckoutSvc --> Jobs
  RZP -. "Signed Webhook" .-> CheckoutSvc
  SR -. "Signed Tracking Webhook" .-> LogisticsSvc
```

---

## 3. Multi-Role RBAC Matrix (`ADMIN`, `CUSTOMER`, `SELLER`)

A single `user_id` may hold multiple roles in `user_roles`. Every server action resolves `actor = { userId, roles: Set<Role>, sellerProfileId, sellerStatus, aal }` and enforces `can(actor, action, resource)`:

| Resource / Action | `CUSTOMER` | `SELLER` (`APPROVED`) | `ADMIN` (`aal2` MFA) | Unauthorized Response |
| :--- | :--- | :--- | :--- | :--- |
| Browse catalog, check pin-code ETA | Allow (incl. Guest) | Allow | Allow | — |
| Manage own cart & Gift Box Builder | Allow (own cart) | Allow (own cart) | Allow (own cart) | `404` |
| Place order & upload hamper photos | Allow | Allow (as buyer) | Allow (as buyer) | `401` / `400` |
| Read / cancel order (`/api/orders/:id`) | Own `customer_id` only | **Line items only** where `seller_id === actor.sellerProfileId` | All orders | `404` (anti-enumeration) |
| Signed URL for custom hamper photo | Own uploaded asset | Only if linked to own `order_item.seller_id` | All (audited) | `404` |
| Create / edit SKU, lead days, stock | Deny | Own `seller_id` SKUs only | All SKUs + moderate | `403` / `404` |
| Update seller pickup pin & payout bank | Deny | Own `seller_id` (**MFA required** for bank) | All (audited) | `403` / `404` |
| Approve/suspend sellers, COD policy, refunds | Deny | Deny | Allow (`aal2` required) | `403` |
| View & respond to `/corporate-gifting` quotes | Submit quote only | Assigned bulk quotes only | All quotes | `403` |

---

## 4. Core Data Model Blueprint (D — PostgreSQL + Drizzle)

All tables use `uuid` (UUIDv4) primary keys, indexed foreign keys, integer **paise** for INR currency, `created_at` / `updated_at`, and `deleted_at` soft deletes where auditability is required.

```mermaid
erDiagram
  profiles ||--o{ user_roles : "has multiple"
  profiles ||--o| seller_profiles : "optional"
  seller_profiles ||--o{ products : "owns"
  products ||--o{ product_variants : "has"
  carts ||--o{ cart_items : "contains"
  orders ||--o{ order_items : "contains"
  orders ||--o{ shipments : "consolidated or split"
  orders ||--o{ payment_intents : "1 prepaid or 2 hybrid"
  seller_profiles ||--o{ order_items : "fulfills"
  custom_uploads }o--o| cart_items : "attached to"

  profiles {
    uuid id PK "mirrors auth.users.id"
    text full_name
    text phone_e164
    timestamptz dpdp_consent_at
  }
  user_roles {
    uuid user_id PK,FK
    text role PK "CUSTOMER | SELLER | ADMIN"
    timestamptz granted_at
  }
  seller_profiles {
    uuid id PK
    uuid user_id FK
    text studio_name
    text status "PENDING | APPROVED | SUSPENDED"
    char pickup_pincode "6-digit Indian PIN"
    text gstin_optional
  }
  products {
    uuid id PK
    uuid seller_id FK
    text slug UK
    text title
    boolean gift_box_eligible
    text gift_box_size_slot "TINY | SMALL | MEDIUM | LARGE"
    boolean is_customizable
    jsonb customization_schema
    text fulfillment_type "READY_TO_SHIP | MADE_TO_ORDER"
    int crafting_lead_days
    timestamptz deleted_at
  }
  product_variants {
    uuid id PK
    uuid product_id FK
    text sku UK
    int price_paise
    int weight_grams
    int stock_qty
  }
  cart_items {
    uuid id PK
    uuid cart_id FK
    text composite_item_hash UK "SHA-256(prod+var+canonCustom+boxId)"
    uuid product_id FK
    uuid variant_id FK
    uuid gift_box_group_id
    jsonb customization_payload
    int quantity
  }
  orders {
    uuid id PK
    uuid customer_id FK
    text shipping_mode "CONSOLIDATED | SPLIT"
    boolean cod_eligible_snapshot
    text payment_policy "PREPAID_ONLY | HYBRID_30_70 | COD"
    int total_paise
    text status
  }
  order_items {
    uuid id PK
    uuid order_id FK
    uuid seller_id FK
    uuid shipment_id FK
    uuid product_id FK
    uuid variant_id FK
    uuid gift_box_group_id
    text fulfillment_type_snapshot
    int crafting_lead_days_snapshot
    jsonb customization_payload
    int unit_price_paise
    int quantity
  }
  payment_intents {
    uuid id PK
    uuid order_id FK
    text kind "FULL_PREPAID | DEPOSIT_30 | COD_BALANCE_70"
    text razorpay_order_id UK
    int amount_paise
    text status
  }
  shipments {
    uuid id PK
    uuid order_id FK
    uuid seller_id FK
    text shipment_group "CONSOLIDATED | READY_TO_SHIP | MADE_TO_ORDER"
    char origin_pincode
    char dest_pincode
    int shipping_fee_paise
    int estimated_transit_days
    date estimated_delivery_date
    text shiprocket_awb
    text status
  }
  custom_uploads {
    uuid id PK
    uuid owner_user_id FK
    text r2_private_key UK
    text mime_type
    int size_bytes
    boolean exif_stripped
  }
```

---

## 5. Key API Contracts & Checkout Sequence (I)

### Core Endpoints (All Zod-Validated, Server-Authoritative)
- `GET /api/logistics/serviceability?pincode=560001&cartId=...` — Validates 6-digit Indian PIN, checks Upstash Redis `eta:*`, falls back to Shiprocket (2.5s timeout), computes Consolidated & Split Shipment dates + charges, and returns intersected `codEligible`.
- `POST /api/cart/items` — Validates `customizationPayload` against `product.customizationSchema`, enforces Gift Box capacity (`<= 6` slot points per `giftBoxGroupId`), computes `SHA-256` composite key server-side, and upserts `cart_items`.
- `POST /api/uploads/custom-photo` — Rate-limited (`10/10m`), validates MIME + size + **magic bytes**, strips EXIF via `sharp`, writes to private Cloudflare R2, returns opaque `uploadId` (never public URL).
- `POST /api/checkout/create-order` — Re-prices cart from DB, re-evaluates `finalCodEligible`, rejects tampered `paymentMethod: "COD"` with `400 Bad Request`, creates ACID `orders` + `order_items` + `shipments` + `payment_intents` (Razorpay order).
- `POST /api/webhooks/razorpay` — Verifies HMAC-SHA256 signature + timestamp window, acquires Redis lock + Postgres `webhook_events.provider_event_id` unique constraint (Gate 04), confirms order, triggers Inngest notification job.
- `GET /api/orders/:id` & `GET /api/seller/orders` & `POST /api/admin/sellers/:id/approve` — Protected via `can()` RBAC; cross-tenant IDs return `404`.

### Mixed-Cart + RTO-Protected Checkout Flow

```mermaid
sequenceDiagram
  autonumber
  actor Buyer as Customer
  participant API as Next.js API + /src/services
  participant Redis as Upstash Redis
  participant SR as Shiprocket
  participant DB as PostgreSQL (Drizzle)
  participant RZP as Razorpay

  Buyer->>API: Check PIN (560001) + Cart
  API->>Redis: GET eta:{origin}:560001:{weightSlab}
  alt Cache Miss
    API->>SR: Serviceability API (2.5s timeout)
    SR-->>API: transitDays, pinCodAvailable, courierRate
    API->>Redis: SETEX eta:... (6h TTL)
  end
  API-->>Buyer: Consolidated & Split ETAs + intersected codEligible

  Buyer->>API: POST /api/checkout/create-order (shippingMode, paymentMethod)
  API->>DB: Load cart, SKUs, leadDays, isCustomizable
  API->>API: Enforce finalCodEligible = pinCod && !hasCustomOrGiftBox
  alt Client forces COD when ineligible
    API-->>Buyer: 400 Bad Request (RTO Protection)
  else Valid Payment Method
    API->>RZP: Create Razorpay Order (Full or 30% Deposit)
    API->>DB: ACID Tx: insert order, order_items, shipments, payment_intents
    API-->>Buyer: Razorpay checkout payload
  end
```

---

## 6. Optimization, Security & Observability Controls (O)

- **Cache Discipline (Gate 11):** Public catalog/landing pages use ISR + CDN; `/cart`, `/checkout`, `/account`, `/seller/**`, `/admin/**`, and `/api/orders/**` strictly emit `Cache-Control: private, no-store`.
- **Rate-Limiting Tiers (Gate 10):** Auth/OTP `5/15m`, Custom Photo Upload `10/10m`, Checkout `15/5m`, Pin-Code ETA `30/1m`.
- **Observability (Layers 13–15):** Structured JSON logs with `requestId` (zero PII/tokens/phone numbers), Sentry with hidden production source maps, `/api/health` deep check (DB + Redis), and k6 festival spike tests.
