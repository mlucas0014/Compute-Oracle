/**
 * DLV carryforward / staleness (methodology sections 06, 11).
 */

import type { CarryforwardResult, CarryforwardStatus } from "./types.ts";
import { CONFIG } from "./methodology.ts";

export interface PriorPoint {
  value: number;
  observed_at: string;
}

function minutesBetween(iso: string, now: Date): number {
  return (now.getTime() - new Date(iso).getTime()) / 60_000;
}

export function applyCarryforward(
  fresh: number | null,
  prior: PriorPoint | null,
  now: Date,
): CarryforwardResult {
  const { warn_after_minutes: warnAfter, max_minutes: maxMinutes } = CONFIG.carryforward;

  if (fresh !== null) {
    return {
      value: fresh,
      status: "fresh",
      staleness_minutes: 0,
      max_carryforward_minutes: maxMinutes,
    };
  }

  if (prior === null) {
    return {
      value: null,
      status: "expired_null",
      staleness_minutes: Number.POSITIVE_INFINITY,
      max_carryforward_minutes: maxMinutes,
    };
  }

  const staleness = minutesBetween(prior.observed_at, now);
  let status: CarryforwardStatus;
  if (staleness > maxMinutes) {
    status = "expired_null";
  } else if (staleness > warnAfter) {
    status = "stale_warning";
  } else {
    status = "carryforward";
  }

  return {
    value: status === "expired_null" ? null : prior.value,
    status,
    staleness_minutes: staleness,
    max_carryforward_minutes: maxMinutes,
  };
}
