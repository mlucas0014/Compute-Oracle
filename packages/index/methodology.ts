/**
 * Silicon Oracle methodology constants — SO-H100 v0.2 (TRANSACTIONS-ONLY).
 *
 * v0.2 change (governance-logged): the index is built EXCLUSIVELY from verifiable,
 * settled rental TRANSACTIONS. Supply-side offers/asks and published list prices are
 * not transacted activity — anyone can post any price — so they are not admitted.
 * That removed the Verified Offer Index, the Web2 list-price anchor, the discount
 * spread, and the composite. The single benchmark is the Completed Rental VWAP.
 *
 * Because the only inputs are real transactions, the primary attack surface is the
 * WASH TRADE (fake transactions). The wash-defense controls below are therefore the
 * heart of the methodology, not an afterthought.
 *
 * Every threshold/weight is bound to METHODOLOGY_VERSION and changes are versioned.
 */

export const METHODOLOGY_VERSION = "0.2.0";

/** Governance changelog — never silently retrofitted (methodology section 12). */
export const CHANGELOG = [
  { version: "0.1.0", note: "Initial four-series stack (DLV, W2A, VOI, DDS) + experimental composite." },
  { version: "0.2.0", note: "Transactions-only: removed offer index, web2 list-price anchor, discount spread and composite. Benchmark = Completed Rental VWAP over settled on-chain rentals only. Wash-trade defenses promoted to core; price band now derived from the transaction set itself." },
] as const;

/** The single, narrowly-defined bucket (methodology section 03). */
export const BUCKET = {
  bucket_id: "H100_80GB_NA_ON_DEMAND",
  chip_model: "NVIDIA H100",
  memory_gb: 80,
  region: "North America",
  market_type: "on_demand" as const,
  unit: "USD_PER_VERIFIED_GPU_HOUR",
  excluded_market_types: ["bulk", "reserved", "enterprise"] as const,
};

/** The one published series. */
export const SERIES = {
  DLV: "SO-H100-DLV", // DePIN Lease (Completed Rental) VWAP — the only benchmark
} as const;

export const CONFIG = {
  /** Minimum verification tier a completed rental must satisfy to enter the VWAP. */
  minimum_required_verification_tier: 2 as const,

  /** Settlement-readiness gates (methodology section 11). All must pass for settlement_ready=true. */
  settlement: {
    min_completed_gpu_hours_24h: 5000,
    min_unique_providers: 3,
    max_top_provider_share: 0.35,
    max_top_buyer_provider_pair_share: 0.25,
    max_exclusion_rate: 0.3,
    require_clean_rights: true,
  },

  /** Thin-market controls (section 06). */
  thin_market: {
    min_completed_rentals: 5,
    min_unique_providers: 3,
  },

  /** Concentration caps (sections 06, 07). */
  concentration: {
    max_provider_volume_share: 0.35,
    max_buyer_provider_pair_volume_share: 0.25,
  },

  /**
   * Wash-trade defenses (section 07) — the core of a transactions-only index.
   *  - counterparty distinctness: reject self-dealing (buyer == provider).
   *  - minimum duration: reject synthetic micro-rentals.
   *  - price band: reject prints far from the TRANSACTION SET's own median
   *    (below-market wash prints / fat-finger / unit errors). No offers involved.
   *  - buyer-provider pair cap: handled via the concentration cap.
   */
  wash: {
    reject_self_dealing: true,
    min_rental_duration_hours: 0.5,
    /** Price band derived from the median price of bucket-valid, verified candidates. */
    price_band_lower_mult_of_median: 0.4,
    price_band_upper_mult_of_median: 3.0,
    /** Don't apply the band until there are at least this many candidates (need a real median). */
    price_band_min_candidates: 3,
  },

  /** Carryforward / staleness (sections 06, 11). */
  carryforward: {
    warn_after_minutes: 60,
    max_minutes: 240,
  },

  /** Confidence interval derivation for the Pyth-ready payload. */
  confidence: {
    base_frac: 0.02,
    staleness_frac_per_min: 0.0008,
    concentration_frac: 0.05,
  },

  governance: {
    change_policy: "14_day_notice_for_material_changes",
    emergency_policy: "immediate_disclosure_and_post_hoc_review",
    restatement_policy: "preserve_original_and_revised_values",
  },
} as const;
