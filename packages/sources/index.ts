/**
 * Source registry + ingestion.
 *
 * gather() tries a live first-party settled-transaction pull per source, and
 * falls back to reference completed-rental snapshots when the feed is unreachable
 * — which it is in most sandboxes. Either way every record carries provenance
 * and a reference_snapshot flag so the output never lies about where data came from.
 */

import type { Observation, Exclusion } from "../index/types.ts";
import type { SourceAdapter } from "./types.ts";
import { akash } from "./akash.ts";
import { ionet } from "./ionet.ts";
import { aethir } from "./aethir.ts";
import { vast } from "./vast.ts";
import { render } from "./render.ts";
import { web2 } from "./aws.ts";

// Transaction sources first (Akash, io.net, Aethir), then the sources that are
// transparently excluded because they only expose offers / listings / wrong units.
export const ADAPTERS: SourceAdapter[] = [akash, ionet, aethir, vast, render, web2];

export interface AdapterMeta {
  name: string;
  label: string;
  endpoint: string;
  rights_status: string;
  index_role: string;
  fetch_mode: "live" | "reference_snapshot";
  records: number;
}

export interface GatherResult {
  observations: Observation[];
  preExclusions: Exclusion[];
  adapters: AdapterMeta[];
}

export async function gather(now: Date, opts: { allowLive?: boolean } = {}): Promise<GatherResult> {
  const allowLive = opts.allowLive ?? true;
  const observations: Observation[] = [];
  const preExclusions: Exclusion[] = [];
  const adapters: AdapterMeta[] = [];

  for (const a of ADAPTERS) {
    let mode: "live" | "reference_snapshot" = "reference_snapshot";
    let result = a.referenceObservations(now);

    if (allowLive) {
      try {
        const raw = await a.fetchLive();
        if (raw != null) {
          const live = a.normalize(raw, now);
          const hasLiveTransactions =
            live.observations.some((o) => o.kind === "completed_rental" && o.reference_snapshot === false);
          const hasLiveExclusions = live.exclusions.length > 0;
          if (hasLiveTransactions || hasLiveExclusions) {
            result = live;
            mode = "live";
          }
        }
      } catch {
        // keep reference fallback
      }
    }

    observations.push(...result.observations);
    preExclusions.push(...result.exclusions);
    adapters.push({
      name: a.name, label: a.label, endpoint: a.endpoint,
      rights_status: a.rights_status, index_role: a.index_role,
      fetch_mode: mode, records: result.observations.length + result.exclusions.length,
    });
  }

  return { observations, preExclusions, adapters };
}
