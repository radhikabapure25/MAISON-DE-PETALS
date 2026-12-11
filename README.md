# MAISON DE PETALS — The Art of Handmade

> *"Little Things, Lovely Feelings."* — A full-stack handcrafted Indian gifting boutique connecting **5 regional artisan studios** (Jaipur, Kochi, Bengaluru, Udaipur, and Pune) with shoppers across **24,000+ Indian PIN codes**.

Maison de Petals combines a pastel editorial storefront, an interactive **Three.js 3D Gift Box Builder**, pan-India **PIN-code delivery date calculation**, **Razorpay / UPI / Hybrid 30-70 COD checkout**, **Firebase Auth & Cloud Firestore** multi-role workspaces (**Customer, Seller, Admin**), an **Automated Saturday IST Offer engine**, a **Gemini AI Gift Concierge**, and a **Google Maps Artisan Finder**.

---

## Table of Contents

1. [System Architecture & How Everything Connects](#1-system-architecture--how-everything-connects)
2. [Core End-to-End Data Flows](#2-core-end-to-end-data-flows)
3. [Project Structure & File Map](#3-project-structure--file-map)
4. [Backend API Reference (`server.ts`)](#4-backend-api-reference-serverts)
5. [Firebase Auth, Firestore Data Model & RBAC](#5-firebase-auth-firestore-data-model--rbac)
6. [GitHub Pages vs. Cloud Run Hosting](#6-github-pages-vs-cloud-run-hosting)
7. [Quick Start (Local Development)](#7-quick-start-local-development)
8. [Deploying to GitHub Pages](#8-deploying-to-github-pages)
9. [Deploying Full-Stack to Cloud Run (GitHub Actions)](#9-deploying-full-stack-to-cloud-run-github-actions)
10. [Testing & Quality Checks](#10-testing--quality-checks)

---

## 1. System Architecture & How Everything Connects

Every part of Maison de Petals shares a single **pure TypeScript domain layer (`src/domain/*`)**. Both the React frontend and the Express backend import the exact same pricing, cart-hashing, PIN-code, Saturday-offer, and RBAC logic—so the UI stays instant while the server stays authoritative.

```mermaid
flowchart TB
    subgraph Client["Browser SPA (React 19 + Tailwind CSS v4 + Three.js)"]
        UI["Storefront, PDP, Blog, Offers,\nBulk Gifting & Dark Mode"]
        Studio3D["3D Gift Box Studio\n(src/three/giftBoxScene.ts)"]
        Cart["Cart Drawer & Payment Modal\n(Composite SHA-256 Keys)"]
        Workspace["Multi-Role Workspace\n(Customer / Seller / Admin)"]
        Concierge["Gift Concierge & Artisan Map\n(Gemini Chat + Google Maps)"]
        AuthCtx["AuthContext\n(Firebase Auth + Bearer Sessions)"]
    end

    subgraph Shared["Shared Domain Layer (src/domain/*)"]
        Catalog["catalog.ts\n(20 SKUs, 5 Studios, Asset URLs)"]
        Commerce["commerce.ts\n(Cart Hashing, 6-Pt Box Rules,\nSplit/Consolidated ETA, Magic Bytes)"]
        Payments["paymentRails.ts\n(UPI VPA, Card & Indian Rails)"]
        SatOffers["saturdayOffers.ts\n(IST Saturday 15% Off Engine)"]
        ProdCfg["productionConfig.ts\n(SSRF Webhook Guard & Readiness)"]
    end

    subgraph Backend["Express API Server (server.ts · Port 3000)"]
        API_Ops["/api/health & /api/ready"]
        API_Log["/api/logistics/serviceability\n(In-Memory PIN Cache)"]
        API_Pay["/api/checkout/validate\n/api/payments/* (Razorpay HMAC)"]
        API_Auth["/api/auth/*\n(Register, Login, OTP, /me)"]
        API_AI["/api/chat & /api/maps/*\n(Gemini + Maps Grounding)"]
        API_Notif["/api/offers/saturday\n/api/notifications/*"]
    end

    subgraph External["Cloud & Third-Party Services"]
        Firebase["Firebase Auth & Cloud Firestore\n(Protected by firestore.rules)"]
        Razorpay["Razorpay Orders API\n(GPay, PhonePe, Paytm, Cards, UPI)"]
        Gemini["Google Gemini API\n(Gift Concierge & Grounding)"]
        GMaps["Google Maps JS & Places API"]
        Webhooks["Optional HTTPS Webhooks\n(OTP & Email Broadcasts)"]
    end

    UI & Studio3D & Cart & Workspace & Concierge --> AuthCtx
    Client --> Shared
    Backend --> Shared

    AuthCtx <-->|"Real-time onSnapshot\n& Auth Popup"| Firebase
    Cart -->|"HTTPS JSON"| API_Pay
    UI -->|"PIN Check"| API_Log
    AuthCtx -->|"Password / OTP"| API_Auth
    Concierge -->|"Prompts & Map Key"| API_AI
    UI -->|"Offer Status & Alerts"| API_Notif

    API_Pay <-->|"Server Auth + SHA-256 HMAC"| Razorpay
    API_AI <-->|"Server-side API Key"| Gemini
    Concierge <-->|"Browser Scoped Key"| GMaps
    API_Auth & API_Notif -.->|"SSRF-Validated HTTPS"| Webhooks
```

---

## 2. Core End-to-End Data Flows

### A. Shopping, 3D Gift Box, Checkout & Payment Flow

```mermaid
sequenceDiagram
    actor Shopper
    participant UI as React Storefront / 3D Studio
    participant Domain as src/domain/commerce.ts
    participant API as Express server.ts
    participant RZP as Razorpay API
    participant FS as Cloud Firestore

    Shopper->>UI: Customizes item or builds 3D Gift Box (max 6 slot points)
    UI->>Domain: computeCompositeCartKey(product, variant, customization)
    Note over UI,Domain: Identical items with different names/photos get distinct SHA-256 keys
    Shopper->>UI: Enters 6-digit Indian PIN code (e.g. 560001)
    UI->>API: GET /api/logistics/serviceability?pincode=560001
    API-->>UI: Courier, transit days, exact delivery date & COD eligibility
    Shopper->>UI: Chooses Razorpay / UPI / Hybrid 30-70 / COD
    UI->>API: POST /api/payments/create-order (cart items + PIN + mode)
    Note over API: Server ignores client prices & re-computes catalog totals + SAT15 + COD rules
    API->>RZP: Create Razorpay Order (paise amount)
    RZP-->>API: razorpayOrderId
    API-->>UI: Payment session payload
    Shopper->>RZP: Completes GPay / PhonePe / Paytm / UPI / Card payment
    UI->>API: POST /api/payments/verify (orderId, paymentId, signature)
    Note over API: Constant-time HMAC-SHA256 verification + replay protection
    API-->>UI: verified: true + orderNumber
    UI->>FS: Write OrderRecord to /orders/{orderId} (validated by firestore.rules)
    FS-->>UI: Real-time order appears in Customer, Seller & Admin workspaces
```

### B. How Each Module Connects to the Rest of the App

| Layer | Key Files | What It Connects To & Why |
| :--- | :--- | :--- |
| **App Shell & Routing** | `src/App.tsx` | Orchestrates all views (`Shop`, `Gift Box 3D`, `Offers`, `Journal`, `Bulk Gifts`, `Artisan Map`, `Workspace`, `Docs`), dark/light theme, shared cart state (`localStorage`-persisted), active PIN code, and announcement bar. |
| **Catalog & Asset Paths** | `src/domain/catalog.ts`, `vite.config.ts` | Defines all 20 handmade SKUs and 5 studio profiles. Uses `resolveAssetUrl()` backed by Vite's `BASE_URL` so every image works identically on `localhost:3000/`, Cloud Run `/`, and GitHub Pages `/MAISON-DE-PETALS/`. |
| **3D Gift Box Engine** | `src/components/GiftBox3DStudio.tsx`, `src/three/giftBoxScene.ts` | Connects Three.js WebGL rendering with `commerce.ts` 6-point slot capacity rules (`LARGE=3`, `MEDIUM=2`, `SMALL/TINY=1`), lid art/ribbon customization, and adds bundled 3D boxes directly into the cart. |
| **Checkout & Payment Security** | `src/components/CartDrawer.tsx`, `src/components/PaymentGatewayModal.tsx`, `server.ts` | Client previews totals via `commerce.ts`; server re-verifies every SKU price from `INITIAL_CATALOG`, blocks full COD on personalized items, enforces the 30/70 Hybrid deposit threshold (`₹1,500+`), signs Razorpay orders, and rejects replayed or forged signatures. |
| **Auth & Multi-Role RBAC** | `src/context/AuthContext.tsx`, `src/components/AuthModal.tsx`, `src/components/MultiRoleWorkspace.tsx`, `firestore.rules` | Supports Google/GitHub Firebase Auth and Email/Password or 6-digit OTP sessions (`/api/auth/*`). Streams live Firestore snapshots for `users`, `orders`, `products`, `storePolicies`, and `corporateQuotes` filtered strictly by role (`CUSTOMER`, `SELLER`, `ADMIN`). |
| **Automated Saturday Offers & Alerts** | `src/domain/saturdayOffers.ts`, `src/components/OfferLandingPage.tsx`, `src/components/NotificationCenter.tsx` | Calculates IST Saturday windows, live countdown timers, rotating weekly themes, and `SAT15` (15% off, min ₹999, max ₹500). Syncs across the top banner, Offers tab, Cart checkout, and email alert subscriptions (`/api/notifications/subscribe`). |
| **AI Concierge & Artisan Map** | `src/components/GeminiConciergeDrawer.tsx`, `src/components/ArtisanMapView.tsx`, `server.ts` | `GeminiConciergeDrawer` posts conversation history + current bag summary to `/api/chat` (server injects live catalog & store policies). `ArtisanMapView` fetches the browser-scoped key from `/api/maps/config` and studio craft guides from `/api/maps/grounding`. |
| **CI/CD & Production Safety** | `.github/workflows/*`, `Dockerfile`, `src/domain/productionConfig.ts` | Validates secret hygiene, TypeScript, Firestore rules, and all 19 unit tests before deploying static assets to GitHub Pages (`pages.yml`) and full-stack containers + Firestore rules to Google Cloud Run (`deploy.yml`). |

---

## 3. Project Structure & File Map

```text
.
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                     # PR & push checks: secret hygiene, tsc, rules lint, 19 tests, client+server build
│   │   ├── pages.yml                  # Automatic static storefront deployment to GitHub Pages
│   │   └── deploy.yml                 # Production container deploy to Cloud Run + Firestore rules deploy
│   ├── dependabot.yml                 # Weekly npm & GitHub Actions dependency updates
│   └── pull_request_template.md       # Production verification PR checklist
├── docs/
│   ├── GITHUB_DEPLOYMENT.md           # Step-by-step GitHub push, secrets & Cloud Run runbook
│   ├── system-design.md               # High-level architecture specification
│   └── decisions/                     # Architecture Decision Records (ADRs 001–005)
├── src/
│   ├── assets/images/                 # 21 unique studio photographs (1 hero + 20 product SKUs)
│   ├── components/
│   │   ├── BoutiqueStorefront.tsx     # Hero, PIN checker, 20-SKU filterable grid, studio provenance, testimonials
│   │   ├── ProductDetailModal.tsx     # Variant selector, engraving/gift-note form, magic-byte photo upload
│   │   ├── GiftBox3DStudio.tsx        # Interactive Three.js 3D keepsake box customizer
│   │   ├── CartDrawer.tsx             # Mixed-cart ETA (Consolidated vs Split), SAT15 discount, payment mode selector
│   │   ├── PaymentGatewayModal.tsx    # GPay, PhonePe, Paytm, UPI ID, Cards, NetBanking & Razorpay modal
│   │   ├── PincodeChecker.tsx         # 6-digit Indian PIN code delivery date widget
│   │   ├── MultiRoleWorkspace.tsx     # Customer Orders, Seller Studio (SKU publishing/fulfillment) & Admin Governance
│   │   ├── AuthModal.tsx              # Google, GitHub, Email/Password & 6-digit OTP sign-in
│   │   ├── OfferLandingPage.tsx       # Automated Saturday IST 15% OFF drop & rotating 4-week calendar
│   │   ├── NotificationCenter.tsx     # In-app unread alerts & email subscription manager
│   │   ├── BlogPage.tsx               # 10 shoppable craft & gifting editorial stories
│   │   ├── CorporateGiftingPage.tsx   # 25–500+ wedding/corporate bulk quote builder (writes to Firestore)
│   │   ├── ArtisanMapView.tsx         # Interactive Google Map of 5 Indian artisan studios + grounding guide
│   │   ├── GeminiConciergeDrawer.tsx  # Floating AI Gift Helper connected to /api/chat
│   │   ├── DocumentationPage.tsx      # In-app technical architecture & database guide
│   │   ├── HandDrawnArt.tsx           # Brand accents & editorial vector motifs
│   │   └── ErrorBoundary.tsx          # Graceful React crash boundary
│   ├── context/AuthContext.tsx        # Unified Firebase + Credential/OTP auth & Firestore real-time listeners
│   ├── domain/                        # Shared pure business logic + 5 node:test suites (19 tests)
│   │   ├── catalog.ts                 # 20 products, 5 studios, base-path-aware asset resolver
│   │   ├── commerce.ts                # Cart keys, 6-pt box math, ETA engine, image magic-byte check, RBAC helpers
│   │   ├── paymentRails.ts            # UPI VPA & card validation, Indian payment rail metadata
│   │   ├── saturdayOffers.ts          # IST Saturday offer scheduler & discount calculation
│   │   ├── productionConfig.ts        # Outbound HTTPS webhook SSRF guard & readiness probe logic
│   │   ├── blogs.ts                   # 10 editorial articles linked to catalog products
│   │   └── types.ts                   # Shared TypeScript interfaces
│   ├── lib/firebase.ts                # Firebase App, Auth, Google/GitHub providers & Firestore initialization
│   ├── three/giftBoxScene.ts          # Three.js WebGL box geometry, textures, lighting & camera presets
│   ├── App.tsx                        # Main application router, header/footer & state coordination
│   └── index.css                      # Tailwind CSS v4 tokens & light/dark editorial theme
├── server.ts                          # Production-hardened Express API server + static SPA host
├── firestore.rules                    # Default-deny Firestore RBAC security rules
├── firebase-blueprint.json            # Firestore collections & schema documentation
├── firebase-applet-config.json        # Public Firebase web client configuration
├── Dockerfile                         # Multi-stage Node 24 Alpine non-root container with /api/health probe
├── vite.config.ts                     # Vite build with dynamic VITE_BASE_PATH, asset copy, 404.html & .nojekyll
└── package.json                       # Scripts: dev, start, build, lint, lint:rules, test, check
```

---

## 4. Backend API Reference (`server.ts`)

| Endpoint | Method | Connected Component / Consumer | Purpose |
| :--- | :---: | :--- | :--- |
| `/api/health` | `GET` | Docker `HEALTHCHECK` & Cloud Run | Liveness probe (`status`, `timestamp`, cache count). |
| `/api/ready` | `GET` | Ops & Deployment Verification | Readiness probe returning safe boolean status of each integration (never leaks secrets). |
| `/api/logistics/serviceability` | `GET` | `PincodeChecker`, `CartDrawer` | Validates 6-digit Indian PIN code, computes courier/transit days/COD eligibility with in-memory caching (`X-Cache: HIT/MISS`). |
| `/api/uploads/validate-photo` | `POST` | `ProductDetailModal` | Verifies uploaded memory photos via binary magic-byte inspection (blocks spoofed HTML/scripts). |
| `/api/checkout/validate` | `POST` | `CartDrawer` | Authoritative server-side price recalculation, Saturday `SAT15` check, and custom-item COD enforcement. |
| `/api/payments/config` | `GET` | `PaymentGatewayModal` | Reports `live` vs `sandbox` Razorpay mode and supported Indian payment rails. |
| `/api/payments/create-order` | `POST` | `PaymentGatewayModal` | Re-validates cart server-side and creates a Razorpay order (live or sandbox) or COD confirmation. |
| `/api/payments/verify` | `POST` | `PaymentGatewayModal` | Verifies Razorpay HMAC-SHA256 signature in constant time with replay protection. |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/me` | `POST`/`GET` | `AuthModal`, `AuthContext` | Scrypt-hashed credential accounts and HMAC-signed Bearer session tokens. |
| `/api/auth/otp/send`, `/api/auth/otp/verify` | `POST` | `AuthModal`, `AuthContext` | 6-digit Indian mobile/email OTP flow (dispatches via SSRF-validated `OTP_WEBHOOK_URL` or sandbox preview). |
| `/api/offers/saturday` | `GET` | `App`, `OfferLandingPage` | Returns active/upcoming IST Saturday offer schedule (supports `?preview=saturday`). |
| `/api/notifications/subscribe`, `/api/notifications/summary` | `POST`/`GET` | `NotificationCenter` | Subscribes shopper emails for new-product & Saturday drop alerts. |
| `/api/chat` | `POST` | `GeminiConciergeDrawer` | Server-side Gemini Gift Concierge grounded in the 20-product catalog and exact store policies. |
| `/api/maps/config`, `/api/maps/grounding` | `GET`/`POST` | `ArtisanMapView` | Supplies scoped Google Maps key and AI craft-workshop guide for the 5 studio cities. |

---

## 5. Firebase Auth, Firestore Data Model & RBAC

`AuthContext.tsx` connects directly to Cloud Firestore (`ai-studio-maisondepetals-a631dfc3-71ea-42e9-ba31-0f53241bd43a`), governed by default-deny rules in `firestore.rules`:

| Firestore Collection | Purpose | Customer | Approved Seller | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `users/{uid}` | User profiles, roles (`CUSTOMER`/`SELLER`/`ADMIN`), seller approval status | Read/update own safe fields (cannot self-promote role) | Read/update own safe fields | Full read & seller approval/revocation |
| `products/{id}` | Seller-published studio SKUs merged with the 20 base catalog items | Public read | Create/edit own SKUs (`sellerId == uid`) | Full governance |
| `orders/{id}` | Placed orders, customization payloads, payment split & shipment tracking | Create own order (COD blocked if custom); read/cancel own `CONFIRMED` orders | Read & update fulfillment status (`CRAFTING` → `SHIPPED` → `DELIVERED`) for assigned orders | Full visibility & status updates |
| `storePolicies/global` | Global Hybrid 30/70 COD toggle, min thresholds & free-shipping rule | Public read | Public read | Update global policy |
| `corporateQuotes/{id}` | 25–500+ bulk wedding & corporate gifting quote requests | Submit & read own quotes | — | Read & manage all quotes |

---

## 6. GitHub Pages vs. Cloud Run Hosting

Because GitHub Pages serves static files only (no Node.js server), this repository provides **both** deployment workflows so you can choose what fits your stage:

| Capability | GitHub Pages (`pages.yml`) | Full-Stack Cloud Run (`deploy.yml`) |
| :--- | :---: | :---: |
| Storefront, 20 Studio Photos, Light/Dark Mode, Journal, Bulk Quotes | Yes | Yes |
| Interactive Three.js 3D Gift Box Builder | Yes | Yes |
| Firebase Google/GitHub Sign-In & Cloud Firestore Sync | Yes *(add `*.github.io` in Firebase Authorized Domains)* | Yes |
| Google Maps Artisan Finder | Yes *(with `VITE_GOOGLE_MAPS_API_KEY`)* | Yes |
| Express `/api/*` Backend (Live Razorpay HMAC, Gemini Concierge, PIN Cache, OTP/Email API) | Static frontend only *(no Node server)* | **Yes (Full-Stack)** |

---

## 7. Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Create local environment file (never commit .env)
cp .env.example .env

# 3. Start full-stack Express + Vite dev server on http://localhost:3000
npm run dev
```

---

## 8. Deploying to GitHub Pages

The `.github/workflows/pages.yml` workflow automatically builds and publishes the storefront on every push to `main` (and via manual **Run workflow** trigger).

### One-Time GitHub Setup
1. Open your repository on GitHub → **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. *(Optional, for Google Maps)* Add `VITE_GOOGLE_MAPS_API_KEY` under **Settings → Environments → `production` → Environment secrets**.
4. *(For Firebase Login on GitHub Pages)* Open **Firebase Console → Authentication → Settings → Authorized domains** and add `<your-username>.github.io` (e.g. `radhikabapure25.github.io`).

### How GitHub Pages Subpath Routing & Assets Work
- `actions/configure-pages@v5` automatically detects your live base path (`/MAISON-DE-PETALS/` for project pages, or `/` if you attach a custom domain) and passes it as `VITE_BASE_PATH`.
- `vite.config.ts` applies `base: normalizeBasePath(process.env.VITE_BASE_PATH)`, copies all 21 studio images into `dist/src/assets/images/`, generates `dist/404.html` for SPA refreshes, and emits `dist/.nojekyll`.
- `src/domain/catalog.ts` resolves every image through `import.meta.env.BASE_URL`, preventing broken `/src/assets/...` links on subpath URLs.

---

## 9. Deploying Full-Stack to Cloud Run (GitHub Actions)

Add your secrets under **GitHub → Settings → Environments → `production` → Environment secrets**:

| Secret Name | Required? | Purpose |
| :--- | :---: | :--- |
| `GCP_PROJECT_ID` | For Cloud Run / Rules | Google Cloud / Firebase project ID |
| `GCP_SA_KEY` | For Cloud Run / Rules | Service Account JSON key (Cloud Run Admin, Artifact Registry Writer, Service Account User, Firebase Rules Admin) |
| `SESSION_SECRET` | Recommended | 32+ random characters (`openssl rand -hex 32`) for persistent session signing |
| `APP_URL` | Recommended | Public HTTPS storefront URL (e.g. `https://maisondepetals.in`) |
| `GEMINI_API_KEY` | Recommended | Enables server-side `/api/chat` Gift Concierge & Maps studio guide |
| `RAZORPAY_KEY_ID` | For Live Payments | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | For Live Payments | Razorpay Key Secret for server-side order creation & HMAC verification |
| `GOOGLE_MAPS_API_KEY` | Optional | Server-side Google Maps / Places key |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Browser Google Maps key (restrict by HTTP referrer in GCP Console) |
| `OTP_WEBHOOK_URL` | Optional | Public HTTPS webhook for live SMS/Email OTP delivery |
| `EMAIL_WEBHOOK_URL` | Optional | Public HTTPS webhook for New-Product & Saturday Offer emails |
| `OPENROUTER_API_KEY` | Optional | Optional fallback LLM provider for `/api/chat` |

Optional non-secret environment variables under **Settings → Environments → `production` → Environment variables**: `GCP_REGION` (default `asia-south1`) and `GCP_SERVICE_NAME` (default `maison-de-petals`).

See **[`docs/GITHUB_DEPLOYMENT.md`](./docs/GITHUB_DEPLOYMENT.md)** for full step-by-step commands, IAM roles, and local Docker usage.

---

## 10. Testing & Quality Checks

```bash
npm run lint        # TypeScript strict check (tsc --noEmit)
npm run lint:rules  # Firestore security rules audit (eslint firestore.rules)
npm test            # 19 domain unit tests across 5 test suites
npm run build       # Production Vite bundle (dist/ + 404.html + .nojekyll + studio images)
npm run check       # Runs all four checks sequentially
```
