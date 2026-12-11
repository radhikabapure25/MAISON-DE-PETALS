# ADR-005: Shiprocket Integration (via Logistics Adapter) for Pan-India Serviceability & Split Shipments

- **Status:** Accepted (Phase 1 — Layer 2)
- **Date:** 2026-11-29
- **Owners:** Handicraft Architecture & Engineering
- **Related Gates:** Gate 03 (Strict Schema Validation), Gate 04 (Idempotent Webhooks), Gate 06 (Mixed-Cart E2E), Gate 09 (Security Checks #7, #33 & SSRF Prevention)

## Context

Handicraft ships fragile, time-sensitive handcrafted gifts across India (bouquets, crochet keepsakes, ceramic mugs, custom birthday hampers) from verified `SELLER` studios (each with a configured pickup pin code, or Handicraft's central consolidation hub for Custom Gift Boxes) across two fulfillment profiles:
- **`READY_TO_SHIP`** (e.g., stock mugs, soy candles: `craftingLeadDays = 1`)
- **`MADE_TO_ORDER`** (e.g., custom satin bouquets, engraved hampers: `craftingLeadDays = 4–6`)

Buyers need accurate pin-code delivery windows directly on the PDP, Gift Box Builder, and Cart — including support for **Mixed Carts** (default **Consolidated Delivery** using `max(craftingLeadDays) + transitDays`, or opt-in **Split Shipment** with dual shipping charges and two distinct dates) — alongside strict **RTO protection** blocking COD on personalized items and custom gift boxes.

## Decision

Integrate **Shiprocket** as Handicraft's primary multi-courier pan-India logistics aggregator, strictly encapsulated behind a provider-agnostic **Logistics Adapter Interface (`/src/services/logistics/provider.ts`)** so direct carriers (such as Delhivery Direct) can be added later without modifying checkout or order services.

## Why This Choice Fits Handicraft's Goals

### Security Alignment
- **Server-Side Proxy & SSRF Protection:** Buyers submit only a strictly validated 6-digit Indian pin code (`^[1-9][0-9]{5}$`) and cart reference; the server calls hardcoded Shiprocket HTTPS endpoints using server-only credentials. No Shiprocket tokens or arbitrary URLs ever cross the client boundary.
- **Authoritative COD & RTO Intersection (Security Checks #7 & #33):** Pin-code COD availability returned by Shiprocket is **never** sufficient on its own. The backend enforces:
  ```text
  finalCodEligible =
    shiprocketPin.codAvailable
    && !cart.items.some(item => item.isCustomizable || item.giftBoxGroupId !== null)
  ```
  Even if a buyer's pin code supports COD and a tampered request forces `paymentMethod: "COD"`, the order-creation service rejects it with `400 Bad Request` (or restricts high-ticket hampers `> ₹1,500` to the configured **30% UPI prepaid deposit + 70% COD** hybrid ledger if enabled).
- **Tamper-Proof Shipping Fees:** Consolidated and Split Shipment shipping charges are computed exclusively from server-side SKU weight slabs and Shiprocket rate tables — never accepted from client checkout payloads.
- **Verified Tracking Webhooks:** Inbound Shiprocket tracking webhooks validate the shared secret header, deduplicate event IDs, and enqueue asynchronous jobs (Inngest / Trigger.dev) to dispatch Resend email and WhatsApp notifications safely outside the HTTP request path.

### Performance Alignment
- **Pan-India Reach & Multi-Courier Failover (24,000+ Pin Codes):** Aggregating Blue Dart, Delhivery, Xpressbees, and DTDC through a single integration lets Handicraft route fragile gift hampers via faster air-express couriers while falling back automatically when a single carrier faces regional delays or weather embargoes.
- **Cache-Accelerated Deterministic ETA Calculation:** Paired with Upstash Redis (ADR-004), Shiprocket serviceability responses are cached per `(originPincode, destPincode, weightSlab)` for 6 hours. The server overlays crafting lead times deterministically:
  - **Consolidated:** `Today + max(craftingLeadDays) + courierTransitDays`
  - **Split Shipment:** Two independent shipment quotes and ETAs (`Ready-to-Ship` slab + `Made-to-Order` slab) computed in parallel.
- **Bounded Latency & Graceful Degradation:** Outbound Shiprocket API calls enforce a strict **2.5s timeout**. If Shiprocket experiences transient latency or downtime, the Logistics Adapter serves regional fallback transit bands (flagged as estimated) so PDP browsing and checkout remain responsive.

## Alternatives Considered

| Option | Why Not Chosen |
| :--- | :--- |
| **Delhivery Direct** | Competitive per-parcel rates at high volume, but exposes Handicraft to single-carrier blackouts and slower Tier-2/3 air-express coverage for fragile gifting. Can be plugged into `/src/services/logistics/` later as a secondary provider once monthly volume justifies direct contracts. |
| **Static Flat-Rate Delivery Table** | Cannot verify real-time Indian pin-code serviceability or pin-code COD restrictions, leading to high RTO rates and missed birthday/anniversary delivery promises. |

## Consequences & Guardrails

- **Positive:** Immediate pan-India coverage, automated courier selection for low RTO, accurate mixed-cart Consolidated/Split ETAs, and future-proof adapter decoupling.
- **Trade-offs:** Shiprocket authentication tokens expire periodically (240h) and require server-side refresh orchestration; aggregator margins are slightly higher than negotiated direct-carrier contracts at scale.
- **Enforcement:** Pin-code validation enforced via Zod regex; unit tests verify Consolidated vs. Split ETA math and COD rejection on customized carts; Shiprocket token stored exclusively server-side (never logged or exposed to clients).
