import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCarryforward } from "../packages/index/carryforward.ts";

const now = new Date("2026-06-03T12:00:00Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

test("carryforward: fresh value published as-is", () => {
  const r = applyCarryforward(2.5, null, now);
  assert.equal(r.status, "fresh");
  assert.equal(r.value, 2.5);
});

test("carryforward: no fresh + no prior -> expired null", () => {
  const r = applyCarryforward(null, null, now);
  assert.equal(r.status, "expired_null");
  assert.equal(r.value, null);
});

test("carryforward: within warn window carries prior", () => {
  const r = applyCarryforward(null, { value: 2.0, observed_at: minsAgo(30) }, now);
  assert.equal(r.status, "carryforward");
  assert.equal(r.value, 2.0);
});

test("carryforward: past warn but within max -> stale_warning", () => {
  const r = applyCarryforward(null, { value: 2.0, observed_at: minsAgo(120) }, now);
  assert.equal(r.status, "stale_warning");
  assert.equal(r.value, 2.0);
});

test("carryforward: past max -> expired null", () => {
  const r = applyCarryforward(null, { value: 2.0, observed_at: minsAgo(300) }, now);
  assert.equal(r.status, "expired_null");
  assert.equal(r.value, null);
});
