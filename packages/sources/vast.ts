/**
 * Vast.ai adapter — EXCLUDED BY DESIGN in a transactions-only index.
 *
 * Live pull hits the public bundles API so the dashboard can show current offer
 * volume; offers are still rejected at normalization (not settled rentals).
 */

import type { SourceAdapter, AdapterResult } from "./types.ts";
import { fetchJson } from "./http.ts";

const ENDPOINT = "https://console.vast.ai/api/v0/bundles/";

export const vast: SourceAdapter = {
  name: "vast",
  label: "Vast.ai",
  endpoint: ENDPOINT,
  rights_status: "restricted",
  index_role: "Excluded — API exposes offers/asks, not settled transactions",

  async fetchLive(): Promise<unknown | null> {
    return fetchJson(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gpu_name: { in: ["H100 SXM", "H100 NVL", "H100 PCIe"] },
        rentable: { eq: true },
        type: "on-demand",
        limit: 64,
      }),
    });
  },

  normalize(raw: unknown): AdapterResult {
    const offers = Array.isArray((raw as { offers?: unknown })?.offers)
      ? (raw as { offers: unknown[] }).offers.length
      : 0;
    return {
      observations: [],
      exclusions: [
        {
          observation_id: "vast-offers",
          source: "vast",
          kind: "offer",
          reason: "offers_not_transactions",
          detail:
            offers > 0
              ? `Vast.ai publishes ${offers} on-demand H100 offer(s) via the public bundles API, not settled rentals; offers are not transacted activity and are not admitted (ToS also restricts redistribution).`
              : "Vast.ai publishes supply-side asks, not settled rentals; offers are not transacted activity and are not admitted (ToS also restricts redistribution).",
        },
      ],
    };
  },

  referenceObservations(): AdapterResult {
    return this.normalize(null);
  },
};
