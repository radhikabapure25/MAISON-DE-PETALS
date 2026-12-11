# PLANNING.md (v2.0) — Handicraft Architecture & Execution Blueprint

**Status:** Phase 1 — Plan (Layers 1 & 2) Locked  
**Sign-Off:** ADRs 001–005 Accepted; Multi-Role RBAC (`ADMIN`, `CUSTOMER`, `SELLER`) Confirmed  
**Code Policy:** Zero application code written until Phase 2 (Layer 3: Foundation) kickoff is approved.

---

## 1. Locked Architectural Decisions

| Area | Locked Choice | ADR Reference |
| :--- | :--- | :--- |
| **Application Framework** | Next.js (App Router + TypeScript) Modular Monolith + Tailwind CSS + shadcn/ui | [ADR-001](./docs/decisions/001-nextjs-app-router.md) |
| **Database & ORM** | PostgreSQL (Supabase) + Drizzle ORM (migrations-only, UUIDv4, integer paise, soft deletes) | [ADR-002](./docs/decisions/002-postgresql-drizzle-orm.md) |
| **Auth & Multi-Role RBAC** | Supabase Auth (`@supabase/ssr`, `HttpOnly` cookies) + `user_roles` (`ADMIN`, `CUSTOMER`, `SELLER`) + central `can()` + Admin/Seller-Payout MFA (`aal2`) | [ADR-003](./docs/decisions/003-supabase-auth-rbac.md) |
| **Cache & Rate Limiting** | Upstash Redis (`@upstash/ratelimit`, 6h pin-code ETA cache, zero PII in shared cache) | [ADR-004](./docs/decisions/004-upstash-redis-caching-ratelimiting.md) |
| **Logistics & Serviceability** | Shiprocket behind `/src/services/logistics/` provider adapter (pan-India pin codes, Consolidated vs. Split Shipment) | [ADR-005](./docs/decisions/005-shiprocket-logistics-integration.md) |
| **Payments & Media & Jobs** | Razorpay (idempotent HMAC webhooks), Cloudflare R2 (public catalog CDN + private signed-URL bucket for custom photos), Inngest / Trigger.dev, Resend / Postmark | Locked in Playbook |

> **Open Commercial Policy Option (Configurable Flag):** `CUSTOM_ORDER_PAYMENT_POLICY` defaults to **`PREPAID_ONLY`** (zero RTO risk for personalized items & custom gift boxes), with a schema-ready **`HYBRID_DEPOSIT_30_70`** flag (30% non-refundable UPI deposit + 70% COD on hampers `> ₹1,500`) supported natively via linked `payment_intents`.

---

## 2. Explicit Scope Boundaries

### In Scope (MVP Launch)
- **Customer Storefront:** Soft Lavender / Baby Blue / Deep Lavender editorial boutique, 100+ SKU faceted catalog, PDP with live 6-digit Indian pin-code ETA & COD badge, Custom Gift Box Builder (slot-point capacity enforced), composite-key cart, Mixed-Cart Consolidated vs. Split Shipment checkout, Razorpay payment flow, order tracking, and account/DPDP controls.
- **High-Conversion Landing Pages:** Type 1 11-Section Product Landing Page template (`/offers/[slug]`) and Type 2 15-Section Corporate & Bulk Gifting page (`/corporate-gifting`) with quote form + WhatsApp direct CTA.
- **Seller Studio (`/seller`):** Multi-role workspace for approved `SELLER` accounts — SKU/variant creation with `fulfillmentType` & `craftingLeadDays`, customization schema editor, seller-scoped order fulfillment queue, short-lived signed-URL preview of customer-uploaded hamper photos for their line items, and payout ledger.
- **Admin Console (`/admin`, MFA Required):** Seller onboarding/approval queue, catalog & Gift Box slot moderation, COD/RTO policy controls, refunds/disputes, corporate gifting quote pipeline, and security/audit review.

### Explicitly Out of Scope (Post-Launch Backlog)
- Native iOS/Android mobile apps (responsive PWA-ready web first).
- International cross-border shipping outside India (INR + 6-digit Indian pin codes only in v1).
- Live in-app buyer–seller real-time chat (structured order customization payloads + WhatsApp/email notifications cover v1).
- Automated GST e-invoicing / ERP tally sync (structured GST invoice PDFs & CSV exports included in v1).

---

## 3. 15-Layer Playbook Phase Plan & Verification Gates

| Phase | Layers | Deliverables | Mandatory Exit Gates |
| :--- | :--- | :--- | :--- |
| **Phase 0–1: Setup & Plan** | Part 0, Layers 1–2 | `CLAUDE.md`, `PLANNING.md` v2.0, `/docs/system-design.md`, Accepted ADRs 001–005. | Architect sign-off complete (**Current Milestone**). |
| **Phase 2: Foundation** | Layers 3–5 | Drizzle schema + migrations (`user_roles`, `seller_profiles`, `products`, `carts`, `orders`, `payment_intents`, `shipments`, `webhook_events`), Supabase Auth + `can()` RBAC + MFA, Upstash Redis rate limiter, Shiprocket adapter, Razorpay idempotent webhook, R2 magic-byte upload pipeline, Inngest jobs. | **Gate 01/02** (IDOR `404` across customers & sellers), **Gate 03** (Zod `400`), **Gate 04** (webhook replay = 0 dupes), **Gate 08** (DB backup restore drill). |
| **Phase 3: Product UI** | Layer 6 | Lavender & Baby Blue design tokens (`/design`), 4-state UI (loading/empty/error/success), WCAG AA, Boutique Storefront, Gift Box Builder, `/offers/[slug]`, `/corporate-gifting`, `/seller` Studio, `/admin` Console, role switcher. | Keyboard navigable, mobile tested, zero client secrets, zero broken images. |
| **Phase 4: Ship & CI/CD** | Layers 7–9 | GitHub Actions CI (<10m: lint, typecheck, unit/integration, `gitleaks`, `npm audit`, Semgrep), Playwright E2E (Customer checkout + Seller fulfillment + Admin approval), isolated Staging/Prod DBs, billing spend caps. | **Gate 05** (failing test blocks PR), **Gate 06** (E2E green), **Gate 07/15** (isolated envs & spend caps). |
| **Phase 5: Harden** | Layers 10–12 | 50-Point Pre-Deploy Security Audit (CSP, HSTS, CORS, CSRF, SSRF, mass assignment), Redis brute-force/OTP rate-limit test, CDN vs `Cache-Control: private` verification. | **Gate 09** (50/50 security review), **Gate 10** (auth burst `429`), **Gate 11** (zero PII in shared cache). |
| **Phase 6: Operate & Grow** | Layers 13–15 + Growth | Structured JSON logging (zero PII), Sentry + hidden source maps, `/api/health`, uptime alerts & runbooks, k6 peak-festival load test, Resend SPF/DKIM/DMARC, PostHog server funnels, SEO/GEO (`sitemap.xml`, `llms.txt`, WhatsApp OG), DPDP legal pages. | **Gate 12** (Sentry <60s), **Gate 13** (DB alert), **Gate 14** (k6 peak target), **Gate 16** (DPDP legal pages live). |
