/**
 * Snapshot assembly — the self-describing publication object (sections 11, 16).
 *
 * Transactions-only: there is one component price (the Completed Rental VWAP).
 * Confidence, settlement-readiness and rights are derived here so the output
 * "explains itself", plus the Pyth-ready signed-payload shape (GTM section 04).
 */

import type { Observation, VwapResult, RightsStatus, SourceProvenance } from "./types.ts";
import { SERIES, CONFIG, METHODOLOGY_VERSION } from "./methodology.ts";
import { round } from "./math.ts";

export interface SettlementCheck {
  settlement_ready: boolean;
  checks: { requirement: string; passed: boolean; observed: string | number; threshold: string | number }[];
}

/** Confidence interval (±USD) for the DLV, widened by dispersion, concentration and staleness. */
export function deriveConfidence(price: number | null, vwap: VwapResult, stalenessMinutes: number): number | null {
  if (price === null) return null;
  const c = CONFIG.confidence;
  const base = price * c.base_frac;
  const dispersion = (vwap.iqr ?? 0) / 2;
  const concentration = price * c.concentration_frac * vwap.top_provider_share;
  const staleness = price * c.staleness_frac_per_min * (Number.isFinite(stalenessMinutes) ? stalenessMinutes : 0);
  return round(base + dispersion + concentration + staleness, 4);
}

export function evaluateSettlement(vwap: VwapResult, exclusionRate: number, rightsClean: boolean): SettlementCheck {
  const s = CONFIG.settlement;
  const checks = [
    { requirement: "completed_gpu_hours_24h", passed: vwap.completed_gpu_hours >= s.min_completed_gpu_hours_24h, observed: round(vwap.completed_gpu_hours, 1), threshold: s.min_completed_gpu_hours_24h },
    { requirement: "unique_providers", passed: vwap.unique_providers >= s.min_unique_providers, observed: vwap.unique_providers, threshold: s.min_unique_providers },
    { requirement: "top_provider_share", passed: vwap.top_provider_share <= s.max_top_provider_share, observed: round(vwap.top_provider_share, 3), threshold: `<= ${s.max_top_provider_share}` },
    { requirement: "top_buyer_provider_pair_share", passed: vwap.top_buyer_provider_pair_share <= s.max_top_buyer_provider_pair_share, observed: round(vwap.top_buyer_provider_pair_share, 3), threshold: `<= ${s.max_top_buyer_provider_pair_share}` },
    { requirement: "exclusion_rate", passed: exclusionRate <= s.max_exclusion_rate, observed: round(exclusionRate, 3), threshold: `<= ${s.max_exclusion_rate}` },
    { requirement: "clean_data_rights", passed: rightsClean || !s.require_clean_rights, observed: rightsClean ? "clean" : "mixed", threshold: "licensed|public_chain" },
  ];
  return { settlement_ready: vwap.value !== null && checks.every((c) => c.passed), checks };
}

const RIGHTS_RANK: Record<RightsStatus, number> = { restricted: 0, public_reference: 1, public_chain: 2, licensed: 3 };

export function aggregateRights(observations: Observation[]): {
  rights_status: "clean" | "mixed" | "restricted";
  restricted_sources_excluded: boolean;
  commercial_publication_ready: boolean;
} {
  const used = observations.filter((o) => o.rights_status !== "restricted");
  const anyRestricted = observations.some((o) => o.rights_status === "restricted");
  const allClean = used.every((o) => o.rights_status === "public_chain" || o.rights_status === "licensed");
  const ranks = used.map((o) => RIGHTS_RANK[o.rights_status]);
  const minRank = ranks.length ? Math.min(...ranks) : 0;
  return {
    rights_status: used.length === 0 ? "restricted" : allClean ? "clean" : minRank <= 1 ? "mixed" : "clean",
    restricted_sources_excluded: anyRestricted,
    commercial_publication_ready: allClean && used.length > 0,
  };
}

/** Pyth-ready fixed-point payload (8 decimals), per GTM section 04. Unsigned in MVP. */
export function buildPythPayload(opts: {
  price: number | null; conf: number | null;
  prevPrice: number | null; prevConf: number | null; prevPublishTime: number | null;
  publishTime: number; stalenessMinutes: number; carryforwardStatus: string; settlementReady: boolean;
}) {
  const EXPO = -8;
  const fx = (v: number | null) => (v === null ? null : Math.round(v * 1e8));
  return {
    feed_id: `${SERIES.DLV}-v${METHODOLOGY_VERSION}`,
    price: fx(opts.price),
    conf: fx(opts.conf),
    expo: EXPO,
    publish_time: opts.publishTime,
    prev_price: fx(opts.prevPrice),
    prev_conf: fx(opts.prevConf),
    prev_publish_time: opts.prevPublishTime,
    staleness_minutes: Number.isFinite(opts.stalenessMinutes) ? opts.stalenessMinutes : null,
    carryforward_status: opts.carryforwardStatus,
    settlement_ready: opts.settlementReady,
    methodology_version: METHODOLOGY_VERSION,
    publisher_signature: "0x_unsigned_mvp_testnet",
  };
}

export function buildProvenance(observations: Observation[], admittedIds: Set<string>): SourceProvenance[] {
  const indexUse: Record<RightsStatus, string> = {
    public_chain: "Eligible for component publication",
    licensed: "Eligible for commercial publication",
    public_reference: "Admitted; promote to licensed for commercial use",
    restricted: "Excluded from commercial benchmark",
  };
  const bySource = new Map<string, Observation[]>();
  for (const o of observations) {
    const arr = bySource.get(o.source) ?? [];
    arr.push(o);
    bySource.set(o.source, arr);
  }
  const rows: SourceProvenance[] = [];
  for (const [source, obs] of bySource) {
    rows.push({
      source,
      kind_seen: [...new Set(obs.map((o) => o.kind))],
      records_seen: obs.length,
      records_admitted: obs.filter((o) => admittedIds.has(o.id)).length,
      rights_status: obs[0].rights_status,
      reference_snapshot: obs.some((o) => o.reference_snapshot),
      provenance: obs[0].provenance,
      index_use: indexUse[obs[0].rights_status],
    });
  }
  return rows.sort((a, b) => a.source.localeCompare(b.source));
}
