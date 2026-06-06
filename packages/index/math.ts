/** Small, dependency-free statistics helpers used by the index calculations. */

export function sum(xs: number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/** Linear-interpolation percentile (p in [0,1]). */
export function percentile(xs: number[], p: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 1) return s[0];
  const idx = p * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return s[lo];
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

/** Interquartile range (P75 - P25). Null for empty input. */
export function iqr(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const q3 = percentile(xs, 0.75);
  const q1 = percentile(xs, 0.25);
  if (q3 === null || q1 === null) return null;
  return q3 - q1;
}

/**
 * Weighted median: smallest value x such that cumulative weight reaches half of total.
 * Used by the Verified Offer Index. Returns null if no positive weight.
 */
export function weightedMedian(
  pairs: { value: number; weight: number }[],
): number | null {
  const valid = pairs.filter((p) => p.weight > 0 && Number.isFinite(p.value));
  if (valid.length === 0) return null;
  valid.sort((a, b) => a.value - b.value);
  const total = sum(valid.map((p) => p.weight));
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < valid.length; i++) {
    acc += valid[i].weight;
    if (acc >= half) {
      // If we land exactly on a boundary, average with the next distinct value.
      if (acc === half && i + 1 < valid.length) {
        return (valid[i].value + valid[i + 1].value) / 2;
      }
      return valid[i].value;
    }
  }
  return valid[valid.length - 1].value;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function round(x: number, dp = 4): number {
  const f = Math.pow(10, dp);
  return Math.round(x * f) / f;
}
