/**
 * Dashboard renderer — self-contained HTML from a transactions-only snapshot.
 * Server-side rendered (SVG chart included) so it opens anywhere with no build.
 * One benchmark: SO-H100-DLV (Completed Rental VWAP). Wash-trade integrity is
 * front and centre, because fake transactions are the main attack on a
 * transactions-only index.
 */

import type { Snapshot } from "../../packages/index/engine.ts";
import type { AdapterMeta } from "../../packages/sources/index.ts";

export interface HistoryPoint {
  t: string;
  dlv: number | null;
}

export interface DashboardData {
  snapshot: Snapshot;
  adapters: AdapterMeta[];
  history: HistoryPoint[];
  history_illustrative: boolean;
}

const DLV_COLOR = "#213f66";

function fmtUsd(v: number | null): string {
  return v === null ? "—" : `$${v.toFixed(2)}`;
}
function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function rights(status: string): string {
  const cls: Record<string, string> = {
    public_chain: "good", licensed: "good", clean: "good",
    public_reference: "warn", mixed: "warn", restricted: "bad",
  };
  return `<span class="status ${cls[status] ?? "info"}">${esc(status)}</span>`;
}

function chart(history: HistoryPoint[]): string {
  const W = 1000, H = 320, padL = 8, padR = 8, padT = 16, padB = 16;
  const vals = history.map((p) => p.dlv).filter((v): v is number => v !== null);
  if (vals.length === 0) return `<div class="chart"><div class="axis top">no data</div></div>`;
  const min = Math.min(...vals) * 0.97;
  const max = Math.max(...vals) * 1.03;
  const n = history.length;
  const x = (i: number) => padL + (i / Math.max(1, n - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - min) / (max - min || 1)) * (H - padT - padB);
  const pts = history.map((p, i) => (p.dlv === null ? null : `${x(i).toFixed(1)},${y(p.dlv).toFixed(1)}`)).filter(Boolean).join(" ");
  return `<div class="chart">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${DLV_COLOR}" stroke-width="4"/></svg>
    <div class="axis top">${fmtUsd(max)}</div>
    <div class="axis bottom">${fmtUsd(min)}</div>
    <div class="axis right">time →</div>
  </div>`;
}

export function buildDashboardHtml(data: DashboardData): string {
  const s = data.snapshot;
  const v = s.component_prices.depin_completed_rental_vwap;
  const q = s.rental_vwap_quality;

  const settlementBadge = s.settlement_ready
    ? `<span class="status good">settlement_ready: true</span>`
    : `<span class="status warn">settlement_ready: false</span>`;

  const qualityRows = [
    ["admitted_transactions", q.admitted_transactions],
    ["completed_gpu_hours_24h", q.completed_gpu_hours_24h],
    ["unique_providers", q.unique_providers],
    ["median_price", fmtUsd(q.median_price)],
    ["price_iqr", fmtUsd(q.price_iqr)],
    ["median_rental_duration_hours", q.median_rental_duration_hours],
    ["min_required_verification_tier", q.minimum_required_verification_tier],
    ["confidence_usd", fmtUsd(q.confidence_usd)],
    ["staleness_minutes", q.staleness_minutes],
    ["carryforward_status", q.carryforward_status],
    ["exclusion_rate", `${(q.exclusion_rate * 100).toFixed(1)}%`],
  ].map(([k, val]) => `<div class="row"><span>${k}</span><b>${val}</b></div>`).join("");

  // Wash-trade / integrity defenses — derived from the live snapshot.
  const integrity = [
    ["Counterparty distinctness", "Reject self-dealing where buyer == provider", q.top_buyer_provider_pair_share],
    ["Provider concentration cap", "Hold any provider to ≤35% of post-cap volume", q.top_provider_share],
    ["Top buyer-provider pair", "Pair share of volume (cap 25%)", q.top_buyer_provider_pair_share],
  ];
  const integrityRows = integrity.map(([name, rule, val]) =>
    `<tr><td><b>${esc(String(name))}</b></td><td>${esc(String(rule))}</td><td class="mono">${typeof val === "number" ? (val * 100).toFixed(1) + "%" : esc(String(val))}</td></tr>`,
  ).join("");

  const settlementRows = s.settlement_checks.map(
    (c) => `<tr><td class="mono">${esc(c.requirement)}</td><td class="mono">${esc(String(c.observed))}</td><td class="mono">${esc(String(c.threshold))}</td><td>${c.passed ? '<span class="status good">pass</span>' : '<span class="status bad">fail</span>'}</td></tr>`,
  ).join("");

  // Source table: transaction sources from engine provenance, plus excluded sources from adapters.
  const provSources = new Set(s.sources.map((r) => r.source));
  const txnRows = s.sources.map(
    (r) => `<tr>
      <td><b>${esc(r.source)}</b>${r.reference_snapshot ? ' <span class="status info">ref</span>' : ' <span class="status good">live</span>'}</td>
      <td>${rights(r.rights_status)}</td>
      <td class="mono">${r.records_admitted} / ${r.records_seen}</td>
      <td>${esc(r.index_use)}</td>
    </tr>`,
  ).join("");
  const excludedRows = data.adapters
    .filter((a) => !["akash", "ionet", "aethir"].some((t) => provSources.has(t) && a.name === t))
    .filter((a) => !provSources.has(a.name))
    .map(
      (a) => `<tr>
      <td><b>${esc(a.label)}</b></td>
      <td>${rights(a.rights_status)}</td>
      <td class="mono">excluded</td>
      <td>${esc(a.index_role)}</td>
    </tr>`,
    ).join("");

  const exclusionRows = s.exclusions.length
    ? s.exclusions.map(
        (e) => `<tr><td class="mono">${esc(e.source)}</td><td class="mono">${esc(e.kind)}</td><td><span class="status bad">${esc(e.reason)}</span></td><td>${esc(e.detail ?? "")}</td></tr>`,
      ).join("")
    : `<tr><td colspan="4">No exclusions.</td></tr>`;

  const warningRows = s.warnings.map((w) => `<li>${esc(w)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Silicon Oracle · ${esc(s.index_family)} dashboard</title>
<style>
  :root{--bg:#f2efe7;--paper:#fbfaf6;--ink:#101010;--muted:#5f5b53;--faint:#d8d2c5;--line:#151515;--soft:#ebe5d8;--soft2:#f6f2e9;--green:#1f5a45;--blue:#213f66;--amber:#7a4d0f;--red:#762020;--mono:"SFMono-Regular",Consolas,Menlo,monospace;--sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--sans);font-size:16px;line-height:1.45}
  .page{width:min(1180px,calc(100% - 42px));margin:0 auto;background:var(--paper);border-left:1px solid var(--line);border-right:1px solid var(--line)}
  .nav{position:sticky;top:0;z-index:20;background:rgba(251,250,246,.94);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;padding:18px 24px;font-family:var(--mono);font-size:12px}
  .brand{display:flex;align-items:center;gap:12px;text-transform:uppercase;font-weight:700}
  .mark{width:28px;height:28px;background:var(--ink);color:var(--paper);display:grid;place-items:center;font-size:11px;border:1px solid var(--line)}
  section{padding:40px 24px;border-bottom:1px solid var(--line)}
  .section-head{display:grid;grid-template-columns:260px 1fr;gap:42px;margin-bottom:26px}
  .section-num{font-family:var(--mono);font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
  h2{margin:0;font-size:clamp(26px,3.2vw,40px);line-height:.96;letter-spacing:-.04em;max-width:820px}
  h1{margin:0;font-size:clamp(44px,7vw,86px);line-height:.86;letter-spacing:-.06em;font-weight:850}
  .eyebrow{font-family:var(--mono);font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:18px}
  .hero{padding:54px 24px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:flex-end;gap:24px;flex-wrap:wrap}
  .status{display:inline-block;border:1px solid var(--line);padding:3px 7px;font-family:var(--mono);text-transform:uppercase;font-size:11px;white-space:nowrap}
  .good{background:#dfe8df;color:var(--green)}.warn{background:#eee1c8;color:var(--amber)}.bad{background:#ead9d7;color:var(--red)}.info{background:#dce3ee;color:var(--blue)}
  .table-wrap{border:1px solid var(--line);overflow:auto}table{width:100%;border-collapse:collapse;background:var(--paper)}
  th{text-align:left;font-family:var(--mono);font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;padding:12px;border-bottom:1px solid var(--line)}
  td{padding:11px 12px;border-bottom:1px solid var(--faint);vertical-align:top;font-size:14px}
  td.mono{font-family:var(--mono);font-size:13px}tr:last-child td{border-bottom:0}
  .two{display:grid;grid-template-columns:1fr 1fr;gap:18px}
  .panel{border:1px solid var(--line);background:var(--paper);padding:18px}
  .panel h3{margin:0 0 14px;font-size:18px;letter-spacing:-.03em}
  .row{display:grid;grid-template-columns:1fr auto;gap:18px;padding:9px 0;border-bottom:1px solid var(--faint);font-family:var(--mono);font-size:13px}
  .row:last-child{border-bottom:0}.row span{color:var(--muted)}
  .chart-card{border:1px solid var(--line);background:var(--paper)}
  .chart-head{padding:14px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:16px;font-family:var(--mono);color:var(--muted);font-size:12px;flex-wrap:wrap}
  .chart{height:320px;position:relative;background:linear-gradient(to right,rgba(0,0,0,.06) 1px,transparent 1px),linear-gradient(to bottom,rgba(0,0,0,.06) 1px,transparent 1px);background-size:96px 60px;overflow:hidden}
  svg{position:absolute;inset:0;width:100%;height:100%}
  .axis{position:absolute;font-family:var(--mono);font-size:11px;color:var(--muted)}.axis.top{left:14px;top:10px}.axis.bottom{left:14px;bottom:10px}.axis.right{right:14px;bottom:10px}
  .note{border:1px solid var(--line);background:var(--soft2);padding:16px;color:var(--muted);font-size:14px;margin-top:16px}
  .note b{color:var(--ink)}
  .redline{border-left:6px solid var(--red);padding:16px 20px;background:#ead9d7;margin-top:16px}
  ul.warn-list{margin:0;padding-left:18px;font-family:var(--mono);font-size:13px;color:var(--amber)}
  pre{margin:0;font-family:var(--mono);font-size:12px;line-height:1.7;white-space:pre-wrap;background:var(--soft);border:1px solid var(--line);padding:18px}
  footer{padding:22px 24px;color:var(--muted);font-family:var(--mono);font-size:11px;background:var(--paper)}
  @media(max-width:980px){.page{width:calc(100% - 22px)}.section-head,.two{grid-template-columns:1fr}}
</style></head>
<body><div class="page">
  <nav class="nav">
    <div class="brand"><div class="mark">SO</div><span>Silicon Oracle</span></div>
    <div>${esc(s.index_family)} · methodology v${esc(s.methodology_version)} · transactions-only</div>
  </nav>

  <header class="hero">
    <div>
      <div class="eyebrow">Completed Rental VWAP · ${esc(s.bucket)}</div>
      <h1>${fmtUsd(v)}<span style="font-size:.32em;color:var(--muted)"> / verified GPU-hr</span></h1>
      <div style="font-family:var(--mono);font-size:13px;color:var(--muted);margin-top:14px">SO-H100-DLV · ${q.admitted_transactions} settled transactions · ${q.unique_providers} providers · ±${fmtUsd(q.confidence_usd)}</div>
    </div>
    <div style="text-align:right;font-family:var(--mono);font-size:12px;color:var(--muted)">
      <div>${settlementBadge}</div>
      <div style="margin-top:10px">${rights(s.rights.rights_status)} rights</div>
      <div style="margin-top:10px">generated ${esc(s.generated_at)}</div>
      <div style="margin-top:6px">basis: ${esc(s.basis)}</div>
    </div>
  </header>

  <section>
    <div class="section-head"><div class="section-num">01 · The benchmark</div><h2>One number, built only from rentals that actually happened.</h2></div>
    <div class="redline"><b>Transactions only.</b> Offers, asks and published list prices are not admitted. Anyone can post any price; only a settled rental is evidence that compute changed hands at a price. The benchmark is the volume-weighted average price of verified, completed rentals.</div>
    <div class="note"><b>Why not Web2?</b> AWS / Azure / GCP / CoreWeave / Lambda publish list prices, and Vast.ai publishes offers — neither is transacted activity, and no public Web2 rental-transaction feed exists. So the transaction universe is on-chain DePIN settlement: Akash, io.net, Aethir.</div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">02 · History</div><h2>SO-H100-DLV over time.</h2></div>
    <div class="chart-card">
      <div class="chart-head"><span>SO-H100-DLV${data.history_illustrative ? " · illustrative backfill" : ""}</span><span>USD / verified GPU-hour</span></div>
      ${chart(data.history)}
    </div>
    ${data.history_illustrative ? '<div class="note"><b>Note:</b> history is an illustrative backfill around the current snapshot. Real history accrues as the worker persists 5-minute snapshots.</div>' : ""}
  </section>

  <section>
    <div class="section-head"><div class="section-num">03 · Quality + settlement</div><h2>Settlement-ready is a status, not a vibe.</h2></div>
    <div class="two">
      <div class="panel"><h3>VWAP quality metadata</h3>${qualityRows}</div>
      <div class="panel"><h3>Settlement-readiness checks</h3>
        <div class="table-wrap"><table><thead><tr><th>Requirement</th><th>Observed</th><th>Threshold</th><th>Status</th></tr></thead><tbody>${settlementRows}</tbody></table></div>
      </div>
    </div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">04 · Wash-trade defenses</div><h2>Fake transactions are the attack. These are the screens.</h2></div>
    <div class="table-wrap"><table><thead><tr><th>Control</th><th>Rule</th><th>Live value</th></tr></thead><tbody>${integrityRows}</tbody></table></div>
    <div class="note">Plus: minimum verification tier (L2 telemetry), independently-measured uptime required, minimum rental duration, and a price band at 0.4×–3.0× the transaction-set median to reject below-market wash prints and unit errors.</div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">05 · Sources &amp; provenance</div><h2>Transaction sources, and what's excluded.</h2></div>
    <div class="table-wrap"><table><thead><tr><th>Transaction source</th><th>Rights</th><th>Admitted / seen</th><th>Index use</th></tr></thead><tbody>${txnRows}</tbody></table></div>
    <div style="height:16px"></div>
    <div class="table-wrap"><table><thead><tr><th>Excluded source</th><th>Rights</th><th></th><th>Why excluded</th></tr></thead><tbody>${excludedRows}</tbody></table></div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">06 · Exclusions</div><h2>Rejected records are logged, never hidden.</h2></div>
    <div class="table-wrap"><table><thead><tr><th>Source</th><th>Kind</th><th>Reason</th><th>Detail</th></tr></thead><tbody>${exclusionRows}</tbody></table></div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">07 · Warnings &amp; governance</div><h2>The output explains itself.</h2></div>
    <div class="two">
      <div class="panel"><h3>Warnings</h3><ul class="warn-list">${warningRows}</ul></div>
      <div class="panel"><h3>Governance</h3>
        <div class="row"><span>methodology_version</span><b>${esc(s.governance.methodology_version)}</b></div>
        <div class="row"><span>change_policy</span><b>${esc(s.governance.change_policy)}</b></div>
        <div class="row"><span>emergency_policy</span><b>${esc(s.governance.emergency_policy)}</b></div>
        <div class="row"><span>restatement_policy</span><b>${esc(s.governance.restatement_policy)}</b></div>
      </div>
    </div>
  </section>

  <section>
    <div class="section-head"><div class="section-num">08 · Pyth-ready payload</div><h2>Designed for the publisher path, unsigned in MVP.</h2></div>
    <pre>${esc(JSON.stringify(s.pyth_payload, null, 2))}</pre>
  </section>

  <footer>Silicon Oracle · ${esc(s.index_family)} · transactions-only · dashboard_api_only · settlement_ready=${s.settlement_ready} · reference-snapshot data where live first-party pull was unavailable</footer>
</div></body></html>`;
}
