# GitHub & Production Deployment Guide

This guide walks you through pushing **Maison de Petals** to GitHub, configuring your **`production`** GitHub Environment secrets, and deploying automatically via GitHub Actions.

---

## 1. Push the Project to a New GitHub Repository

1. Create an empty repository on GitHub (for example, `maison-de-petals`) **without** initializing a README or `.gitignore`.
2. From the project root on your local machine, run:

```bash
git init -b main
git add .
git commit -m "feat: initial production-ready Maison de Petals release"
git remote add origin https://github.com/<your-username>/maison-de-petals.git
git push -u origin main
```

> **Note:** `.gitignore` automatically excludes `.env`, `.env.*`, `*.pem`, `*.key`, `service-account*.json`, `node_modules/`, `dist/`, and local scratch artifacts. Never force-add `.env` files.

---

## 1B. Enable Automatic GitHub Pages Deployment

The workflow `.github/workflows/pages.yml` builds and publishes the static storefront to GitHub Pages on every push to `main`:

1. Go to **Settings → Pages** in your GitHub repository.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or trigger **Actions → Deploy to GitHub Pages → Run workflow**).
4. `actions/configure-pages@v5` automatically passes your repository subpath (`/MAISON-DE-PETALS/`) as `VITE_BASE_PATH` so all 21 studio photos and SPA routes (`404.html` + `.nojekyll`) resolve with zero broken images.
5. For Google/GitHub Firebase Sign-In on GitHub Pages, add `<your-username>.github.io` under **Firebase Console → Authentication → Settings → Authorized domains**.

---

## 2. Create the `production` Environment in GitHub

The deployment workflow (`.github/workflows/deploy.yml`) reads secrets exclusively from the **`production`** environment:

1. Open your repository on GitHub.
2. Go to **Settings → Environments**.
3. Click **New environment**, name it exactly **`production`**, and click **Configure environment**.
4. *(Recommended)* Enable **Required reviewers** (add yourself) and restrict **Deployment branches** to `main`.

---

## 3. Add Environment Secrets

Inside **Settings → Environments → `production` → Environment secrets**, click **Add environment secret** for each key below.

### Core App & Security Secrets

| Secret Name | How to Generate / Obtain | Notes |
| :--- | :--- | :--- |
| `SESSION_SECRET` | Run `openssl rand -hex 32` | Keeps credential/OTP sessions signed consistently across container restarts. |
| `APP_URL` | Your live HTTPS URL (e.g. `https://maisondepetals.in`) | Used in links and callbacks. |
| `GEMINI_API_KEY` | [Google AI Studio API Keys](https://aistudio.google.com/apikey) | Powers the server-side `/api/chat` Gift Concierge. |

### Payments (Razorpay)

| Secret Name | How to Obtain | Notes |
| :--- | :--- | :--- |
| `RAZORPAY_KEY_ID` | Razorpay Dashboard → Account & Settings → API Keys | Starts with `rzp_test_` (sandbox) or `rzp_live_` (production). |
| `RAZORPAY_KEY_SECRET` | Razorpay Dashboard → API Keys | Kept strictly server-side for order creation & HMAC signature verification. |

### Google Maps & Webhooks (Optional)

| Secret Name | How to Obtain | Notes |
| :--- | :--- | :--- |
| `GOOGLE_MAPS_API_KEY` | Google Cloud Console → APIs & Services → Credentials | Server-side Maps/Places key. |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Cloud Console → Credentials | Embedded in the frontend bundle at build time; restrict by **HTTP referrer** (`https://your-domain/*`). |
| `OTP_WEBHOOK_URL` | Your HTTPS webhook endpoint (MSG91 / Twilio / Resend relay) | Must be a public `https://` URL (private/localhost targets are blocked by server validation). |
| `EMAIL_WEBHOOK_URL` | Your HTTPS webhook endpoint (Resend / Postmark / SendGrid relay) | Must be a public `https://` URL. |
| `OPENROUTER_API_KEY` | [OpenRouter Keys](https://openrouter.ai/keys) | Optional fallback if `GEMINI_API_KEY` is unavailable. |

### Automated Cloud Run & Firestore Rules Deployment

If you skip these two secrets initially, GitHub Actions will still run all CI checks cleanly and simply skip the Cloud Run & Firestore deployment jobs until you add them.

| Secret Name | How to Obtain |
| :--- | :--- |
| `GCP_PROJECT_ID` | Your Google Cloud / Firebase Project ID (e.g. `gen-lang-client-0895712768`). |
| `GCP_SA_KEY` | Full JSON contents of a Google Cloud Service Account key with the roles below. |

**1. Enable required GCP APIs (run once in Cloud Shell as Project Owner):**

```bash
export GCP_PROJECT_ID="<your-gcp-project-id>"
gcloud services enable \
  artifactregistry.googleapis.com \
  run.googleapis.com \
  firestore.googleapis.com \
  firebaserules.googleapis.com \
  firebase.googleapis.com \
  --project="$GCP_PROJECT_ID"
```

**2. Grant minimum IAM roles to your deploy service account (`github-deploy`):**

```bash
export SA_EMAIL="github-deploy@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
for ROLE in \
  roles/run.admin \
  roles/artifactregistry.admin \
  roles/iam.serviceAccountUser \
  roles/firebaserules.admin \
  roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="$ROLE"
done
```

> **Least-privilege alternative for Artifact Registry:** If you prefer `roles/artifactregistry.writer` instead of `roles/artifactregistry.admin`, create the repository once beforehand with `gcloud artifacts repositories create maison-de-petals --project="$GCP_PROJECT_ID" --location=asia-south1 --repository-format=docker`.

### Optional Non-Secret Environment Variables

Under **Settings → Environments → `production` → Environment variables**, you may optionally set:
- `ENABLE_CLOUD_RUN` — Set to `true` only if your GCP project has billing enabled and you want automated Cloud Run deploys (default: `false`, so **GitHub Pages + Firestore Security Rules** deploy completely free with no billing account required)
- `GCP_REGION` — Cloud Run & Artifact Registry region (default: `asia-south1`)
- `GCP_SERVICE_NAME` — Cloud Run service name (default: `maison-de-petals`)
- `FIRESTORE_DATABASE_ID` — Named Firestore database ID override (defaults to `firebase.json` → `ai-studio-maisondepetals-a631dfc3-71ea-42e9-ba31-0f53241bd43a`)
- `FIREBASE_PROJECT_ID` *(Secret)* — Optional if your Firebase project differs from `GCP_PROJECT_ID`

---

## 4. Verify Production Deployment

After pushing to `main` (or triggering **Actions → Deploy Production → Run workflow**):

1. Open your deployed URL and verify `GET /api/health` returns `{"status":"ok", ...}`.
2. Open `GET /api/ready` to confirm which integrations are active (`geminiConcierge`, `razorpayLive`, `googleMaps`, `otpWebhook`, `emailWebhook`, `persistentSessionSecret`). This endpoint only exposes safe booleans—never secret values.
3. In Firebase Console → **Authentication → Settings → Authorized domains**, add your custom production domain (and Cloud Run `*.run.app` domain) so Google Sign-In works in production.

---

## 5. Run with Docker Locally

```bash
docker build -t maison-de-petals .
docker run --rm -p 3000:3000 --env-file .env maison-de-petals
```
