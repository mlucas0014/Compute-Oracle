/**
 * Web2 clouds (AWS / Azure / GCP / CoreWeave / Lambda) — EXCLUDED BY DESIGN.
 *
 * Traditional clouds and neoclouds publish LIST prices, not settled-rental
 * transactions. A list price is a posted rate, not evidence that a rental cleared
 * at that price (private discounts and committed-use deals diverge widely). There
 * is no public feed of actual Web2 GPU rental transactions, so Web2 contributes
 * nothing to a transactions-only index. Kept as a transparent exclusion rather
 * than silently dropped.
 *
 * Endpoint (documented): AWS Price List Query API (list prices).
 *   https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/us-east-1/index.json
 */

import type { SourceAdapter, AdapterResult } from "./types.ts";

const ENDPOINT =
  "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/us-east-1/index.json";

export const web2: SourceAdapter = {
  name: "web2-clouds",
  label: "Web2 clouds (AWS / Azure / GCP / CoreWeave / Lambda)",
  endpoint: ENDPOINT,
  rights_status: "public_reference",
  index_role: "Excluded — published list prices, not settled transactions",

  async fetchLive(): Promise<unknown | null> {
    return null;
  },

  normalize(): AdapterResult {
    return {
      observations: [],
      exclusions: [
        {
          observation_id: "web2-list-prices",
          source: "web2-clouds",
          kind: "anchor",
          reason: "list_prices_not_transactions",
          detail: "AWS/Azure/GCP/CoreWeave/Lambda publish posted list rates, not settled rental transactions; no public Web2 transaction feed exists, so they are not admitted.",
        },
      ],
    };
  },

  referenceObservations(): AdapterResult {
    return this.normalize();
  },
};
