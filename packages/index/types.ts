/**
 * Silicon Oracle — shared domain model.
 *
 * One normalized record type (`Observation`) flows through the whole pipeline:
 *   ingest -> normalize -> classify -> verify -> filter -> calculate -> publish
 *
 * The unit of account everywhere is USD per H100 GPU-hour.
 */

/** Source-rights status per the methodology (section 13). Drives commercial publishability. */
export type RightsStatus = "public_chain" | "licensed" | "public_reference" | "restricted";

/** Rental / market segmentation. The bucket only admits on-demand; others are stratified out. */
export type MarketType =
  | "on_demand"
  | "spot"
  | "bulk"
  | "reserved"
  | "enterprise"
  | "unknown";

/** Physical topology. Kept explicit; never silently assumed. */
export type Topology = "SXM" | "PCIe" | "unknown";

/** What kind of price point this is. Completed rentals are the only DLV-eligible kind. */
export type RecordKind = "completed_rental" | "offer" | "anchor";

/** Verification tier (methodology section 04). Binary admission gate, not a volume multiplier. */
export type VerificationTier = 1 | 2 | 3 | 4;

/**
 * A normalized price observation. Source adapters MUST emit this shape.
 * Fields that only apply to one kind are optional and documented inline.
 */
export interface Observation {
  id: string;
  source: string; // "akash" | "ionet" | "vast" | "aethir" | "render" | "aws" | ...
  kind: RecordKind;

  // --- bucket identity ---
  chip_model: string; // expected "NVIDIA H100"
  memory_gb: number; // expected 80
  topology: Topology;
  region: string; // expected "North America"
  sub_region?: string;
  market_type: MarketType;

  // --- normalized price ---
  /** USD per GPU-hour, already normalized by the adapter. */
  price_usd_per_gpu_hour: number;

  // --- completed_rental fields ---
  total_paid_usd?: number;
  gpu_count?: number;
  observed_duration_hours?: number;
  /** Independently observed uptime in [0,1]. Provider self-report alone is NOT sufficient (section 04). */
  uptime_ratio?: number;
  uptime_independently_measured?: boolean;
  verification_tier?: VerificationTier;
  buyer_id?: string;

  // --- offer fields (VOI quality model, section 08) ---
  available_gpu_hours?: number;
  independent_uptime_score?: number; // [0,1]
  hardware_verification_score?: number; // [0,1]
  provider_reputation_score?: number; // [0,1]
  freshness_score?: number; // [0,1]
  stale?: boolean;
  telemetry_ok?: boolean;
  provider_quarantined?: boolean;

  // --- shared ---
  provider_id: string;

  // --- provenance / governance ---
  observed_at: string; // ISO-8601
  rights_status: RightsStatus;
  provenance: string; // url, chain reference, or doc citation
  /** True when seeded from a public-price reference snapshot rather than a live first-party pull. */
  reference_snapshot?: boolean;
  raw?: unknown;
}

/** Why a record was rejected. Always logged and surfaced in the published snapshot. */
export interface Exclusion {
  observation_id: string;
  source: string;
  kind: RecordKind;
  reason: string;
  detail?: string;
}

/** Result of the DLV (Completed Rental VWAP) calculation. */
export interface VwapResult {
  value: number | null;
  admitted_count: number;
  completed_gpu_hours: number;
  unique_providers: number;
  top_provider_share: number;
  top_buyer_provider_pair_share: number;
  median_rental_duration_hours: number;
  /** price dispersion */
  median_price: number | null;
  iqr: number | null;
  concentration_capped: boolean;
  exclusions: Exclusion[];
}

/** Result of the Verified Offer Index calculation. */
export interface OfferIndexResult {
  value: number | null;
  included_count: number;
  exclusions: Exclusion[];
}

/** Web2 anchor result. */
export interface AnchorResult {
  value: number | null;
  count: number;
  sources: string[];
}

/** Carryforward / staleness evaluation (sections 06, 11). */
export type CarryforwardStatus = "fresh" | "carryforward" | "stale_warning" | "expired_null";

export interface CarryforwardResult {
  value: number | null;
  status: CarryforwardStatus;
  staleness_minutes: number;
  max_carryforward_minutes: number;
}

/** Per-source provenance row for the dashboard / API. */
export interface SourceProvenance {
  source: string;
  kind_seen: RecordKind[];
  records_seen: number;
  records_admitted: number;
  rights_status: RightsStatus;
  reference_snapshot: boolean;
  provenance: string;
  index_use: string;
}
