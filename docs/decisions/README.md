# Handicraft — Architectural Decision Records (ADRs)

**Phase:** Phase 1 — Plan (Layers 1 & 2)  
**Status:** Accepted — Architect Sign-Off Complete  
**Governance:** 15-Layer Playbook, 10 Golden Rules, 50-Point Pre-Deploy Security Checklist, Indian DPDP Act Compliance

## ADR Index

| ID | Title | Status | Primary Goals Addressed |
| :--- | :--- | :--- | :--- |
| [ADR-001](./001-nextjs-app-router.md) | Next.js (App Router + TypeScript) as Modular Monolith Framework | Accepted | Zero client-secret leakage, SSR/ISR Core Web Vitals, WhatsApp OG cards, server-authoritative checkout |
| [ADR-002](./002-postgresql-drizzle-orm.md) | PostgreSQL + Drizzle ORM for Transactional Data Layer | Accepted | SQLi prevention, ACID webhook idempotency, multi-role `user_roles` & seller ownership, JSONB customization schemas |
| [ADR-003](./003-supabase-auth-rbac.md) | Supabase Auth + Multi-Role `can()` RBAC (`ADMIN`, `CUSTOMER`, `SELLER`) | Accepted | Zero custom crypto, multi-role support, IDOR/BOLA `404` isolation, Admin/Seller MFA (AAL2), DPDP governance |
| [ADR-004](./004-upstash-redis-caching-ratelimiting.md) | Upstash Redis for Tiered Rate Limiting & ETA Caching | Accepted | Brute-force & OTP-pumping `429` defense, sub-25ms pin-code ETA cache, zero PII in shared cache |
| [ADR-005](./005-shiprocket-logistics-integration.md) | Shiprocket Integration via Logistics Provider Adapter | Accepted | Pan-India pin-code serviceability, server-side COD/RTO intersection, consolidated vs. split shipment ETAs |

## Cross-Cutting Architectural Invariants

1. **Server-Authoritative Commerce (Golden Rule 8):** Pricing, `SHA-256` composite cart line-item keys, gift-box slot capacity (`TINY`/`SMALL`/`MEDIUM`/`LARGE`), mixed-cart shipping fees, and custom-order `codEligible = false` enforcement live exclusively in `/src/services/`.
2. **Multi-Role RBAC (`ADMIN`, `CUSTOMER`, `SELLER`):** Users may hold one or more roles simultaneously via a server-enforced `user_roles` join table; every privileged operation validates both role membership and resource ownership (`customer_id` / `seller_id`) inside `can()`.
3. **Strict Layer Separation:** UI components and Route Handlers remain thin; domain business logic is isolated in `/src/services/` and unit-tested independently.
4. **Zero Shared PII Caching:** Public catalog data and pin-code transit slabs may be cached at CDN/Redis layers; cart, checkout, user profile, seller payout, order, and signed photo URLs strictly carry `Cache-Control: private, no-store`.
