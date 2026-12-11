# ADR-002: PostgreSQL (Supabase/Neon) + Drizzle ORM for Transactional Data Layer

- **Status:** Accepted (Phase 1 — Layer 2)
- **Date:** 2026-11-29
- **Owners:** Handicraft Architecture & Engineering
- **Related Gates:** Gate 03 (Input Validation), Gate 04 (Webhook Idempotency), Gate 07 (Isolated Staging/Prod DBs), Gate 08 (Encrypted Backup Restore Drill), Gate 14 (k6 Peak Load)

## Context

Handicraft's domain model combines strict relational integrity with flexible handcrafted product metadata and multi-role marketplace governance:
- **Multi-Role Identities (`ADMIN`, `CUSTOMER`, `SELLER`):** A single account can hold multiple roles simultaneously (e.g., a `SELLER` who also buys as a `CUSTOMER`) via a normalized `user_roles(user_id, role)` join table and a linked `seller_profiles` table for seller onboarding, GST/KYC status, pickup pin code, and payout tracking.
- **100+ SKUs & Variants** scoped by `seller_id` and carrying `fulfillmentType` (`READY_TO_SHIP` | `MADE_TO_ORDER`), `craftingLeadDays`, `giftBoxEligible`, `giftBoxSizeSlot` (`TINY` | `SMALL` | `MEDIUM` | `LARGE`), `isCustomizable`, and per-product `customizationSchema`.
- **Composite Cart Line Items** uniquely identified by `SHA-256(productId + variantId + canonicalJson(customizationPayload) + giftBoxGroupId)` so two identical *Crochet Daisy Keychains* with different engravings coexist cleanly.
- **Mixed-Cart & Split-Shipment Orders** linked to seller fulfillment sub-orders (`order_items.seller_id`) and either a single Razorpay payment intent (100% prepaid) or two linked intents (30% non-refundable UPI deposit + 70% COD balance on hampers `> ₹1,500`).
- **Compliance & Operations:** UUIDv4 primary keys, indexed foreign keys, soft deletes (`deleted_at`), migrations-only schema evolution, and India DPDP Act auditability.

## Decision

Adopt **PostgreSQL** (hosted on **Supabase** to colocate cleanly with Supabase Auth per ADR-003) accessed exclusively through **Drizzle ORM** and **migrations-only** workflows (`drizzle-kit generate` / `migrate`).

## Why This Choice Fits Handicraft's Goals

### Security Alignment
- **SQL Injection Immunity by Construction:** Drizzle generates parameterized SQL statements for every query, eliminating string-interpolated SQL across faceted catalog filters, search inputs, and order lookups.
- **Mass-Assignment Prevention:** Explicit Drizzle insert/update projections paired with Zod schemas (`drizzle-zod`) prevent clients from smuggling privileged columns (`unit_price_paise`, `cod_eligible`, `payment_status`, `role`) into write payloads.
- **ACID Financial Integrity & Webhook Idempotency (Gate 04):** Razorpay webhook handling wraps payment-event deduplication (unique constraint on `webhook_events.provider_event_id`), order state transition, and inventory deduction inside a single PostgreSQL transaction. Replaying the same signed webhook payload is guaranteed to produce zero duplicate orders or double inventory deductions.
- **Non-Enumerable Identifiers & Safe Deletion:** UUIDv4 primary keys prevent sequential ID scraping on public/order endpoints; soft deletes preserve financial and GST/tax audit trails while supporting DPDP PII anonymization.
- **Zero Manual Production Edits:** Schema changes flow solely through version-controlled SQL migrations reviewed in PRs, keeping Staging and Production identical (Gate 07) and enabling verifiable encrypted backup/restore drills (Gate 08).

### Performance Alignment
- **Zero-Overhead Serverless Execution:** Unlike heavy runtime ORMs that bundle a Rust query engine (adding cold-start latency and memory bloat), Drizzle compiles directly to thin SQL with negligible cold start — protecting checkout p95 latency during Diwali, Rakhi, and Valentine's gifting spikes (Gate 14).
- **Relational Precision + Native `JSONB`:** Core catalog/order fields stay strongly normalized with B-tree indexes, while product-specific `customizationSchema` and line-item `customizationPayload` live in PostgreSQL `JSONB` columns — avoiding fragile Entity-Attribute-Value (EAV) joins while supporting schema validation.
- **Fast Composite Cart Upserts:** A unique composite index on `(cart_id, composite_item_hash)` turns `SHA-256` cart line-item inserts/quantity increments into single-roundtrip `INSERT ... ON CONFLICT DO UPDATE` queries.
- **Connection Pooling Ready:** Compatible with Supavisor / PgBouncer transaction pooling (`prepare: false` where required) so serverless bursts never exhaust Postgres `max_connections`.

## Alternatives Considered

| Option | Why Not Chosen |
| :--- | :--- |
| **Prisma ORM** | Larger binary/engine footprint increases serverless cold-start latency; generates less transparent SQL for complex faceted catalog + split-shipment aggregations. |
| **MongoDB / Firestore (NoSQL)** | Weak multi-document relational constraints for linked payment intents (30% UPI + 70% COD), split shipments, and strict inventory locking under concurrent festival checkout spikes. |
| **Raw `pg` SQL without ORM** | Higher maintenance burden and risk of schema drift between SQL tables, TypeScript service types, and Zod validation schemas. |

## Consequences & Guardrails

- **Positive:** Predictable SQL query plans, low memory/cold-start footprint, airtight transactional guarantees for payments/inventory, and strong TypeScript ergonomics.
- **Trade-offs:** Developers must write explicit joins/relations and manage migration files carefully (no automatic runtime schema sync).
- **Enforcement:** All foreign keys must declare explicit indexes; monetary amounts stored strictly as integer **paise** (`bigint` / `integer`, never `float`); PR review checklist blocks raw `sql.raw()` with interpolated user input.
