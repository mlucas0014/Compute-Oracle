/** Source-adapter contract. Each marketplace/cloud implements this. */

import type { Observation, Exclusion, RightsStatus } from "../index/types.ts";

export interface AdapterResult {
  observations: Observation[];
  /** Rejections raised during ingest/normalize (e.g. unit mismatch). */
  exclusions: Exclusion[];
}

export interface SourceAdapter {
  /** Stable source key, e.g. "akash". */
  name: string;
  /** Human label. */
  label: string;
  /** Documented real endpoint the live fetcher targets. */
  endpoint: string;
  /** Rights posture for this source's data (methodology section 13). */
  rights_status: RightsStatus;
  /** How this source is used in the index. */
  index_role: string;
  /**
   * Live first-party pull. Real implementation against `endpoint`.
   * Throws/returns null when unreachable (offline, auth, rate-limit), so callers fall back.
   */
  fetchLive(): Promise<unknown | null>;
  /** Map a raw live payload into normalized observations + any normalization rejections. */
  normalize(raw: unknown, now: Date): AdapterResult;
  /**
   * Reference observations seeded from CURRENT REAL PUBLIC PRICES (June 2026),
   * used when a live pull is unavailable. Every record is flagged reference_snapshot=true.
   */
  referenceObservations(now: Date): AdapterResult;
}

/** ISO helper offset by minutes from `now`. */
export function ago(now: Date, minutes: number): string {
  return new Date(now.getTime() - minutes * 60_000).toISOString();
}
