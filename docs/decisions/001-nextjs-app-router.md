# ADR-001: Next.js (App Router + TypeScript) as Modular Monolith Framework

- **Status:** Accepted (Phase 1 — Layer 2)
- **Date:** 2026-11-29
- **Owners:** Handicraft Architecture & Engineering
- **Related Gates:** Gate 03 (API Validation), Gate 06 (Playwright E2E), Gate 09 (50-Point Security Audit), Gate 11 (Zero PII in Shared Cache)

## Context

Handicraft operates a dual-experience Indian handcrafted gifting store:
1. **Main Boutique Storefront:** A soft-lavender and baby-blue editorial catalog supporting 100+ SKUs, faceted search, product customization, and an interactive **Create Your Own Gift Box** builder.
2. **High-Conversion Landing Pages:** Distraction-free **Type 1 Product Landing Pages** (`/offers/[slug]`) for paid Instagram/WhatsApp ad campaigns, and a **Type 2 Corporate & Bulk Gifting Page** (`/corporate-gifting`).
3. **Server-Authoritative Commerce APIs:** Checkout ledger creation, mixed-cart shipping calculation, `SHA-256` composite cart key computation, Razorpay webhook verification, Shiprocket pin-code checks, and private Cloudflare R2 photo upload validation.

Running a separate SPA frontend and standalone backend service would introduce cross-origin cookie friction, duplicated TypeScript validation schemas, and weaker SEO/WhatsApp link-preview rendering on social traffic.

## Decision

Adopt **Next.js (App Router + strict TypeScript)** structured as a **Modular Monolith**:
- **UI Layer (`/src/app`, `/src/components`):** React Server Components (RSC) by default, with `'use client'` restricted to interactive islands (Gift Box Builder slot calculator, customization forms, cart drawer, pin-code widget).
- **Domain Service Layer (`/src/services`):** Pure, framework-agnostic TypeScript modules encapsulating cart hashing, mixed-cart ETA math, COD/RTO eligibility, pricing, RBAC, and payment/logistics adapters.
- **API Boundary (`/src/app/api/**`):** Thin Route Handlers validating all inputs with Zod before delegating to `/src/services`.

## Why This Choice Fits Handicraft's Goals

### Security Alignment
- **Zero Client-Side Secret Exposure:** Server Components and Route Handlers ensure Razorpay webhook secrets, Shiprocket credentials, Cloudflare R2 signing keys, and database URLs never enter the client JavaScript bundle.
- **Server-Side Rule Enforcement (Golden Rule 8, Security Checks #7 & #33):** Every security-sensitive invariant — custom-order `codEligible = false`, `SHA-256` composite cart key generation, gift-box slot capacity limits, and order total calculation — executes server-side. Tampered client payloads attempting to force `paymentMethod: "COD"` on personalized items are deterministically rejected with `400 Bad Request`.
- **Upload Hardening (Security Check #5):** User-uploaded hamper/frame photos pass through a server route that validates MIME type, file size, and binary **magic bytes** and strips EXIF metadata before writing to a private R2 bucket.
- **Centralized Security Headers & Cache Governance:** `next.config.ts` and `middleware.ts` enforce strict CSP, HSTS, tight CORS, CSRF origin checks, and explicit `Cache-Control: private, no-store` headers on `/cart`, `/checkout`, `/account`, and `/orders/*` (Gate 11).

### Performance & Conversion Alignment
- **Mobile-First Speed on Indian Networks (4G/5G):** React Server Components ship zero unnecessary component JS to the browser, keeping LCP fast for mobile shoppers arriving from Instagram Reels and WhatsApp shares.
- **ISR for Catalog & Ad Landing Pages:** Product Detail Pages (PDPs), `/offers/[slug]`, and `/corporate-gifting` use Static Generation + on-demand Incremental Static Regeneration (ISR) so catalog traffic hits edge CDN caches instead of PostgreSQL.
- **Native SEO / GEO & WhatsApp Rich Previews:** Server-rendered `generateMetadata()` emits SKU-specific Open Graph cards (lavender product image + INR price), `Product` JSON-LD structured data, dynamic `sitemap.xml`, and `llms.txt` without a separate prerendering service.

## Alternatives Considered

| Option | Why Not Chosen |
| :--- | :--- |
| **React (Vite SPA) + Express/NestJS** | Requires maintaining two deployables, CORS/cookie choreography, and manual SSR/prerendering for SEO and WhatsApp Open Graph cards. |
| **Shopify Headless + Custom App** | Restrictive checkout customization makes mixed-cart split shipments, custom gift-box slot points, and India-specific 30% UPI + 70% COD hybrid flows costly and brittle. |
| **Remix / React Router v7** | Strong SSR capabilities, but smaller ecosystem alignment with planned Vercel/edge ISR caching and team familiarity with App Router patterns. |

## Consequences & Guardrails

- **Positive:** Single repository, end-to-end TypeScript types shared between Zod schemas and UI, fast ad-landing performance, and unified CI/CD.
- **Trade-offs:** Requires discipline to avoid leaking server-only imports into client components and to keep Route Handlers stateless for serverless scaling.
- **Enforcement:** Import `server-only` at the top of `/src/services/**` modules; verify zero secrets in client bundles during CI (`gitleaks` + bundle scan); verify `Cache-Control: private` on authenticated routes (Gate 11).
