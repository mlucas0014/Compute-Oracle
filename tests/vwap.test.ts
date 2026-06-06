import { test } from "node:test";
import assert from "node:assert/strict";
import { computeVwap } from "../packages/index/vwap.ts";
import { rental } from "./helpers.ts";

test("VWAP = total spend / total verified gpu-hours", () => {
  // 5 providers, each 1 gpu * 10h * 1.0 = 10 vh (20% share each, no cap).
  // prices [2,2,3,2,3] -> within band of their own median (2). VWAP = (2*10*3 + 3*10*2)/50
  const rs = [2, 2, 3, 2, 3].map((p) =>
    rental({ price_usd_per_gpu_hour: p, gpu_count: 1, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: p * 10 }),
  );
  const res = computeVwap(rs);
  assert.equal(res.admitted_count, 5);
  assert.equal(res.concentration_capped, false);
  const expected = (2 * 30 + 3 * 20) / 50; // 120/50 = 2.4
  assert.ok(Math.abs(res.value! - expected) < 1e-9);
  assert.equal(res.completed_gpu_hours, 50);
  assert.equal(res.unique_providers, 5);
});

test("uptime reduces verified hours and shifts weight", () => {
  // 5 balanced providers; one at uptime 0.5 carries half the volume weight.
  const mk = (price: number, uptime: number) => rental({ price_usd_per_gpu_hour: price, gpu_count: 1, observed_duration_hours: 10, uptime_ratio: uptime, total_paid_usd: price * 10 * uptime });
  const res = computeVwap([mk(2, 1), mk(3, 0.5), mk(2, 1), mk(2, 1), mk(2, 1)]);
  // vh: 10,5,10,10,10 = 45 ; VWAP = (2*10 + 3*5 + 2*10 + 2*10 + 2*10)/45 = 95/45
  assert.equal(res.concentration_capped, false);
  assert.ok(Math.abs(res.value! - 95 / 45) < 1e-9);
});

test("rejects below minimum verification tier", () => {
  const res = computeVwap([rental({ verification_tier: 1 })]);
  assert.equal(res.value, null);
  assert.equal(res.exclusions[0].reason, "below_min_verification_tier");
});

test("rejects provider-self-reported uptime (not independently measured)", () => {
  const res = computeVwap([rental({ uptime_independently_measured: false })]);
  assert.equal(res.exclusions[0].reason, "uptime_not_independently_measured");
});

test("wash screen: rejects self-dealing (buyer == provider)", () => {
  const res = computeVwap([rental({ provider_id: "x", buyer_id: "x" })]);
  assert.equal(res.value, null);
  assert.equal(res.exclusions[0].reason, "counterparty_not_distinct");
});

test("wash screen: rejects too-short rentals", () => {
  const res = computeVwap([rental({ observed_duration_hours: 0.1 })]);
  assert.equal(res.exclusions[0].reason, "rental_too_short");
});

test("stratification: excludes non-on-demand market types", () => {
  const res = computeVwap([rental({ market_type: "reserved" })]);
  assert.equal(res.exclusions[0].reason, "market_type_excluded:reserved");
});

test("price band is derived from the transaction set's own median", () => {
  // 4 normal rentals near $2 + one below-market wash print at $0.3.
  const normal = [2, 2.1, 1.9, 2.0].map((p) => rental({ price_usd_per_gpu_hour: p, total_paid_usd: p * 10 }));
  const wash = rental({ price_usd_per_gpu_hour: 0.3, total_paid_usd: 0.3 * 10 });
  const res = computeVwap([...normal, wash]);
  assert.equal(res.admitted_count, 4);
  assert.ok(res.exclusions.some((e) => e.reason === "below_price_band"));
});

test("concentration cap limits a dominant provider's volume weight", () => {
  const dominant = rental({ provider_id: "whale", price_usd_per_gpu_hour: 2, gpu_count: 100, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 2000 });
  const small1 = rental({ provider_id: "p1", price_usd_per_gpu_hour: 3, gpu_count: 1, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 30 });
  const small2 = rental({ provider_id: "p2", price_usd_per_gpu_hour: 3, gpu_count: 1, observed_duration_hours: 10, uptime_ratio: 1, total_paid_usd: 30 });
  const res = computeVwap([dominant, small1, small2]);
  assert.equal(res.concentration_capped, true);
  const uncapped = (2 * 1000 + 3 * 10 + 3 * 10) / 1020;
  assert.ok(res.value! > uncapped + 0.3, `capped ${res.value} should exceed uncapped ${uncapped}`);
});

test("no admitted rentals -> null with logged exclusions", () => {
  const res = computeVwap([rental({ verification_tier: 1 })]);
  assert.equal(res.value, null);
  assert.equal(res.admitted_count, 0);
  assert.ok(res.exclusions.length > 0);
});
