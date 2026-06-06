import { test } from "node:test";
import assert from "node:assert/strict";
import { median, percentile, iqr, weightedMedian, clamp } from "../packages/index/math.ts";

test("median odd/even", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});

test("percentile interpolates", () => {
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(percentile([10], 0.9), 10);
});

test("iqr", () => {
  assert.equal(iqr([1, 2, 3, 4, 5]), percentile([1, 2, 3, 4, 5], 0.75)! - percentile([1, 2, 3, 4, 5], 0.25)!);
});

test("weightedMedian picks half-weight crossing value", () => {
  // weights push the median toward the heavy value
  const wm = weightedMedian([
    { value: 1, weight: 1 },
    { value: 2, weight: 1 },
    { value: 10, weight: 100 },
  ]);
  assert.equal(wm, 10);
});

test("weightedMedian equals plain median with equal weights", () => {
  const wm = weightedMedian([
    { value: 1, weight: 1 },
    { value: 3, weight: 1 },
    { value: 5, weight: 1 },
  ]);
  assert.equal(wm, 3);
});

test("weightedMedian ignores zero/negative weights", () => {
  assert.equal(weightedMedian([{ value: 99, weight: 0 }]), null);
});

test("clamp", () => {
  assert.equal(clamp(0.05, 0.1, 1), 0.1);
  assert.equal(clamp(1.5, 0.1, 1), 1);
  assert.equal(clamp(0.5, 0.1, 1), 0.5);
});
