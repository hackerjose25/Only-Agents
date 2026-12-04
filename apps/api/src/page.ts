/**
 * The public page: live ENS discovery of both agents, how to buy a brief, the
 * x402 challenge, and the evidence-backed ledger. All dynamic values are
 * inserted with textContent; nothing from ENS or HCS is parsed as HTML.
 */

export interface PageContext {
  readonly briefPriceTinybars: bigint;
  readonly dataPriceTinybars: bigint;
  readonly topicId: string;
  readonly researchEnsName: string;
  readonly dataEnsName: string;
  readonly assets: readonly string[];
}

const hbar = (tinybars: bigint) => {
  const whole = tinybars / 100_000_000n;
  const frac = (tinybars % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

export function renderPage(ctx: PageContext): string {
  const config = JSON.stringify({
    topicId: ctx.topicId,
    assets: ctx.assets,
  }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OnlyAgents — an autonomous research business with open books</title>
<style>
:root{--ink:#14161a;--muted:#5d6470;--line:#e3e5e8;--paper:#fbfaf7;--card:#fff;--accent:#0b6e4f;--warn:#9a5b00;--bad:#a32020;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1040px;margin:0 auto;padding:40px 20px 80px}
header h1{font-size:2.1rem;margin:0 0 4px;letter-spacing:-.02em}header p{margin:0;color:var(--muted);max-width:720px}
.badges{margin-top:14px;display:flex;gap:8px;flex-wrap:wrap}.badge{font:12px var(--mono);border:1px solid var(--line);background:var(--card);padding:3px 8px;border-radius:999px}
section{margin-top:40px}h2{font-size:1.15rem;margin:0 0 12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px}
.card h3{margin:0 0 8px;font:600 1rem var(--mono)}dl{margin:0;display:grid;grid-template-columns:120px 1fr;gap:4px 10px;font-size:.9rem}dt{color:var(--muted)}dd{margin:0;word-break:break-all;font-family:var(--mono);font-size:.82rem}
ol.flow{padding-left:20px;margin:0}ol.flow li{margin:4px 0}
pre{background:#101317;color:#e8eaed;padding:14px;border-radius:8px;overflow:auto;font:13px/1.45 var(--mono)}
.totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px}.stat b{display:block;font:600 1.3rem var(--mono)}.stat span{color:var(--muted);font-size:.85rem}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);font-size:.85rem}th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{font-weight:600;color:var(--muted);background:#f4f3ef}
td.mono{font-family:var(--mono);font-size:.78rem;word-break:break-all}.ok{color:var(--accent)}.no{color:var(--bad)}.tag{font:11px var(--mono);padding:1px 6px;border-radius:4px;border:1px solid var(--line)}.tag.test{color:var(--warn)}
a{color:var(--accent)}button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--ink);background:var(--ink);color:#fff;cursor:pointer}select{font:inherit;padding:7px;border-radius:8px}
.note{color:var(--muted);font-size:.85rem}.err{color:var(--bad)}footer{margin-top:56px;color:var(--muted);font-size:.82rem;border-top:1px solid var(--line);padding-top:16px}
</style>
</head>
<body>
<main>
<header>
<h1>OnlyAgents</h1>
<p>An autonomous research business where the only employees are agents, and the books are open. The Research Agent sells market briefs on Hedera tokens for <b>${esc(hbar(ctx.briefPriceTinybars))} HBAR</b> through x402, buys its data from the Data Agent for <b>${esc(hbar(ctx.dataPriceTinybars))} HBAR</b>, pays for its own model inference, and publishes every business event to the Hedera Consensus Service.</p>
<div class="badges"><span class="badge">ENS identity · Sepolia</span><span class="badge">Payments + HCS · Hedera testnet</span><span class="badge">x402 exact · native HBAR</span></div>
</header>

<section>
<h2>1 · Agents, discovered live from ENS</h2>
<p class="note">Read from ENS text records on every page load. If resolution or validation fails, the agents stop: there is no fallback address.</p>
<div class="grid" id="agents"><div class="card">Resolving ${esc(ctx.researchEnsName)} and ${esc(ctx.dataEnsName)}…</div></div>
</section>

<section>
<h2>2 · Buy a brief</h2>
<div class="grid">
<div class="card">
<ol class="flow">
<li>Your client resolves <code>${esc(ctx.researchEnsName)}</code> and checks its records.</li>
<li>It requests a brief and receives HTTP 402 with a price, payee and network.</li>
<li>It refuses unless the payee and asset match ENS, then signs a native HBAR transfer.</li>
<li>The facilitator settles it; the agent confirms it on the Mirror Node before working.</li>
<li>The agent hires the Data Agent (found through ENS), pays it in HBAR, calls the model and delivers the brief.</li>
<li>If anything fails after you paid, you are refunded in HBAR.</li>
</ol>
</div>
<div class="card">
<p>With your own Hedera <b>testnet</b> account (free at <a href="https://portal.hedera.com" rel="noopener">portal.hedera.com</a>):</p>
<pre>git clone https://github.com/hackerjose25/Only-Agents
cd Only-Agents &amp;&amp; pnpm install
BUYER_ACCOUNT_ID=0.0.xxxx BUYER_PRIVATE_KEY=… \\
  pnpm buy HBAR</pre>
<p class="note">Your key stays on your machine. The client discovers the agent through ENS; it does not use this page's address.</p>
<p>See the live payment challenge:
<select id="asset"></select> <button id="challenge">Request without paying</button></p>
<pre id="challengeOut" hidden></pre>
</div>
</div>
</section>

<section>
<h2>3 · The books</h2>
<p class="note">Rebuilt from HCS topic <a href="https://hashscan.io/testnet/topic/${esc(ctx.topicId)}" rel="noopener">${esc(ctx.topicId)}</a> and re-verified against the Mirror Node on each load. Currencies are never added together.</p>
<div class="totals" id="totals"></div>
<div style="margin-top:16px;overflow:auto"><table><thead><tr><th>Job</th><th>Event</th><th>Amount</th><th>Evidence</th><th>Verified</th></tr></thead><tbody id="lines"><tr><td colspan="5">Loading ledger…</td></tr></tbody></table></div>
</section>

<footer>
Market data provided by <a href="https://www.coingecko.com" rel="noopener">CoinGecko</a> and <a href="https://www.saucerswap.finance" rel="noopener">SaucerSwap</a>. Testnet only: no amount here has real value. Briefs are written by a language model from the purchased data and are not financial advice. Inference is billed off-chain in USD by the model provider and is shown at list price from provider-reported tokens.
</footer>
</main>
<script>
const CONFIG = ${config};
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = String(text); if (cls) e.className = cls; return e; };
const link = (href, text) => { const a = el("a", text); a.href = href; a.rel = "noopener"; a.target = "_blank"; return a; };
const hbar = (t) => { const b = BigInt(t); const w = b / 100000000n; const f = (b % 100000000n).toString().padStart(8, "0").replace(/0+$/, ""); return (f ? w + "." + f : String(w)) + " HBAR"; };
const usd = (m) => "$" + (Number(m) / 1e6).toFixed(4) + " USD";

async function agents() {
  const box = document.getElementById("agents");
  try {
    const r = await fetch("/agents"); const j = await r.json();
    if (!r.ok) throw new Error(j.detail || "ENS discovery failed");
    box.textContent = "";
    for (const a of [j.research, j.data]) {
      const c = el("div", undefined, "card"); c.append(el("h3", a.name));
      const dl = el("dl");
      const row = (k, v) => { dl.append(el("dt", k)); const d = el("dd"); if (v instanceof Node) d.append(v); else d.textContent = v; dl.append(d); };
      row("role", a.context);
      row("endpoint", a.endpoint || "not set");
      row("capabilities", a.capabilities.join(", "));
      row("hedera", link("https://hashscan.io/testnet/account/" + a.hederaAccountId, a.hederaAccountId));
      row("payment", a.payment.protocol + " " + a.payment.scheme + " · " + a.payment.network + " · asset " + a.payment.asset);
      row("ENS", link("https://sepolia.app.ens.domains/" + a.name, "view records"));
      c.append(dl); box.append(c);
    }
  } catch (e) { box.textContent = ""; box.append(el("div", "ENS discovery failed: " + e.message + ". Agents are not hireable until it succeeds.", "card err")); }
}

async function ledger() {
  const totals = document.getElementById("totals"), body = document.getElementById("lines");
  try {
    const r = await fetch("/ledger"); const j = await r.json();
    if (!r.ok) throw new Error(j.detail || "ledger unavailable");
    totals.textContent = "";
    const stat = (v, label) => { const s = el("div", undefined, "stat"); s.append(el("b", v), el("span", label)); totals.append(s); };
    stat(hbar(j.external.revenueTinybars), "revenue from external customers (" + j.external.jobs + " jobs)");
    stat(hbar(j.external.dataCostTinybars), "paid to the Data Agent (external jobs)");
    stat(hbar(j.external.refundsTinybars), "refunded (external jobs)");
    stat(hbar(j.external.netBeforeFeesTinybars), "net HBAR before network fees (external jobs)");
    stat(usd(j.external.inferenceMicroUsd), "inference, billed off-chain (external jobs)");
    stat(hbar(j.networkFeesTinybars), "network fees paid by the Research Agent (" + j.networkFeeTransactions + " tx)");
    stat(hbar(j.test.netBeforeFeesTinybars), "net HBAR of builder test jobs (" + j.test.jobs + ", not revenue)");
    body.textContent = "";
    if (j.jobs.length === 0) { const tr = el("tr"); const td = el("td", "No paid jobs yet."); td.colSpan = 5; tr.append(td); body.append(tr); }
    for (const job of j.jobs.slice().reverse()) {
      for (const l of job.lines) {
        const tr = el("tr");
        const jc = el("td", job.jobId.slice(0, 8), "mono"); if (job.test) { jc.append(" ", el("span", "test", "tag test")); }
        tr.append(jc, el("td", l.eventType));
        tr.append(el("td", l.unit === "tinybar" ? hbar(l.amount) : l.unit === "micro-USD" ? usd(l.amount) + " (" + l.inference.inputTokens + " in / " + l.inference.outputTokens + " out tokens)" : "—", "mono"));
        const ev = el("td", undefined, "mono");
        if (l.consensusTimestamp) ev.append(link("https://hashscan.io/testnet/transaction/" + l.consensusTimestamp, l.transactionId));
        else if (l.inference) ev.append("provider request " + l.inference.providerRequestId);
        ev.append(el("br"), link("https://hashscan.io/testnet/topic/" + CONFIG.topicId, "HCS #" + l.hcsSequence));
        tr.append(ev);
        tr.append(l.verified === "not-applicable" ? el("td", "off-chain record") : el("td", l.verified ? "✔ Mirror Node" : "✘ " + (l.verificationNote || "unverified"), l.verified ? "ok" : "no"));
        body.append(tr);
      }
    }
  } catch (e) { body.textContent = ""; const tr = el("tr"); const td = el("td", "Ledger unavailable: " + e.message, "err"); td.colSpan = 5; tr.append(td); body.append(tr); }
}

const sel = document.getElementById("asset");
for (const a of CONFIG.assets) { const o = el("option", a); o.value = a; sel.append(o); }
document.getElementById("challenge").addEventListener("click", async () => {
  const out = document.getElementById("challengeOut"); out.hidden = false; out.textContent = "Requesting…";
  const r = await fetch("/research/brief?asset=" + encodeURIComponent(sel.value));
  const h = r.headers.get("PAYMENT-REQUIRED");
  let decoded = null; try { decoded = h ? JSON.parse(atob(h)) : null; } catch {}
  out.textContent = "HTTP " + r.status + "\\nPAYMENT-REQUIRED (decoded):\\n" + JSON.stringify(decoded, null, 2);
});
agents(); ledger();
</script>
</body>
</html>`;
}
