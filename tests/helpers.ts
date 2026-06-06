import type { Observation } from "../packages/index/types.ts";

let counter = 0;

/** Build a completed-rental observation with sensible admitted defaults; override as needed. */
export function rental(over: Partial<Observation> = {}): Observation {
  counter++;
  return {
    id: `r-${counter}`,
    source: "test",
    kind: "completed_rental",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    price_usd_per_gpu_hour: 2.0,
    total_paid_usd: 2.0 * 1 * 10 * 1.0,
    gpu_count: 1,
    observed_duration_hours: 10,
    uptime_ratio: 1.0,
    uptime_independently_measured: true,
    verification_tier: 2,
    provider_id: `prov-${counter}`,
    buyer_id: `buyer-${counter}`,
    observed_at: new Date().toISOString(),
    rights_status: "public_chain",
    provenance: "test",
    ...over,
  };
}

/** Build an offer observation with admitted defaults; override as needed. */
export function offer(over: Partial<Observation> = {}): Observation {
  counter++;
  return {
    id: `o-${counter}`,
    source: "test",
    kind: "offer",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    price_usd_per_gpu_hour: 2.0,
    available_gpu_hours: 24,
    independent_uptime_score: 0.8,
    hardware_verification_score: 0.6,
    provider_reputation_score: 0.6,
    freshness_score: 0.9,
    provider_id: `prov-${counter}`,
    observed_at: new Date().toISOString(),
    rights_status: "public_chain",
    provenance: "test",
    ...over,
  };
}

export function anchor(price: number, source = "aws"): Observation {
  counter++;
  return {
    id: `a-${counter}`,
    source,
    kind: "anchor",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    price_usd_per_gpu_hour: price,
    provider_id: source,
    observed_at: new Date().toISOString(),
    rights_status: "public_reference",
    provenance: "test",
  };
}
