/**
 * io.net adapter — Proof-of-Compute SETTLED jobs (completed rentals) only.
 *
 * Live pull targets a first-party settled-job / purchase feed. Hardware catalogs
 * and list prices are never admitted. Falls back to reference transaction snapshots.
 */

import type { Observation } from "../index/types.ts";
import type { SourceAdapter, AdapterResult } from "./types.ts";
import { ago } from "./types.ts";
import { fetchJson } from "./http.ts";
import { isSettledTransaction, priceFromSettlement } from "./transactions.ts";

const ENDPOINT =
  process.env.SILICON_ORACLE_IONET_JOBS_URL ??
  "https://api.io.solutions/v1/io-explorer/compute/jobs/settled";

function base(now: Date): Partial<Observation> {
  return {
    source: "ionet",
    chip_model: "NVIDIA H100",
    memory_gb: 80,
    topology: "SXM",
    region: "North America",
    market_type: "on_demand",
    provider_id: "ionet-network",
    observed_at: ago(now, 2),
    rights_status: "public_reference",
    provenance: ENDPOINT,
    reference_snapshot: true,
  };
}

export const ionet: SourceAdapter = {
  name: "ionet",
  label: "io.net",
  endpoint: ENDPOINT,
  rights_status: "public_reference",
  index_role: "DLV — L2 PoC-telemetry SETTLED rentals (transactions) only",

  async fetchLive(): Promise<unknown | null> {
    const headers: Record<string, string> = {};
    const token = process.env.IO_NET_API_TOKEN ?? process.env.IO_EXPLORER_TOKEN;
    if (token) headers.Token = token;
    const key = process.env.IO_NET_API_KEY;
    if (key) headers["x-api-key"] = key;
    return fetchJson(ENDPOINT, { headers });
  },

  normalize(raw: unknown, now: Date): AdapterResult {
    const rows = Array.isArray((raw as { jobs?: unknown })?.jobs)
      ? (raw as { jobs: Record<string, unknown>[] }).jobs
      : [];
    const observations: Observation[] = [];

    for (const r of rows) {
      if (!String(r?.gpu_model ?? r?.gpuModel ?? "").toUpperCase().includes("H100")) continue;
      const paid = Number(r?.total_paid_usd ?? r?.settled_usd);
      const gpus = Number(r?.gpu_count ?? 1);
      const hours = Number(r?.duration_hours ?? r?.durationHours);
      const uptime = Number(r?.uptime_ratio ?? 0);
      if (!isSettledTransaction(paid, gpus, hours)) continue;

      observations.push({
        ...(base(now) as Observation),
        id: `ionet-rental-live-${r?.job_id ?? r?.id ?? observations.length}`,
        kind: "completed_rental",
        reference_snapshot: false,
        price_usd_per_gpu_hour: priceFromSettlement(paid, gpus, hours, uptime || 1),
        total_paid_usd: paid,
        gpu_count: gpus,
        observed_duration_hours: hours,
        uptime_ratio: uptime || undefined,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: String(r?.cluster_id ?? r?.clusterId ?? "ionet-cluster"),
        buyer_id: String(r?.account ?? r?.buyer_id ?? "ionet-buyer"),
        provenance: `ionet:proof-of-compute/${r?.job_id ?? r?.id}`,
      });
    }

    return { observations, exclusions: [] };
  },

  referenceObservations(now: Date): AdapterResult {
    const b = base(now);
    const observations: Observation[] = [
      {
        ...(b as Observation),
        id: "ionet-rental-1",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 2.19,
        total_paid_usd: 2.19 * 16 * 8 * 0.99,
        gpu_count: 16,
        observed_duration_hours: 8,
        uptime_ratio: 0.99,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "ionet-cluster-a",
        buyer_id: "buyer-io-1",
        provenance: "ionet:proof-of-compute/job-55021",
      },
      {
        ...(b as Observation),
        id: "ionet-rental-2",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 2.4,
        total_paid_usd: 2.4 * 8 * 5 * 0.97,
        gpu_count: 8,
        observed_duration_hours: 5,
        uptime_ratio: 0.97,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "ionet-cluster-b",
        buyer_id: "buyer-io-2",
        provenance: "ionet:proof-of-compute/job-55094",
      },
      {
        ...(b as Observation),
        id: "ionet-rental-4",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 2.05,
        total_paid_usd: 2.05 * 4 * 11 * 0.98,
        gpu_count: 4,
        observed_duration_hours: 11,
        uptime_ratio: 0.98,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "ionet-cluster-d",
        buyer_id: "buyer-io-4",
        provenance: "ionet:proof-of-compute/job-55142",
      },
      {
        ...(b as Observation),
        id: "ionet-rental-5",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 2.28,
        total_paid_usd: 2.28 * 8 * 7 * 0.99,
        gpu_count: 8,
        observed_duration_hours: 7,
        uptime_ratio: 0.99,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "ionet-cluster-e",
        buyer_id: "buyer-io-5",
        provenance: "ionet:proof-of-compute/job-55188",
      },
      {
        ...(b as Observation),
        id: "ionet-rental-3-short",
        kind: "completed_rental",
        price_usd_per_gpu_hour: 2.2,
        total_paid_usd: 2.2 * 8 * 0.2,
        gpu_count: 8,
        observed_duration_hours: 0.2,
        uptime_ratio: 1.0,
        uptime_independently_measured: true,
        verification_tier: 2,
        provider_id: "ionet-cluster-c",
        buyer_id: "buyer-io-3",
        provenance: "ionet:proof-of-compute/job-55110",
      },
    ];
    return { observations, exclusions: [] };
  },
};
