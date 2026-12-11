# ADR-004: Upstash Redis for Tiered Rate Limiting & Logistics ETA Caching

- **Status:** Accepted (Phase 1 — Layer 2)
- **Date:** 2026-11-29
- **Owners:** Handicraft Architecture & Engineering
- **Related Gates:** Gate 10 (Auth Brute-Force `429`), Gate 11 (Zero PII in Shared Cache), Gate 14 (k6 Peak Load Test)

## Context

Handicraft exposes several latency-sensitive and abuse-prone public endpoints:
- **Pin-Code Delivery ETA Lookups** invoked on every Product Detail Page, Gift Box Builder, and Cart view — backed by external Shiprocket serviceability APIs that impose rate limits and ~400–800ms network latency.
- **Authentication & OTP Endpoints** vulnerable to brute-force login attempts and SMS/email OTP pumping.
- **Custom Hamper Photo Upload Presigning** vulnerable to storage exhaustion or bandwidth abuse.
- **Festival Traffic Spikes** (Diwali, Raksha Bandhan, Valentine's Day, Mother's Day) where serverless instances scale horizontally, making single-instance in-memory caches or rate limiters ineffective.

## Decision

Adopt **Upstash Redis** (serverless HTTP/REST Redis provisioned in the closest Indian/Asia region) paired with `@upstash/ratelimit` for:
1. **Tiered Sliding-Window Rate Limiting** at the Next.js API/middleware boundary.
2. **Short-TTL Logistics Serviceability Caching** keyed strictly by `(originPincode, destPincode, weightSlab)`.
3. **Short-TTL Idempotency Locks** to absorb duplicate burst webhook deliveries before touching PostgreSQL.

## Why This Choice Fits Handicraft's Goals

### Security Alignment
- **Tiered Abuse & Brute-Force Defense (Gate 10):** Enforces strict, distributed per-IP and per-identifier rate limits returning `429 Too Many Requests` with `Retry-After`:
  - **Auth / OTP Tier:** `5 requests / 15 min` per IP + identifier (blocks brute-force and OTP SMS pumping).
  - **Photo Upload Presign Tier:** `10 requests / 10 min` per session/IP (prevents R2 upload flooding).
  - **Checkout Creation Tier:** `15 requests / 5 min` per user/IP (mitigates card-testing and inventory-hold abuse).
  - **Pin-Code ETA Tier:** `30 requests / 1 min` per IP (protects Shiprocket API quota from scrapers).
- **Zero User PII in Shared Cache (Gate 11):** Redis is architecturally restricted to **non-PII operational keys**:
  - Allowed: `eta:{origin}:{dest}:{weightSlab}`, `rl:{tier}:{hashedKey}`, `wh:lock:{provider}:{eventId}`, `shiprocket:token` (encrypted/short-lived).
  - Prohibited: customer addresses, phone numbers, cart contents, order details, session tokens, or private R2 photo signed URLs.
- **Consistent Distributed Enforcement:** Because serverless Next.js functions scale across isolated containers, centralized Redis state prevents attackers from bypassing per-container memory counters.

### Performance Alignment
- **90%+ Upstream API Offload & Sub-25ms Pin-Code Checks:** Indian e-commerce demand clusters heavily around metro/Tier-1/Tier-2 pin codes. Caching Shiprocket responses by `(originPincode, destPincode, weightSlab)` with a **6-hour TTL** turns repeated PDP/Cart pin-code lookups from ~500ms external HTTP calls into `<25ms` Redis hits, preventing Shiprocket throttling during ad-driven traffic surges.
- **Serverless-Native HTTP Transport:** Upstash communicates over HTTPS/REST rather than long-lived TCP sockets, avoiding connection-pool exhaustion during k6 peak-load tests and festival spikes (Gate 14).
- **Database Protection:** Absorbing pin-code lookups, rate-limit checks, and duplicate webhook bursts at the Redis layer preserves PostgreSQL connection capacity exclusively for checkout, payment reconciliation, and order writes.

## Alternatives Considered

| Option | Why Not Chosen |
| :--- | :--- |
| **In-Memory Node.js LRU / Map** | State is lost on cold starts and unshared across horizontal instances — easily bypassed by attackers and yields poor pin-code cache hit ratios. |
| **Self-Hosted Redis (VM / Docker)** | Introduces operational overhead (failover, TLS, patching, persistent TCP pooling from serverless functions) that violates lean Phase 1–3 focus. |
| **PostgreSQL Table for Rate Limiting & ETA Cache** | Adds write amplification and lock contention to the primary transactional database during peak sales, risking checkout degradation. |

## Consequences & Guardrails

- **Positive:** Sub-25ms pin-code UX, airtight distributed `429` defense, zero TCP connection bottlenecks, and minimal operational overhead.
- **Trade-offs:** Adds an external network dependency; must define explicit degradation behavior if Upstash is momentarily unreachable.
- **Failure Policy & Verification:**
  - **ETA Cache:** Fail-open to direct Shiprocket lookup (with 2.5s timeout) so checkout never breaks.
  - **Auth / OTP Rate Limiter:** Fail-closed (or fall back to strict edge limit) so abuse protection never silently disappears.
  - **Verification:** Gate 10 automated test confirms auth burst triggers `429`; Gate 11 audit confirms zero PII keys in Redis.
