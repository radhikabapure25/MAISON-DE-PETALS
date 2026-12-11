# Handicraft — Indian Handcrafted Gifting Marketplace

A full-stack handmade Indian gifting web application featuring a **20-product studio catalog** (100% unique real-world studio photography across all 5 categories), an interactive **3D Gift Box Builder**, **Pan-India PIN-code delivery ETAs**, **Razorpay multi-option checkout** (GPay, PhonePe, Paytm, UPI, Cards, NetBanking, Hybrid 30% UPI + 70% COD), **Multi-Role Workspaces (Customer, Seller, Admin)**, a **10-article Editorial Journal**, **Automated Saturday IST Offers**, **New-Product & Email Notifications**, **Google Maps Artisan Finder**, and **Interactive Technical Documentation**.

---

## Quick Start (Local Setup)

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in optional keys (`GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GOOGLE_MAPS_API_KEY`, `EMAIL_WEBHOOK_URL`, `OTP_WEBHOOK_URL`). The app runs cleanly in sandbox/preview mode even before external keys are added.
3. **Start the development server (Express + Vite on port 3000)**
   ```bash
   npm run dev
   ```
4. **Run Type-Check, Production Build & Unit Tests**
   ```bash
   npm run lint
   npm run build
   npx tsx --test src/domain/commerce.test.ts src/domain/paymentRails.test.ts src/domain/saturdayOffers.test.ts src/domain/rbacPermissions.test.ts
   ```

---

## Architecture Highlights

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Three.js (`GiftBox3DStudio`), Lucide icons, Light & Dark mode.
- **Backend**: Express (`server.ts`) with Zod validation, server-side catalog price verification, Razorpay Orders API + HMAC-SHA256 signature verification, replay protection, IST Saturday offer engine, and notification subscriptions.
- **Database & Auth**:
  - **Currently Live**: Firebase Auth (Google Sign-In) + Cloud Firestore with hardened default-deny `firestore.rules` + credential/6-digit OTP login.
  - **Recommended Production Upgrade**: **Supabase (PostgreSQL + Drizzle ORM + RLS)** for relational GST invoicing, ACID inventory locks, and `pg_cron` scheduled offers, paired with **Upstash Redis** for 6-hour Shiprocket PIN-code ETA caching (see `/docs/decisions/` and the in-app **Docs** tab).
- **Multi-Role RBAC**:
  - **Customer**: Browse, build 3D boxes, order, track/cancel own `CONFIRMED` orders, apply to become a Seller.
  - **Seller (Approved)**: Publish SKUs to Firestore, manage assigned fulfillment statuses (`CRAFTING`, `SHIPPED`, `DELIVERED`).
  - **Admin**: Govern global Hybrid 30/70 COD payment policy, approve/revoke Sellers, manage Corporate Bulk Quotes.

---

## Pre-Zip & Submission Checklist

Before zipping this repository for download or submission:
1. **Exclude generated & heavy folders**: `node_modules/`, `dist/`, `.playwright-cli/`, and `.aistudio/` (reduces archive size from ~460 MB to ~15 MB).
2. **Confirm zero secrets are packaged**: Ensure `.env` and any downloaded key CSVs are NOT included—only `.env.example` should be zipped.
3. **Include documentation**: Keep `README.md`, `/docs/decisions/` (5 ADRs), `/docs/system-design.md`, `firebase-blueprint.json`, `firestore.rules`, and `security_spec.md`.
4. **Verify green checks**: Run `npm run lint`, `npm run build`, and all domain `node:test` suites.
