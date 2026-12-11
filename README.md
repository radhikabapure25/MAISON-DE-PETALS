# MAISON DE PETALS — The Art of Handmade

A full-stack handcrafted Indian gifting boutique featuring a **20-product artisan catalog**, interactive **3D Gift Box Builder**, **Pan-India PIN-code delivery ETAs**, **Razorpay multi-option checkout** (GPay, PhonePe, Paytm, UPI, Cards, NetBanking, Hybrid 30% UPI + 70% COD), **Multi-Role Workspaces (Customer, Seller, Admin)**, **10-article Editorial Journal**, **Automated Saturday IST Offers**, **New-Product & Email Notifications**, **Google Maps Artisan Finder**, and **Cloud Firestore + Firebase Auth**.

---

## Quick Start (Local Development)

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Create a local `.env` file**
   ```bash
   cp .env.example .env
   ```
   Fill in any keys you want to test locally (`GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `VITE_GOOGLE_MAPS_API_KEY`, `OTP_WEBHOOK_URL`, `EMAIL_WEBHOOK_URL`). The storefront runs cleanly in sandbox mode even before live payment or webhook keys are configured.
3. **Start the development server (Express + Vite on port 3000)**
   ```bash
   npm run dev
   ```
4. **Run the full verification suite**
   ```bash
   npm run check
   ```
   This runs TypeScript type-checking (`npm run lint`), Firestore security rules linting (`npm run lint:rules`), all 5 domain unit test suites (`npm test`), and the production Vite build (`npm run build`).

---

## GitHub Actions & Production Deployment

This repository is pre-configured with:
- **`.github/workflows/ci.yml`** — Runs on every push and pull request to `main` (secret hygiene check, TypeScript check, Firestore rules lint, domain unit tests, client & server production bundle checks).
- **`.github/workflows/deploy.yml`** — Deploys the multi-stage **`Dockerfile`** to Google Cloud Run and publishes **`firestore.rules`** using secrets stored in the **`production`** GitHub Environment.
- **`.github/dependabot.yml`** & **`.github/pull_request_template.md`** — Automated weekly dependency updates and PR checklist.

### Where to Add Secrets in GitHub

In your GitHub repository, go to:
**Settings → Environments → New environment → `production` → Environment secrets**

| Secret Name | Required? | Purpose |
| :--- | :---: | :--- |
| `GCP_PROJECT_ID` | For Auto-Deploy | Google Cloud / Firebase project ID (e.g. `gen-lang-client-0895712768`) |
| `GCP_SA_KEY` | For Auto-Deploy | JSON key of a GCP Service Account with Cloud Run Admin, Artifact Registry Writer, Service Account User, and Firebase Rules Admin roles |
| `APP_URL` | Recommended | Live HTTPS URL of your deployed storefront (e.g. `https://maisondepetals.in`) |
| `SESSION_SECRET` | Recommended | 32+ random characters used to sign session tokens across restarts |
| `GEMINI_API_KEY` | Recommended | Enables the live AI Gift Concierge (`/api/chat`) |
| `RAZORPAY_KEY_ID` | For Live Payments | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | For Live Payments | Razorpay Key Secret for server-side order creation & HMAC signature verification |
| `GOOGLE_MAPS_API_KEY` | Optional | Server-side Google Maps / Places key |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Browser-side Google Maps key (restrict by HTTP referrer in Google Cloud Console) |
| `OTP_WEBHOOK_URL` | Optional | Public HTTPS webhook for live SMS/Email OTP delivery |
| `EMAIL_WEBHOOK_URL` | Optional | Public HTTPS webhook for New-Product & Saturday Offer emails |
| `OPENROUTER_API_KEY` | Optional | Fallback LLM provider for `/api/chat` |

Optional **Environment variables** (non-secret, under **Settings → Environments → `production` → Environment variables**):
- `GCP_REGION` (defaults to `asia-south1`)
- `GCP_SERVICE_NAME` (defaults to `maison-de-petals`)

See **[`docs/GITHUB_DEPLOYMENT.md`](./docs/GITHUB_DEPLOYMENT.md)** for the full step-by-step push, secret generation, and Cloud Run setup guide.

---

## Architecture & Health Endpoints

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Three.js (`GiftBox3DStudio`), Lucide icons, Light & Dark modes.
- **Backend**: Express (`server.ts`) with reverse-proxy trust, strict security headers, Zod schema validation, server-side catalog pricing, Razorpay HMAC-SHA256 verification, replay protection, outbound HTTPS webhook host validation, immutable `/assets` caching, and graceful `SIGTERM`/`SIGINT` shutdown.
- **Operational Probes**:
  - `GET /api/health` — Liveness probe (`{ status: "ok", timestamp }`).
  - `GET /api/ready` — Readiness probe returning safe boolean status of configured integrations (never exposes secret values).
- **Database & Auth**: Firebase Auth (Google Sign-In) + Cloud Firestore with default-deny `firestore.rules` + credential/OTP authentication.
