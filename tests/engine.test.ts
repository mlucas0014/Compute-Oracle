import { test } from "node:test";
import assert from "node:assert/strict";
import { runEngine } from "../packages/index/engine.ts";
import { rental } from "./helpers.ts";

function txns() {
  return [
    rental({ provider_id: "p1", buyer_id: "b1", price_usd_per_gpu_hour: 2.0, gpu_count: 4, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 2.0 * 40 }),
    rental({ provider_id: "p2", buyer_id: "b2", price_usd_per_gpu_hour: 2.4, gpu_count: 4, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 2.4 * 40 }),
    rental({ provider_id: "p3", buyer_id: "b3", price_usd_per_gpu_hour: 1.8, gpu_count: 4, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 1.8 * 40 }),
  ];
}

test("engine publishes exactly one benchmark: SO-H100-DLV", () => {
  const s = runEngine({ observations: txns(), now: new Date() });
  assert.ok(s.component_prices.depin_completed_rental_vwap !== null);
  assert.deepEqual(Object.keys(s.series), ["SO-H100-DLV"]);
  assert.equal(s.basis, "completed_settled_rental_transactions_only");
  assert.equal(s.bucket, "H100_80GB_NA_ON_DEMAND");
});

test("warns that it is transactions-only and offers/listings are not admitted", () => {
  const s = runEngine({ observations: txns(), now: new Date() });
  assert.ok(s.warnings.includes("benchmark_is_completed_rental_transactions_only"));
  assert.ok(s.warnings.includes("offers_and_list_prices_are_not_admitted"));
});

test("thin volume keeps settlement_ready false", () => {
  const s = runEngine({ observations: txns(), now: new Date() });
  assert.equal(s.settlement_ready, false);
  const volCheck = s.settlement_checks.find((c) => c.requirement === "completed_gpu_hours_24h");
  assert.equal(volCheck!.passed, false);
});

test("self-dealing transaction is excluded as a wash trade", () => {
  const set = [...txns(), rental({ provider_id: "wash", buyer_id: "wash", price_usd_per_gpu_hour: 2.0, total_paid_usd: 20 })];
  const s = runEngine({ observations: set, now: new Date() });
  assert.ok(s.exclusions.some((e) => e.reason === "counterparty_not_distinct"));
});

test("source-stage exclusions (offers, listings, units) flow into the snapshot", () => {
  const s = runEngine({
    observations: txns(),
    preExclusions: [
      { observation_id: "vast-offers", source: "vast", kind: "offer", reason: "offers_not_transactions" },
      { observation_id: "web2", source: "web2-clouds", kind: "anchor", reason: "list_prices_not_transactions" },
      { observation_id: "render", source: "render", kind: "offer", reason: "unit_not_usd_per_gpu_hour" },
    ],
    now: new Date(),
  });
  assert.ok(s.exclusions.some((e) => e.source === "vast" && e.reason === "offers_not_transactions"));
  assert.ok(s.exclusions.some((e) => e.source === "web2-clouds" && e.reason === "list_prices_not_transactions"));
  assert.ok(s.exclusions.some((e) => e.source === "render"));
});

test("DLV carryforward when no fresh transactions but a prior exists", () => {
  const now = new Date("2026-06-03T12:00:00Z");
  const s = runEngine({
    observations: [],
    priorDlv: { value: 1.99, observed_at: new Date(now.getTime() - 30 * 60_000).toISOString() },
    now,
  });
  assert.equal(s.component_prices.depin_completed_rental_vwap, 1.99);
  assert.equal(s.rental_vwap_quality.carryforward_status, "carryforward");
});

test("Pyth payload is fixed-point with expo -8 and matches the published price", () => {
  const s = runEngine({ observations: txns(), now: new Date() });
  assert.equal(s.pyth_payload.expo, -8);
  if (s.pyth_payload.price !== null) {
    assert.ok(Math.abs(s.pyth_payload.price / 1e8 - s.component_prices.depin_completed_rental_vwap!) < 1e-4);
  }
});
