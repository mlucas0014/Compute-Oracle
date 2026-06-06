/**
 * Index engine — reproducible pipeline (methodology section 15), transactions-only:
 *   ingest -> normalize -> classify -> verify -> filter -> publish
 *
 * Inputs are already-normalized Observations (the adapters do ingest/normalize).
 * Only `completed_rental` records matter; everything else is rejected upstream.
 * Output is a single self-describing Snapshot with one benchmark: SO-H100-DLV.
 */

import type { Observation, Exclusion } from "./types.ts";
import { BUCKET, SERIES, CONFIG, METHODOLOGY_VERSION } from "./methodology.ts";
import { computeVwap } from "./vwap.ts";
import { applyCarryforward, type PriorPoint } from "./carryforward.ts";
import {
  deriveConfidence, evaluateSettlement, aggregateRights,
  buildPythPayload, buildProvenance, type SettlementCheck,
} from "./snapshot.ts";
import { round } from "./math.ts";

export interface EngineInput {
  observations: Observation[];
  /** Exclusions raised at the source/normalization stage (offers, listings, unit mismatch). */
  preExclusions?: Exclusion[];
  priorDlv?: PriorPoint | null;
  prevPublish?: { price: number | null; conf: number | null; time: number } | null;
  now?: Date;
}

export interface Snapshot {
  index_family: string;
  methodology_version: string;
  unit: string;
  bucket: string;
  generated_at: string;
  publication_status: string;
  settlement_ready: boolean;
  basis: string;

  component_prices: {
    depin_completed_rental_vwap: number | null;
  };

  series: Record<string, { ticker: string; value: number | null; unit: string; role: string }>;

  rental_vwap_quality: {
    completed_gpu_hours_24h: number;
    admitted_transactions: number;
    unique_providers: number;
    top_provider_share: number;
    top_buyer_provider_pair_share: number;
    median_rental_duration_hours: number;
    median_price: number | null;
    price_iqr: number | null;
    minimum_required_verification_tier: number;
    concentration_capped: boolean;
    staleness_minutes: number;
    carryforward_status: string;
    max_carryforward_minutes: number;
    exclusion_rate: number;
    confidence_usd: number | null;
  };

  settlement_checks: SettlementCheck["checks"];
  rights: ReturnType<typeof aggregateRights>;
  governance: typeof CONFIG.governance & { methodology_version: string };
  sources: ReturnType<typeof buildProvenance>;
  exclusions: Exclusion[];
  warnings: string[];
  pyth_payload: ReturnType<typeof buildPythPayload>;
}

export function runEngine(input: EngineInput): Snapshot {
  const now = input.now ?? new Date();
  const obs = input.observations;

  // Completed Rental VWAP — the only benchmark.
  const vwap = computeVwap(obs);

  // Carryforward / staleness on the VWAP value.
  const cf = applyCarryforward(vwap.value, input.priorDlv ?? null, now);
  const dlv = cf.value;

  // Exclusion rate over all completed-rental transactions considered (+ source-stage rejections).
  const pre = input.preExclusions ?? [];
  const consideredCount = obs.filter((o) => o.kind === "completed_rental").length + pre.length;
  const allExclusions = [...pre, ...vwap.exclusions];
  const exclusionRate = consideredCount > 0 ? allExclusions.length / consideredCount : 0;

  const rights = aggregateRights(obs);
  const settlement = evaluateSettlement(vwap, exclusionRate, rights.commercial_publication_ready);
  const confidence = deriveConfidence(dlv, vwap, cf.staleness_minutes);

  const admittedIds = new Set<string>(
    obs
      .filter((o) => o.kind === "completed_rental")
      .filter((o) => !vwap.exclusions.some((e) => e.observation_id === o.id))
      .map((o) => o.id),
  );
  const provenance = buildProvenance(obs, admittedIds);

  const warnings: string[] = [
    "benchmark_is_completed_rental_transactions_only",
    "offers_and_list_prices_are_not_admitted",
  ];
  if (!rights.commercial_publication_ready) warnings.push("commercial_publication_requires_source_rights");
  if (obs.some((o) => o.reference_snapshot)) warnings.push("contains_reference_snapshot_data_not_live_first_party");
  if (cf.status === "stale_warning") warnings.push("dlv_stale_carryforward_active");
  if (cf.status === "expired_null") warnings.push("dlv_expired_published_null");
  if (vwap.concentration_capped) warnings.push("dlv_concentration_cap_applied");
  if (vwap.admitted_count > 0 && vwap.admitted_count < CONFIG.thin_market.min_completed_rentals)
    warnings.push("dlv_below_min_completed_rentals_thin_market");

  const publishTime = Math.floor(now.getTime() / 1000);
  const dlvR = dlv === null ? null : round(dlv, 4);

  return {
    index_family: `SO-H100-v${METHODOLOGY_VERSION}`,
    methodology_version: METHODOLOGY_VERSION,
    unit: BUCKET.unit,
    bucket: BUCKET.bucket_id,
    generated_at: now.toISOString(),
    publication_status: "dashboard_api_only",
    settlement_ready: settlement.settlement_ready,
    basis: "completed_settled_rental_transactions_only",

    component_prices: { depin_completed_rental_vwap: dlvR },

    series: {
      [SERIES.DLV]: { ticker: SERIES.DLV, value: dlvR, unit: BUCKET.unit, role: "headline (completed rental VWAP) — the only benchmark" },
    },

    rental_vwap_quality: {
      completed_gpu_hours_24h: round(vwap.completed_gpu_hours, 1),
      admitted_transactions: vwap.admitted_count,
      unique_providers: vwap.unique_providers,
      top_provider_share: round(vwap.top_provider_share, 4),
      top_buyer_provider_pair_share: round(vwap.top_buyer_provider_pair_share, 4),
      median_rental_duration_hours: round(vwap.median_rental_duration_hours, 2),
      median_price: vwap.median_price === null ? null : round(vwap.median_price, 4),
      price_iqr: vwap.iqr === null ? null : round(vwap.iqr, 4),
      minimum_required_verification_tier: CONFIG.minimum_required_verification_tier,
      concentration_capped: vwap.concentration_capped,
      staleness_minutes: Number.isFinite(cf.staleness_minutes) ? cf.staleness_minutes : -1,
      carryforward_status: cf.status,
      max_carryforward_minutes: cf.max_carryforward_minutes,
      exclusion_rate: round(exclusionRate, 4),
      confidence_usd: confidence,
    },

    settlement_checks: settlement.checks,
    rights,
    governance: { ...CONFIG.governance, methodology_version: METHODOLOGY_VERSION },
    sources: provenance,
    exclusions: allExclusions,
    warnings,

    pyth_payload: buildPythPayload({
      price: dlv, conf: confidence,
      prevPrice: input.prevPublish?.price ?? null,
      prevConf: input.prevPublish?.conf ?? null,
      prevPublishTime: input.prevPublish?.time ?? null,
      publishTime, stalenessMinutes: cf.staleness_minutes,
      carryforwardStatus: cf.status, settlementReady: settlement.settlement_ready,
    }),
  };
}
