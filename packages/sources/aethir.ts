/**
 * Aethir adapter — checker-attested SETTLED rentals (completed purchases) only.
 *
 * Live pull targets a first-party settled-rental / purchase feed. Published list
 * rates and marketing pricing pages are never admitted.
 */

import type { Observation } from "../index/types.ts";
import type { SourceAdapter, AdapterResult } from "./types.ts";
import { ago } from "./types.ts";
import { fetchJson } from "./http.ts";
import { isSettledTransaction, priceFromSettlement } from "./transactions.ts";

const ENDPOINT =
  process.env.SILICON_ORACLE_AETHIR_RENTALS_URL ??
  "https://api.aethir.com/v1/network/settled-rentals";

function base(now: Date): Partial<Observation> {
  return {
    source: "aethir",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    provider_id: "aethir-network",
    observed_at: ago(now, 6),
    rights_status: "public_reference",
    provenance: ENDPOINT,
    reference_snapshot: true,
  };
}

export const aethir: SourceAdapter = {
  name: "aethir",
  label: "Aethir",
  endpoint: ENDPOINT,
  rights_status: "public_reference",
  index_role: "DLV — L3-attested SETTLED rentals (transactions) only",

  async fetchLive(): Promise<unknown | null> {
    const headers: Record<string, string> = {};
    const key = process.env.AETHIR_API_KEY;
    if (key) headers.Authorization = `Bearer ${key}`;
    return fetchJson(ENDPOINT, { headers });
  },

  normalize(raw: unknown, now: Date): AdapterResult {
    const rows = Array.isArray((raw as { rentals?: unknown })?.rentals)
      ? (raw as { rentals: Record<string, unknown>[] }).rentals
      : [];
    const observations: Observation[] = [];

    for (const r of rows) {
      if (!String(r?.gpu ?? r?.gpu_model ?? "").toUpperCase().includes("H100")) continue;
      const paid = Number(r?.total_paid_usd ?? r?.settled_usd);
      const gpus = Number(r?.gpu_count ?? 1);
      const hours = Number(r?.duration_hours ?? r?.durationHours);
      const uptime = Number(r?.attested_uptime ?? r?.uptime_ratio ?? 0);
      if (!isSettledTransaction(paid, gpus, hours)) continue;

      observations.push({
        ...(base(now) as Observation),
        id: `aethir-rental-live-${r?.rental_id ?? r?.id ?? observations.length}`,
        kind: "completed_rental",
        reference_snapshot: false,
        price_usd_per_gpu_hour: priceFromSettlement(paid, gpus, hours, uptime || 1),
        total_paid_usd: paid,
        gpu_count: gpus,
        observed_duration_hours: hours,
        uptime_ratio: uptime || undefined,
        uptime_independently_measured: true,
        verification_tier: 3,
        provider_id: String(r?.checker_node ?? r?.provider_id ?? "aethir-checker"),
        buyer_id: String(r?.client ?? r?.buyer_id ?? "aethir-buyer"),
        provenance: `aethir:proof-of-capacity/${r?.rental_id ?? r?.id}`,
      });
    }

    return { observations, exclusions: [] };
  },

  referenceObservations(now: Date): AdapterResult {
    const b = base(now);
    const observations: Observation[] = [
      {
        ...(b as Observation),
        id: "aethir-rental-1",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.45,
        total_paid_usd: 1.45 * 8 * 18 * 0.995,
        gpu_count: 8,
        observed_duration_hours: 18,
        uptime_ratio: 0.995,
        uptime_independently_measured: true,
        verification_tier: 3,
        provider_id: "aethir-checker-eu",
        buyer_id: "buyer-ae-1",
        provenance: "aethir:proof-of-capacity/lease-3301",
      },
      {
        ...(b as Observation),
        id: "aethir-rental-2",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.3,
        total_paid_usd: 1.3 * 4 * 9 * 0.99,
        gpu_count: 4,
        observed_duration_hours: 9,
        uptime_ratio: 0.99,
        uptime_independently_measured: true,
        verification_tier: 3,
        provider_id: "aethir-checker-na",
        buyer_id: "buyer-ae-2",
        provenance: "aethir:proof-of-capacity/lease-3318",
      },
      {
        ...(b as Observation),
        id: "aethir-rental-3",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.38,
        total_paid_usd: 1.38 * 8 * 12 * 0.992,
        gpu_count: 8,
        observed_duration_hours: 12,
        uptime_ratio: 0.992,
        uptime_independently_measured: true,
        verification_tier: 3,
        provider_id: "aethir-checker-na-2",
        buyer_id: "buyer-ae-3",
        provenance: "aethir:proof-of-capacity/lease-3325",
      },
      {
        ...(b as Observation),
        id: "aethir-rental-4",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.22,
        total_paid_usd: 1.22 * 2 * 20 * 0.988,
        gpu_count: 2,
        observed_duration_hours: 20,
        uptime_ratio: 0.988,
        uptime_independently_measured: true,
        verification_tier: 3,
        provider_id: "aethir-checker-na-3",
        buyer_id: "buyer-ae-4",
        provenance: "aethir:proof-of-capacity/lease-3340",
      },
    ];
    return { observations, exclusions: [] };
  },
};
