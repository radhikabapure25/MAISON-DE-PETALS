# Security Summary

This audit reviewed the Handicraft storefront, checkout and payment APIs, authentication flows, Firestore security rules, and customer-facing pages from four independent perspectives (Security & Fraud, Commerce & Payments, UX & Conversion, and Platform Reliability). All high-impact findings were fixed and verified against the running application.

### Reviewed Files
- `server.ts` (checkout validation, Razorpay/UPI payment APIs, OTP verification, AI Gift Helper, Maps grounding, rate limiting)
- `firestore.rules` (order access control, seller status updates, admin policy permissions)
- `src/context/AuthContext.tsx` (order persistence, role checks, authentication)
- `src/domain/commerce.ts` & `src/domain/commerce.test.ts` (cart keys, shipping/COD rules, payment eligibility)
- `src/components/GiftBox3DStudio.tsx`, `src/components/CartDrawer.tsx`, `src/components/PaymentGatewayModal.tsx`, `src/components/AuthModal.tsx`, `src/components/ProductDetailModal.tsx`, `src/components/NotificationCenter.tsx`, `src/components/ArtisanMapView.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/GeminiConciergeDrawer.tsx`, `src/components/BoutiqueStorefront.tsx`, `src/components/CorporateGiftingPage.tsx`, `src/App.tsx`, `index.html`, `metadata.json`

### Issues Resolved

| Area | Issue Found | Fix Applied |
| :--- | :--- | :--- |
| Server Checkout Pricing | Clients could pass custom shipping thresholds or deposit percentages in checkout requests to waive shipping or lower the 30% upfront deposit. | Server now enforces canonical store policy thresholds (`₹1,499` free shipping, `₹1,500` hybrid minimum, `30%` upfront deposit) and ignores client overrides. |
| Unknown Product Pricing | Unrecognized product IDs fell back to client-supplied prices and weights. | Server now rejects unknown product IDs (`400 INVALID_SKU`) and validates only catalog items or bounded custom studio items. |
| Live Saturday Discount Bypass | Passing a preview flag could trigger the 15% Saturday discount on non-Saturdays even when live Razorpay keys were configured. | Preview override is now strictly disabled whenever live Razorpay credentials are active; real IST Saturday calendar checks apply. |
| Order Status Self-Update | Customers' own user IDs were added to `sellerIds` on order creation, and Firestore rules allowed any listed seller ID to advance fulfillment status without checking seller approval or excluding the buyer. | Stopped adding the buyer's ID to `sellerIds` in `AuthContext.tsx` and tightened `firestore.rules` so only an approved seller who is not the order's buyer can update order status. |
| UPI ID Validation Gap | Selecting the `UPI_ID` payment option without sending a UPI address bypassed format validation. | Server now requires a non-empty valid UPI ID whenever `paymentRail` is `UPI_ID`. |
| Unbounded Memory & API Abuse | Billable AI/Maps routes and checkout/OTP verification endpoints lacked rate limits, and in-memory maps could grow indefinitely. | Added per-IP rate limiting across `/api/auth/otp/verify`, `/api/checkout/validate`, `/api/payments/verify`, `/api/chat`, and `/api/maps/grounding`, plus automatic expiration and size caps on in-memory caches. |
| External Map Links | External URLs returned from Maps responses were rendered directly in anchor tags. | Added an `https://` protocol guard before rendering external map links. |
| 3D Gift Box Price Mismatch | The 3D Gift Box Studio added a ₹249 keepsake box fee to its display total that did not appear in the Cart Bag. | Made the rigid keepsake box complimentary (`₹0`) so the 3D Studio total matches the Cart Bag and payment gateway to the exact rupee, and included box shape/art/title in the cart item hash so distinct boxes never merge. |
| Shopper-Facing Technical Leaks & Inconsistencies | Payment modal displayed environment variable instructions; ErrorBoundary could print raw JSON errors; storefront stated "5 Studios" instead of 4; corporate page had a placeholder phone number and conflicting volume metric. | Replaced developer messages with shopper-friendly copy, sanitized ErrorBoundary output, aligned studio count to 4 Indian studios, replaced the placeholder WhatsApp number with an in-page quote form action, and persisted bag & read notifications in `localStorage`. |

### Safeguards Verified

| Safeguard | Verification Status |
| :--- | :--- |
| No live secrets committed in workspace (`.env` absent; Razorpay CSV removed from `public/`) | Verified |
| Razorpay live payment signatures verified with timing-safe HMAC-SHA256 | Verified |
| Custom & personalized orders enforce prepaid or 30/70 split payment server-side | Verified |
| Photo uploads validated by magic bytes (PNG/JPEG/WebP) and size cap | Verified |
| Firestore security rules pass lint validation and deploy cleanly | Verified |
| Keyboard (`Escape`) and backdrop dismissal on modals, drawers, and popovers | Verified |

---

## PoC Verification

Each high-severity server and database issue was reproduced against the local API and verified blocked after patching:

1. **Checkout Policy Tampering Blocked**
   - *Attempt*: `POST /api/checkout/validate` with a ₹649 ready-to-ship mug, spoofed `unitPriceInr: 1`, and tampered `policy: { freeShippingThresholdInr: 0, hybridDepositPercent: 1 }`.
   - *Result*: Server ignored both client price and client thresholds, recomputing canonical `subtotalInr: 649` and `shipping: 89` (`grandTotalInr: 738`).
2. **Unknown SKU Price Spoofing Blocked**
   - *Attempt*: `POST /api/checkout/validate` with `productId: "sku-fake-hacked"`, `unitPriceInr: 1`.
   - *Result*: Rejected with HTTP `400` and code `INVALID_SKU`.
3. **Live-Mode Saturday Preview Bypass Blocked**
   - *Attempt*: `POST /api/checkout/validate` on a weekday with `saturdayPreview: true` while live Razorpay keys are configured.
   - *Result*: Server ignored the preview flag and returned `saturdayDiscountInr: 0` (`grandTotalInr: 1899`).
4. **Payment Verification & Empty UPI ID Blocked**
   - *Attempt*: `POST /api/payments/verify` with `paymentRail: "UPI_ID"` and missing `upiId` / signature fields.
   - *Result*: Rejected with HTTP `400`.
5. **Customer Self-Promotion to Seller Blocked**
   - *Before*: `saveOrderToFirestore` appended `user.uid` into `sellerIds`, and `firestore.rules` checked only `request.auth.uid in existing().sellerIds`.
   - *After*: `sellerIds` contains only actual product seller IDs, and `firestore.rules` requires `isApprovedSeller() && existing().customerId != request.auth.uid && request.auth.uid in existing().sellerIds`.
6. **3D Gift Box Price, Reload Persistence & Escape Dismissal Verified**
   - *Browser Check*: Opened 3D Gift Box Studio, added the default 3-item keepsake box (`₹2,347`) to bag, confirmed Cart Bag subtotal and total matched `₹2,347` identically, pressed `Escape` to close the drawer, reloaded the page, and verified `Bag (3)` persisted with 0 console errors.

---

## LLM Council Multi-Perspective Audit

To eliminate single-perspective blind spots, the application was audited across four independent specialist seats and synthesized into final actions:

### Seat 1 — Security & Fraud Engineer (Adversarial)
- **Flagged**: Client-trusted policy overrides in `evaluateAuthoritativeCheckout`, unknown SKU price fallback, live-mode Saturday preview discount bypass, customer UID injection into `sellerIds`, missing `UPI_ID` check, unthrottled AI/Maps/OTP-verify endpoints, external map link scheme validation.
- **Outcome**: All 7 items fixed and verified.

### Seat 2 — Commerce & Payment Systems Architect
- **Flagged**: Silent ₹249 discrepancy between Gift Box 3D Studio total and Cart Bag total; 3D gift box metadata (`boxShape`, `boxArt`, `boxTitle`, `boxSubtitle`) missing from `computeCompositeCartKey` causing two distinct custom boxes to collide; Saturday discount metadata missing from `/api/payments/create-order` response.
- **Outcome**: All 3 items fixed and covered by unit tests.

### Seat 3 — UX, Accessibility & Conversion Specialist
- **Flagged**: Cart items and notification read state lost on page reload; missing `Escape`/backdrop close on modals and drawers; developer environment-variable message shown to shoppers in PaymentGatewayModal and ArtisanMapView; internal "RTO protection" jargon in storefront/meta copy; factual mismatches ("5 Studios" vs 4 studios, conflicting "18,400+ bulk boxes" stat, placeholder WhatsApp link `919800000000`).
- **Outcome**: All items fixed and verified in desktop browser.

### Seat 4 — Platform Reliability & Data Integrity Auditor
- **Flagged**: Unbounded in-memory Maps (`pendingOtps`, `pendingGatewayOrders`, `etaCache`, `rateLimitBuckets`) risked memory growth under traffic; `ErrorBoundary` printed raw Firestore JSON errors without dark mode; `bun audit` reported a transitive advisory in `@grpc/grpc-js@1.9.16` pulled in via `firebase` (Node-side gRPC dependency not executed in the Vite browser bundle).
- **Outcome**: Added automatic TTL pruning + max entry caps on all server Maps; sanitized `ErrorBoundary` with dark mode; documented `@grpc/grpc-js` as a non-reachable browser transitive dependency to monitor when upgrading `firebase`.
