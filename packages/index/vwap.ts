/**
 * SO-H100-DLV — Completed Rental VWAP. The ONLY benchmark (transactions-only).
 *
 *   completed_rental_vwap = Σ(total_paid_usd_i) / Σ(verified_gpu_hours_i)
 *
 * over ADMITTED, SETTLED rental transactions. No offers, no list prices.
 *
 * Admission is a binary gate, applied in two stages so the wash-trade screen can
 * use the transaction set's own price distribution (no external offer index):
 *
 *   Stage 1 (hard gates, independent of other records):
 *     - bucket match (H100 / 80GB / NA / on-demand)
 *     - verification_tier >= minimum (L2 telemetry)         (section 04)
 *     - uptime independently measured                        (section 04 redline)
 *     - minimum rental duration                              (wash)
 *     - counterparty distinctness: buyer != provider         (wash, self-dealing)
 *
 *   Stage 2 (relative to the surviving transactions):
 *     - price band vs the median of Stage-1 survivors        (wash, below/above-market prints)
 *
 *   Then: concentration cap on provider volume, then the VWAP.
 *
 * Verification and screens change ADMISSION status, never the volume weight.
 */

import type { Observation, Exclusion, VwapResult } from "./types.ts";
import { BUCKET, CONFIG } from "./methodology.ts";
import { median, iqr, sum } from "./math.ts";

function bucketReason(o: Observation): string | null {
  if (o.chip_model !== BUCKET.chip_model) return "chip_model_mismatch";
  if (o.memory_gb !== BUCKET.memory_gb) return "memory_mismatch";
  if (o.region !== BUCKET.region) return "region_mismatch";
  if (o.market_type !== BUCKET.market_type) return `market_type_excluded:${o.market_type}`;
  return null;
}

function verifiedGpuHours(o: Observation): number {
  return (o.gpu_count ?? 0) * (o.observed_duration_hours ?? 0) * (o.uptime_ratio ?? 0);
}

export function computeVwap(observations: Observation[]): VwapResult {
  const exclusions: Exclusion[] = [];
  const rentals = observations.filter((o) => o.kind === "completed_rental");

  // --- Stage 1: hard gates ---
  const candidates: Observation[] = [];
  for (const o of rentals) {
    const bad = bucketReason(o);
    if (bad) { exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: bad }); continue; }

    const tier = o.verification_tier ?? 1;
    if (tier < CONFIG.minimum_required_verification_tier) {
      exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "below_min_verification_tier", detail: `tier ${tier} < required ${CONFIG.minimum_required_verification_tier}` });
      continue;
    }
    if (o.uptime_independently_measured !== true) {
      exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "uptime_not_independently_measured" });
      continue;
    }
    if ((o.observed_duration_hours ?? 0) < CONFIG.wash.min_rental_duration_hours) {
      exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "rental_too_short", detail: `${o.observed_duration_hours}h < ${CONFIG.wash.min_rental_duration_hours}h` });
      continue;
    }
    // Self-dealing wash trade: buyer and provider are the same actor.
    if (CONFIG.wash.reject_self_dealing && o.buyer_id !== undefined && o.buyer_id === o.provider_id) {
      exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "counterparty_not_distinct", detail: "buyer and provider are the same actor (wash trade)" });
      continue;
    }
    if (verifiedGpuHours(o) <= 0 || !((o.total_paid_usd ?? 0) > 0)) {
      exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "zero_volume_or_spend" });
      continue;
    }
    candidates.push(o);
  }

  // --- Stage 2: price band derived from the transaction set's own median ---
  const candMedian = median(candidates.map((o) => o.price_usd_per_gpu_hour));
  const admitted: Observation[] = [];
  if (candidates.length >= CONFIG.wash.price_band_min_candidates && candMedian !== null && candMedian > 0) {
    const lo = candMedian * CONFIG.wash.price_band_lower_mult_of_median;
    const hi = candMedian * CONFIG.wash.price_band_upper_mult_of_median;
    for (const o of candidates) {
      if (o.price_usd_per_gpu_hour < lo) {
        exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "below_price_band", detail: `$${o.price_usd_per_gpu_hour}/hr < floor $${lo.toFixed(2)}/hr (0.40 × median $${candMedian.toFixed(2)})` });
      } else if (o.price_usd_per_gpu_hour > hi) {
        exclusions.push({ observation_id: o.id, source: o.source, kind: o.kind, reason: "above_price_band", detail: `$${o.price_usd_per_gpu_hour}/hr > ceiling $${hi.toFixed(2)}/hr (3.0 × median $${candMedian.toFixed(2)})` });
      } else {
        admitted.push(o);
      }
    }
  } else {
    admitted.push(...candidates); // too few transactions to form a defensible band
  }

  if (admitted.length === 0) {
    return {
      value: null, admitted_count: 0, completed_gpu_hours: 0, unique_providers: 0,
      top_provider_share: 0, top_buyer_provider_pair_share: 0,
      median_rental_duration_hours: 0, median_price: null, iqr: null,
      concentration_capped: false, exclusions,
    };
  }

  // --- Concentration metrics + cap ---
  const byProvider = new Map<string, number>();
  const byPair = new Map<string, number>();
  for (const o of admitted) {
    const v = verifiedGpuHours(o);
    byProvider.set(o.provider_id, (byProvider.get(o.provider_id) ?? 0) + v);
    const pair = `${o.buyer_id ?? "?"}::${o.provider_id}`;
    byPair.set(pair, (byPair.get(pair) ?? 0) + v);
  }
  const rawTotal = sum([...byProvider.values()]);
  const topProviderShare = Math.max(...byProvider.values()) / rawTotal;
  const topPairShare = Math.max(...byPair.values()) / rawTotal;

  // Hold each provider to <= max_share of the POST-cap total: cap = others * s/(1-s).
  const s = CONFIG.concentration.max_provider_volume_share;
  let capped = false;
  const providerScale = new Map<string, number>();
  for (const [p, vol] of byProvider) {
    const others = rawTotal - vol;
    const providerCap = others > 0 && s < 1 ? (others * s) / (1 - s) : Infinity;
    const scale = vol > providerCap ? providerCap / vol : 1;
    if (scale < 1) capped = true;
    providerScale.set(p, scale);
  }
  let numerator = 0;
  let denominator = 0;
  for (const o of admitted) {
    const v = verifiedGpuHours(o) * (providerScale.get(o.provider_id) ?? 1);
    numerator += o.price_usd_per_gpu_hour * v;
    denominator += v;
  }
  const vwap = denominator > 0 ? numerator / denominator : null;

  return {
    value: vwap,
    admitted_count: admitted.length,
    completed_gpu_hours: rawTotal,
    unique_providers: byProvider.size,
    top_provider_share: topProviderShare,
    top_buyer_provider_pair_share: topPairShare,
    median_rental_duration_hours: median(admitted.map((o) => o.observed_duration_hours ?? 0)) ?? 0,
    median_price: median(admitted.map((o) => o.price_usd_per_gpu_hour)),
    iqr: iqr(admitted.map((o) => o.price_usd_per_gpu_hour)),
    concentration_capped: capped,
    exclusions,
  };
}
