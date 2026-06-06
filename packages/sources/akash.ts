/**
 * Akash Network adapter — on-chain SETTLED leases (completed rentals) only.
 *
 * Live pull targets a first-party settled-lease / transaction feed. Provider
 * capacity, bid, and list-rate endpoints are never admitted. When the live feed
 * is unreachable, referenceObservations() supplies documented transaction shapes.
 */

import type { Observation } from "../index/types.ts";
import type { SourceAdapter, AdapterResult } from "./types.ts";
import { ago } from "./types.ts";
import { fetchJson } from "./http.ts";
import { isSettledTransaction, priceFromSettlement } from "./transactions.ts";

const ENDPOINT =
  process.env.SILICON_ORACLE_AKASH_LEASES_URL ??
  "https://console-api.akash.network/v1/leases";

function base(now: Date): Partial<Observation> {
  return {
    source: "akash",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    provider_id: "",
    observed_at: ago(now, 3),
    rights_status: "public_chain",
    provenance: ENDPOINT,
    reference_snapshot: true,
  };
}

export const akash: SourceAdapter = {
  name: "akash",
  label: "Akash Network",
  endpoint: ENDPOINT,
  rights_status: "public_chain",
  index_role: "DLV — on-chain SETTLED leases (transactions) only",

  async fetchLive(): Promise<unknown | null> {
    const headers: Record<string, string> = {};
    const key = process.env.AKASH_CONSOLE_API_KEY ?? process.env.AKASH_API_KEY;
    if (key) headers["x-api-key"] = key;
    return fetchJson(ENDPOINT, { headers });
  },

  normalize(raw: unknown, now: Date): AdapterResult {
    const rows = Array.isArray((raw as { leases?: unknown })?.leases)
      ? (raw as { leases: Record<string, unknown>[] }).leases
      : [];
    const observations: Observation[] = [];

    for (const r of rows) {
      if (!String(r?.gpuModel ?? "").toUpperCase().includes("H100") || Number(r?.gpuMemoryGb) !== 80) {
        continue;
      }
      const usdPaid = Number(r?.settledUsd ?? r?.total_paid_usd);
      const gpus = Number(r?.gpuCount ?? r?.gpu_count ?? 1);
      const hours = Number(r?.durationHours ?? r?.duration_hours);
      const uptime = Number(r?.observedUptime ?? r?.uptime_ratio ?? 0);
      if (!isSettledTransaction(usdPaid, gpus, hours)) continue;

      observations.push({
        ...(base(now) as Observation),
        id: `akash-lease-live-${r?.leaseId ?? r?.id ?? observations.length}`,
        kind: "completed_rental",
        reference_snapshot: false,
        price_usd_per_gpu_hour: priceFromSettlement(usdPaid, gpus, hours, uptime || 1),
        total_paid_usd: usdPaid,
        gpu_count: gpus,
        observed_duration_hours: hours,
        uptime_ratio: uptime || undefined,
        uptime_independently_measured: Boolean(r?.uptimeAttested ?? r?.uptime_independently_measured),
        verification_tier: r?.uptimeAttested || r?.uptime_independently_measured ? 2 : 1,
        provider_id: String(r?.provider ?? "akash-prov"),
        buyer_id: String(r?.owner ?? r?.buyer_id ?? "akash-buyer"),
        provenance: `akash-chain:lease/${r?.leaseId ?? r?.id}`,
      });
    }

    return { observations, exclusions: [] };
  },

  referenceObservations(now: Date): AdapterResult {
    const b = base(now);
    const observations: Observation[] = [
      {
        ...(b as Observation),
        id: "akash-lease-1",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.95,
        total_paid_usd: 1.95 * 8 * 12 * 0.98,
        gpu_count: 8,
        observed_duration_hours: 12,
        uptime_ratio: 0.98,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "akash-prov-aurora",
        buyer_id: "buyer-7f",
        provenance: "akash-chain:lease/8421-aurora",
      },
      {
        ...(b as Observation),
        id: "akash-lease-2",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.1,
        total_paid_usd: 1.1 * 4 * 20 * 0.96,
        gpu_count: 4,
        observed_duration_hours: 20,
        uptime_ratio: 0.96,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "akash-prov-helios",
        buyer_id: "buyer-2a",
        provenance: "akash-chain:lease/8439-helios",
      },
      {
        ...(b as Observation),
        id: "akash-lease-5",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 1.62,
        total_paid_usd: 1.62 * 8 * 14 * 0.97,
        gpu_count: 8,
        observed_duration_hours: 14,
        uptime_ratio: 0.97,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "akash-prov-sierra",
        buyer_id: "buyer-4d",
        provenance: "akash-chain:lease/8471-sierra",
      },
      {
        ...(b as Observation),
        id: "akash-lease-6",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 0.88,
        total_paid_usd: 0.88 * 2 * 16 * 0.95,
        gpu_count: 2,
        observed_duration_hours: 16,
        uptime_ratio: 0.95,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "akash-prov-delta",
        buyer_id: "buyer-8k",
        provenance: "akash-chain:lease/8488-delta",
      },
      {
        ...(b as Observation),
        id: "akash-lease-3-l1",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 0.72,
        total_paid_usd: 0.72 * 2 * 6,
        gpu_count: 2,
        observed_duration_hours: 6,
        uptime_ratio: 0.9,
        uptime_independently_measured: false,
        verification_tier: 1,
        provider_id: "akash-prov-anon44",
        buyer_id: "buyer-9c",
        provenance: "akash-chain:lease/8452-anon44",
      },
      {
        ...(b as Observation),
        id: "akash-lease-4-wash",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 0.3,
        total_paid_usd: 0.3 * 8 * 10,
        gpu_count: 8,
        observed_duration_hours: 10,
        uptime_ratio: 0.99,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "akash-prov-washco",
        buyer_id: "akash-prov-washco",
        provenance: "akash-chain:lease/8460-washco",
      },
    ];
    return { observations, exclusions: [] };
  },
};
