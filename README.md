# Silicon Oracle — SO-H100 Completed Rental VWAP (MVP, transactions-only)

A self-hostable AI-compute price benchmark for **NVIDIA H100 80GB, North America, on-demand**,
priced in **USD per verified GPU-hour**, built **exclusively from settled rental transactions**.

> Anyone can post any ask price, and list prices aren't what anyone actually paid. Only a
> **settled rental** is evidence that compute changed hands at a price. So this index admits
> **completed transactions only** — no offers, no asks, no published list prices.

```
SO-H100-DLV   DePIN Lease (Completed Rental) VWAP   — the single benchmark
              = Σ(total_paid_usd) / Σ(verified_gpu_hours)  over admitted settled rentals
```

`settlement_ready` is **false by default**. The output explains itself: every price ships with
quality metadata, provenance, rights status, the full exclusion log, warnings, and a methodology
version.

### What changed from v0.1 → v0.2 (logged in `CHANGELOG`)

v0.1 published a four-series stack (DLV + Web2 anchor + offer index + discount spread + an
experimental composite). **v0.2 removes everything that isn't a transaction**: the offer index,
the Web2 list-price anchor, the discount spread, and the composite are gone. The benchmark is the
Completed Rental VWAP alone, and the price-band wash screen is now derived from the transaction
set's own median (no external offer index). This is a material methodology change and is recorded,
not silently retrofitted — the governance posture the white paper requires.

---

## Why only on-chain DePIN sources

A transactions-only index can only use sources that publish **actual settled rentals**:

| Source | Admitted? | Why |
|--------|-----------|-----|
| **Akash** | ✅ transactions | Rentals settle **on-chain** (lease price + provider + block-height duration). Verifiable, reproducible, `public_chain`. |
| **io.net** | ✅ transactions | Proof-of-Compute records give settled jobs with telemetry + independently-measured uptime (L2). `public_reference` → promote to `licensed` after a data agreement. |
| **Aethir** | ✅ transactions | Checker-node attestation gives settled, L3-attested rentals. `public_reference`. |
| **Render** | ❌ excluded | Transacts in OBh (Octane Benchmark Hours), not USD/H100-GPU-hour. Logged `unit_not_usd_per_gpu_hour`. |
| **Vast.ai** | ❌ excluded | Public API exposes **offers/asks**, not settled rentals. Logged `offers_not_transactions`. |
| **AWS / Azure / GCP / CoreWeave / Lambda** | ❌ excluded | Publish **list prices**, not transactions. No public Web2 rental-transaction feed exists. Logged `list_prices_not_transactions`. |

The excluded sources are still ingested as **transparent exclusions** (shown in the dashboard and
the exclusion log) rather than silently dropped, so it's always clear what was considered and why
it didn't count.

---

## What runs today

The runnable core — index engine, source adapters, 29 tests, and a self-rendered dashboard —
runs with **zero dependencies** on Node 22.6+ (native TypeScript type-stripping, no build step).

```bash
npm run snapshot              # ingest -> engine -> dist/snapshot.json + dist/dashboard.html
npm run snapshot -- --no-live # skip live-fetch attempts, use reference snapshots
npm test                      # 29 tests
```

Open `dist/dashboard.html` in a browser.

### Latest computed snapshot (reference data, June 2026)

| Field | Value |
|-------|-------|
| **SO-H100-DLV** | **$1.73 / verified GPU-hr** |
| admitted transactions | 6 (Akash ×2, io.net ×2, Aethir ×2) |
| unique providers | 6 |
| verified GPU-hours / 24h | 515.3 |
| confidence | ±$0.46 |
| `settlement_ready` | **false** (24h volume gate of 5,000 GPU-hr not met) |
| exclusions | 6 — see below |

Exclusions in this snapshot: `offers_not_transactions` (Vast), `list_prices_not_transactions`
(Web2 clouds), `unit_not_usd_per_gpu_hour` (Render), `below_min_verification_tier` (an Akash L1
economic-only lease), `counterparty_not_distinct` (a self-dealing Akash wash trade), and
`rental_too_short` (a synthetic io.net micro-rental).

---

## Wash-trade defenses (the core of a transactions-only index)

Because the only inputs are real transactions, the main attack is the **fake transaction**. The
admission pipeline is built around catching them:

- **Verification gate** — minimum tier L2 (telemetry); below that, excluded. Verification is a
  binary admit/reject, never a hidden volume multiplier.
- **Independently-measured uptime** — provider self-report alone is rejected.
- **Counterparty distinctness** — reject self-dealing where `buyer == provider`.
- **Minimum duration** — reject synthetic micro-rentals.
- **Price band** — reject prints outside 0.4×–3.0× the transaction-set median (below-market wash
  prints, fat-finger / unit errors).
- **Concentration cap** — hold any single provider to ≤35% of post-cap volume so one deal can't
  define the market; surface top provider / top buyer-provider-pair shares.

`verified_gpu_hours = gpu_count × duration × uptime`. All thresholds live in
`packages/index/methodology.ts`, bound to `METHODOLOGY_VERSION`.

---

## Honesty caveats (never hidden by the engine)

1. **Reference snapshots vs. live.** Each adapter has a real `fetchLive()` against its documented
   endpoint *and* a `referenceObservations()` set seeded from current real public prices. Live
   first-party JSON isn't reachable from every sandbox, so records carry a `reference_snapshot`
   flag and a warning fires when any reference data is present.
2. **Not yet settlement-grade.** Production settlement requires far more verified completed volume,
   provider diversity, and clean data rights than public DePIN data provides today — which is
   exactly why `settlement_ready=false`. The DLV here exercises the full pipeline honestly; it is
   not a settlement feed.

---

## Repo layout (maps onto the full Nx spec)

```
packages/index/      methodology + the VWAP + controls + snapshot assembly
  methodology.ts     versioned constants + CHANGELOG (bucket, tiers, caps, wash, gates)
  vwap.ts            SO-H100-DLV: 2-stage admission, wash screens, concentration cap
  carryforward.ts    staleness / null behavior
  snapshot.ts        confidence, settlement checks, rights, Pyth payload, provenance
  engine.ts          orchestrates the pipeline -> one Snapshot
  math.ts            median, percentile, IQR, weighted median, clamp
packages/sources/    adapters: akash / ionet / aethir (transactions),
                     vast / render / aws (transparent exclusions), + registry
apps/cli/            generate-snapshot.ts (stands in for the worker's calc job)
apps/web/dashboard.ts  server-rendered single-series dashboard
tests/               29 unit/integration tests (node --test)
dist/                generated snapshot.json, dashboard.html, dashboard-data.json
```

### Wiring up the rest of the spec

- **API (Hono).** `runEngine()` returns the publication object; serve `GET /v1/indices/latest`,
  `/indices/:slug`, `/observations`, `/sources`, `/methodology`, and `WS /v1/stream`.
- **Worker (Graphile Worker).** Schedule `gather()` + `runEngine()` (ingest 1 min, calc 5 min,
  publish 5 min) with idempotent keys like `index:{bucket}:{window_start}`.
- **DB (Postgres + TimescaleDB / Drizzle).** Persist `Observation` rows + snapshots as hypertables;
  carryforward already accepts a `priorDlv` you read from history.
- **Contracts (Solidity + Foundry).** `snapshot.pyth_payload` is the EVM-testnet feed shape
  (fixed-point, expo −8) with `settlement_ready`, `staleness_minutes`, `carryforward_status`, and a
  `publisher_signature` slot to fill once a publisher keypair exists.

*Reference numbers where live first-party pulls were unavailable. No investment advice.*
