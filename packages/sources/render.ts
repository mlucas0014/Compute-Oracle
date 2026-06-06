/**
 * Render Network adapter.
 *
 * Render is a GPU RENDERING market priced in OBh (Octane Benchmark Hours) via a
 * Burn-Mint-Equilibrium token model — NOT USD per H100 GPU-hour, and not an
 * H100 on-demand compute market. There is no defensible normalization to the
 * bucket unit, so every Render record is rejected at the normalization stage
 * with an explicit reason. This is exactly the kind of unit-mismatch exclusion
 * the methodology requires to be logged rather than silently fudged.
 *
 * Live endpoint (documented): https://api.rendernetwork.com/v1/pricing
 */

import type { SourceAdapter, AdapterResult } from "./types.ts";

const ENDPOINT = "https://api.rendernetwork.com/v1/pricing";

export const render: SourceAdapter = {
  name: "render",
  label: "Render Network",
  endpoint: ENDPOINT,
  rights_status: "public_reference",
  index_role: "Excluded — priced in OBh, not USD/GPU-hour",

  async fetchLive(): Promise<unknown | null> {
    try {
      const res = await fetch(ENDPOINT, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  normalize(): AdapterResult {
    return {
      observations: [],
      exclusions: [
        {
          observation_id: "render-obh-pricing",
          source: "render",
          kind: "offer",
          reason: "unit_not_usd_per_gpu_hour",
          detail: "Render bills in OBh (Octane Benchmark Hours) via burn-mint, not USD per H100 GPU-hour; no defensible normalization to the bucket unit.",
        },
      ],
    };
  },

  referenceObservations(): AdapterResult {
    return this.normalize();
  },
};
