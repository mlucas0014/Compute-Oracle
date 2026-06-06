/**
 * CLI: ingest sources -> run the index engine -> write snapshot.json + dashboard.html.
 *
 * Transactions-only: the only benchmark is SO-H100-DLV (Completed Rental VWAP).
 * Usage:
 *   node --experimental-strip-types apps/cli/generate-snapshot.ts
 *   node --experimental-strip-types apps/cli/generate-snapshot.ts --no-live
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { gather } from "../../packages/sources/index.ts";
import { runEngine } from "../../packages/index/engine.ts";
import { buildDashboardHtml, type HistoryPoint } from "../web/dashboard.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..", "..");
const DIST = join(ROOT, "dist");

/** Deterministic illustrative backfill of the DLV around its current value. */
function synthHistory(now: Date, baseDlv: number | null): HistoryPoint[] {
  const points: HistoryPoint[] = [];
  const N = 48; // last 4h at 5-min cadence
  let seed = 1337;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5);
  for (let i = N - 1; i >= 0; i--) {
    const t = new Date(now.getTime() - i * 5 * 60_000).toISOString();
    points.push({ t, dlv: baseDlv === null ? null : Math.round(baseDlv * (1 + rnd() * 0.06) * 1000) / 1000 });
  }
  return points;
}

async function main() {
  const allowLive = !process.argv.includes("--no-live");
  const now = new Date();

  const { observations, preExclusions, adapters } = await gather(now, { allowLive });
  const snapshot = runEngine({ observations, preExclusions, now });

  const history = synthHistory(now, snapshot.component_prices.depin_completed_rental_vwap);
  const dashboardData = { snapshot, adapters, history, history_illustrative: true };
  const html = buildDashboardHtml(dashboardData);

  mkdirSync(DIST, { recursive: true });
  writeFileSync(join(DIST, "snapshot.json"), JSON.stringify(snapshot, null, 2));
  writeFileSync(join(DIST, "dashboard-data.json"), JSON.stringify(dashboardData, null, 2));
  writeFileSync(join(DIST, "dashboard.html"), html);

  const q = snapshot.rental_vwap_quality;
  const v = snapshot.component_prices.depin_completed_rental_vwap;
  console.log("=== Silicon Oracle snapshot (transactions-only) ===");
  console.log(`index_family       ${snapshot.index_family}`);
  console.log(`basis              ${snapshot.basis}`);
  console.log(`settlement_ready   ${snapshot.settlement_ready}`);
  console.log(`SO-H100-DLV        ${v === null ? "null" : "$" + v.toFixed(4)}/verified GPU-hr`);
  console.log(`admitted txns      ${q.admitted_transactions}`);
  console.log(`unique providers   ${q.unique_providers}`);
  console.log(`verified GPU-hr/24h ${q.completed_gpu_hours_24h}`);
  console.log(`confidence ±USD    ${q.confidence_usd}`);
  console.log(`exclusions         ${snapshot.exclusions.length}`);
  for (const e of snapshot.exclusions) console.log(`   - [${e.source}] ${e.reason}`);
  console.log(`\nwrote dist/snapshot.json, dist/dashboard.html, dist/dashboard-data.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
