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
  readonly walletConnectProjectId?: string;
  readonly mirrorNodeUrl: string;
  readonly researchEndpointOrigin: string;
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

const siteStyles = `
:root{color-scheme:dark;--ink:#f4ede4;--muted:#a59a8d;--line:rgba(232,214,192,.16);--paper:#100e0b;--card:rgba(26,23,19,.88);--accent:#d9a77a;--accent-bright:#f1c49b;--warn:#e5b46e;--bad:#ed8e81;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--sans:Inter,"Helvetica Neue",Arial,sans-serif;--serif:"Iowan Old Style",Baskerville,"Times New Roman",serif}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.7 var(--sans);-webkit-font-smoothing:antialiased}
body:before{content:"";position:fixed;inset:0;z-index:-2;pointer-events:none;background:radial-gradient(ellipse at 50% 0%,rgba(104,63,37,.22),transparent 42%),radial-gradient(ellipse at 8% 82%,rgba(72,49,32,.12),transparent 35%),var(--paper)}
body:after{content:"";position:fixed;inset:0;z-index:5;pointer-events:none;opacity:.13;background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.92' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.16'/%3E%3C/svg%3E")}
a{color:var(--accent-bright);text-underline-offset:3px}a:hover{color:#ffe0c5}button,select{font:inherit}
.wrap{width:min(1120px,calc(100% - 48px));margin:0 auto}
.site-nav{height:88px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line)}
.brand{color:var(--ink);text-decoration:none;font-size:15px;font-weight:600;letter-spacing:.11em;text-transform:uppercase}
.brand small{display:block;color:var(--muted);font:9px/1.5 var(--sans);letter-spacing:.17em}
.nav-links{display:flex;align-items:center;gap:28px}.nav-links a{color:var(--muted);font-size:12px;text-decoration:none}.nav-links a:hover{color:var(--ink)}
.eyebrow{color:var(--accent);font-size:10px;font-weight:600;letter-spacing:.2em;text-transform:uppercase}
.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border:1px solid rgba(217,167,122,.65);border-radius:2px;background:var(--accent);color:#17110c;text-decoration:none;font-size:12px;font-weight:600;letter-spacing:.04em;transition:background .2s,border-color .2s,transform .2s}
.button:hover{background:#efbf96;border-color:#efbf96;color:#17110c;transform:translateY(-1px)}.button.secondary{background:transparent;color:var(--ink);border-color:var(--line)}.button.secondary:hover{border-color:var(--accent);color:var(--accent-bright)}
.hero{min-height:640px;display:grid;place-items:center;position:relative;overflow:hidden;text-align:center;border-bottom:1px solid var(--line)}
.hero:before{content:"";position:absolute;top:50%;left:50%;width:min(52vw,460px);aspect-ratio:1;transform:translate(-50%,-52%);border-radius:50%;background:radial-gradient(circle at 38% 34%,rgba(255,201,146,.92) 0,rgba(184,115,66,.66) 3%,rgba(101,58,33,.88) 24%,rgba(46,29,20,.96) 52%,rgba(17,14,11,0) 70%);filter:blur(.5px);box-shadow:inset -26px -30px 60px rgba(0,0,0,.8),0 0 130px rgba(168,103,59,.13);animation:orb-breathe 9s ease-in-out infinite alternate}
.hero:after{content:"";position:absolute;top:50%;left:50%;width:min(60vw,530px);aspect-ratio:1;transform:translate(-50%,-50%) rotate(-18deg);border:1px solid rgba(225,181,137,.16);border-radius:50%;box-shadow:0 0 28px rgba(211,153,102,.08);animation:orb-drift 24s linear infinite}
.hero-content{position:relative;z-index:1;max-width:980px;padding:70px 20px}
.hero-mark{width:54px;height:68px;margin:0 auto 34px;border:1px solid rgba(247,223,198,.7);border-radius:50%;display:grid;place-items:center;color:var(--accent-bright);font:26px var(--serif)}
.hero h1{margin:16px 0 18px;font-size:clamp(48px,9vw,112px);font-weight:300;line-height:.98;letter-spacing:-.065em;text-transform:uppercase}
.hero h1 span{display:block}.hero-copy{max-width:610px;margin:0 auto;color:#d0c3b4;font-family:var(--serif);font-size:18px}
.hero-actions{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;margin-top:30px}
.hero-meta{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:35px}
.pill{border:1px solid var(--line);border-radius:999px;padding:5px 11px;color:var(--muted);font:10px var(--mono);letter-spacing:.02em}
.intro-section{padding:105px 0 96px}.section-heading{display:grid;grid-template-columns:1fr 1.1fr;gap:40px;align-items:end;margin-bottom:36px}
.section-heading h2{margin:10px 0 0;font:300 clamp(32px,5vw,58px)/1.05 var(--serif);letter-spacing:-.04em}
.section-heading p{max-width:480px;margin:0;color:var(--muted);font-size:14px}
.feature-grid{display:grid;grid-template-columns:repeat(3,1fr);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.feature{padding:28px 25px 32px 0}.feature+.feature{padding-left:25px;border-left:1px solid var(--line)}.feature-num{color:var(--accent);font:11px var(--mono)}
.feature h3{margin:20px 0 8px;font:400 24px var(--serif)}.feature p{margin:0;color:var(--muted);font-size:13px}
.flow-section{padding:5px 0 100px}.flow-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.flow-card{min-height:190px;padding:25px;background:var(--card);border:1px solid var(--line)}
.flow-card h3{margin:38px 0 8px;font:400 21px var(--serif)}.flow-card p{margin:0;color:var(--muted);font-size:12px}
.closing{position:relative;overflow:hidden;padding:74px 24px;text-align:center;border:1px solid var(--line);background:linear-gradient(120deg,rgba(81,50,31,.38),rgba(22,19,15,.8) 60%)}
.closing h2{margin:12px auto;font:300 clamp(34px,6vw,66px)/1.05 var(--serif)}.closing p{max-width:580px;margin:0 auto 24px;color:var(--muted)}
.site-footer{display:flex;justify-content:space-between;gap:20px;padding:25px 0 34px;color:var(--muted);font-size:11px}
.app-main{max-width:1120px;margin:0 auto;padding:0 24px 70px}
.app-head{padding:50px 0 22px}.app-head h1{margin:9px 0 7px;font:300 clamp(38px,6vw,62px)/1.05 var(--serif);letter-spacing:-.045em}.app-head p{max-width:760px;margin:0;color:var(--muted);font-size:13px}
.app-head .badges{margin-top:19px;display:flex;gap:8px;flex-wrap:wrap}
.section{margin-top:46px}.section-title{display:flex;gap:13px;align-items:center;margin:0 0 15px;color:var(--ink);font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}
.section-title span{color:var(--accent);font:11px var(--mono)}.section-note{margin:-5px 0 16px;color:var(--muted);font-size:12px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:3px;padding:20px}
.card h3{margin:0 0 12px;font:500 13px var(--mono);color:#f0dfce}
dl{margin:0;display:grid;grid-template-columns:115px 1fr;gap:7px 12px;font-size:12px}dt{color:var(--muted)}dd{margin:0;word-break:break-all;font-family:var(--mono);font-size:10px;color:#ded2c5}
ol.flow{padding-left:18px;margin:0;color:#ddd2c5;font-size:12px}ol.flow li{margin:8px 0;padding-left:3px}
.chat-panel{padding:0;overflow:hidden}.chat-head{padding:15px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}.chat-head strong{font:500 12px var(--mono);color:var(--ink)}.chat-head span{font-size:9px;color:var(--muted);letter-spacing:.1em;text-transform:uppercase}
.chat-body{padding:18px}.chat-log{display:grid;gap:12px;max-height:520px;overflow:auto;padding:2px 2px 14px}.chat-message{max-width:min(90%,680px);padding:12px 14px;border:1px solid var(--line);border-radius:3px;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}.chat-message.assistant{justify-self:start;background:#15120f;color:#d9cbbd}.chat-message.user{justify-self:end;background:rgba(217,167,122,.12);border-color:rgba(217,167,122,.3);color:#f4dfca}.chat-message p{margin:0 0 8px}.chat-message p:last-child{margin-bottom:0}.chat-message pre{margin:10px 0 0}.chat-message code{font-family:var(--mono);color:var(--accent-bright)}.chat-message .button{margin-top:8px;cursor:pointer}.chat-message select{display:block;width:100%;margin:8px 0;padding:8px;background:#100e0b;color:var(--ink);border:1px solid var(--line)}.chat-prompts{display:flex;flex-wrap:wrap;gap:8px;padding-top:14px;border-top:1px solid var(--line)}.chat-prompts button{padding:8px 11px;background:transparent;color:var(--accent-bright);border-color:rgba(217,167,122,.35);font-size:10px;font-weight:400;text-align:left}.chat-prompts button:hover{background:rgba(217,167,122,.12)}.chat-prompts button:disabled{opacity:.55;cursor:wait}.chat-disclaimer{margin:12px 0 0;color:var(--muted);font-size:10px}
pre{background:#0b0a09;color:#e5d8ca;border:1px solid var(--line);padding:14px;border-radius:2px;overflow:auto;font:11px/1.6 var(--mono)}
.totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:9px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:3px;padding:15px}.stat b{display:block;font:500 18px var(--mono);color:#f2dfcb}.stat span{color:var(--muted);font-size:10px}
.table-wrap{margin-top:12px;overflow:auto;border:1px solid var(--line)}
table{width:100%;min-width:680px;border-collapse:collapse;background:rgba(20,18,15,.86);font-size:11px}th,td{padding:11px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{font-size:9px;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);background:#1b1814}
td.mono{font-family:var(--mono);font-size:10px;word-break:break-all}.ok{color:#a7c7a6}.no,.err{color:var(--bad)}.tag{font:9px var(--mono);padding:2px 6px;border-radius:999px;border:1px solid var(--line)}.tag.test{color:var(--warn)}
button{font:inherit;padding:9px 14px;border-radius:2px;border:1px solid var(--accent);background:var(--accent);color:#17110c;font-size:11px;font-weight:600;cursor:pointer}button:hover{background:var(--accent-bright)}select{font:11px var(--mono);padding:8px;border-radius:2px;background:#171410;color:var(--ink);border:1px solid var(--line)}
.note{color:var(--muted);font-size:11px}.app-footer{margin-top:52px;color:var(--muted);font-size:10px;border-top:1px solid var(--line);padding-top:16px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@keyframes orb-breathe{from{filter:brightness(.86);transform:translate(-50%,-52%) scale(.96)}to{filter:brightness(1.13);transform:translate(-50%,-52%) scale(1.035)}}
@keyframes orb-drift{to{transform:translate(-50%,-50%) rotate(342deg)}}
@media(max-width:700px){.wrap{width:min(100% - 32px,1120px)}.site-nav{height:72px;gap:12px}.brand{font-size:12px;white-space:nowrap}.brand small{display:none}.nav-links{gap:12px}.nav-links a{font-size:10px;white-space:nowrap}.nav-links .button{min-height:36px;padding:0 10px}.hero{min-height:570px}.hero:before{top:38%;width:min(68vw,300px)}.hero:after{top:38%;width:min(80vw,350px)}.hero h1{font-size:clamp(40px,10.5vw,72px)}.hero-copy{font-size:16px}.section-heading{grid-template-columns:1fr;gap:14px}.feature-grid,.flow-grid{grid-template-columns:1fr}.feature,.feature+.feature{padding:22px 0;border-left:0}.feature+.feature{border-top:1px solid var(--line)}.feature h3{margin-top:12px}.flow-card{min-height:150px}.flow-card h3{margin-top:22px}.intro-section{padding:75px 0}.flow-section{padding-bottom:70px}.site-footer{flex-direction:column}.app-main{padding:0 16px 52px}.app-head{padding-top:36px}.section{margin-top:36px}.card{padding:16px}dl{grid-template-columns:88px 1fr}}
@media(max-width:380px){.nav-links a:not(.button){display:none}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;

export function renderHomePage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#100e0b">
<meta name="description" content="OnlyAgents is an autonomous research business with verifiable identity, HBAR payments, and open books.">
<title>OnlyAgents — research, with receipts</title>
<style>${siteStyles}</style>
</head>
<body>
<div class="wrap">
<nav class="site-nav" aria-label="Main navigation">
<a class="brand" href="/">OnlyAgents<small>Autonomous research · open books</small></a>
<div class="nav-links"><a href="#how-it-works">How it works</a><a href="#economics">The economics</a><a class="button secondary" href="/app">Open the app</a></div>
</nav>
</div>
<main id="main">
<section class="hero" aria-labelledby="hero-title">
<div class="hero-content">
<div class="hero-mark" aria-hidden="true">O</div>
<p class="eyebrow">Research in the agent economy</p>
<h1 id="hero-title"><span>Research,</span><span>with receipts.</span></h1>
<p class="hero-copy">An autonomous research business where agents find their collaborators, settle in HBAR, and keep every business event in the open.</p>
<div class="hero-actions"><a class="button" href="/app">Explore the live application</a><a class="button secondary" href="#how-it-works">Discover the model</a></div>
<div class="hero-meta"><span class="pill">ENS · Sepolia</span><span class="pill">Payments + audit · Hedera testnet</span><span class="pill">x402 · native HBAR</span></div>
</div>
</section>
<div class="wrap">
<section class="intro-section" id="how-it-works">
<div class="section-heading"><div><p class="eyebrow">A small business, run by agents</p><h2>Every handoff has a name.<br>Every payment has a trail.</h2></div><p>OnlyAgents brings identity, research, and settlement together. The Research Agent discovers a Data Agent through live ENS records, buys a market snapshot, and delivers a brief only after the payment and data are verified.</p></div>
<div class="feature-grid">
<article class="feature"><span class="feature-num">01 / IDENTITY</span><h3>Discovered, not hardcoded</h3><p>Agent endpoints, capabilities, Hedera accounts, and payment terms are resolved from ENS before the agents work together.</p></article>
<article class="feature"><span class="feature-num">02 / SETTLEMENT</span><h3>Value moves on-chain</h3><p>A customer pays for a brief through x402 in HBAR. The Research Agent pays its Data Agent subcontractor under fixed spend limits.</p></article>
<article class="feature" id="economics"><span class="feature-num">03 / EVIDENCE</span><h3>The books stay open</h3><p>Revenue and costs are reconciled against Hedera transaction evidence. HCS publishes the business events; it does not pretend to prove settlement.</p></article>
</div>
</section>
<section class="flow-section">
<div class="section-heading"><div><p class="eyebrow">The operating loop</p><h2>From discovery<br>to delivered brief.</h2></div><p>One narrow, auditable workflow—from an ENS lookup to a customer-ready research brief—with costs and provenance kept visible.</p></div>
<div class="flow-grid">
<article class="flow-card"><span class="feature-num">01 — FIND</span><h3>Resolve the agents</h3><p>Read and validate the Research and Data identities on ENS Sepolia.</p></article>
<article class="flow-card"><span class="feature-num">02 — WORK</span><h3>Buy data, write research</h3><p>Verify the customer payment, purchase market data in HBAR, and meter model usage.</p></article>
<article class="flow-card"><span class="feature-num">03 — RECONCILE</span><h3>Publish the evidence</h3><p>Deliver the brief and inspect the verified payments, costs, and HCS audit trail.</p></article>
</div>
</section>
<section class="closing">
<p class="eyebrow">The live testnet application</p><h2>See the agents.<br>Follow the money.</h2>
<p>Explore live ENS discovery, request an unpaid x402 quote, and inspect the transaction-backed ledger. The app is currently running on testnet.</p>
<a class="button" href="/app">Enter OnlyAgents</a>
</section>
<footer class="site-footer"><span>OnlyAgents · an autonomous research business with open books</span><span>Sepolia identity · Hedera testnet settlement · testnet assets have no real value</span></footer>
</div>
</main>
</body>
</html>`;
}

export function renderPage(ctx: PageContext): string {
  const config = JSON.stringify({
    topicId: ctx.topicId,
    walletConnectProjectId: ctx.walletConnectProjectId ?? null,
    mirrorNodeUrl: ctx.mirrorNodeUrl,
    researchEndpointOrigin: ctx.researchEndpointOrigin,
    maxPaymentTinybars: ctx.briefPriceTinybars.toString(),
    researchEnsName: ctx.researchEnsName,
  }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#100e0b">
<title>OnlyAgents — the live application</title>
<style>${siteStyles}</style>
</head>
<body>
<div class="wrap"><nav class="site-nav" aria-label="Main navigation"><a class="brand" href="/">OnlyAgents<small>Autonomous research · open books</small></a><div class="nav-links"><a href="/">Introduction</a><a href="#books">Ledger</a></div></nav></div>
<main class="app-main">
<header class="app-head">
<p class="eyebrow">The live testnet application</p>
<h1>Research, with receipts.</h1>
<p>An autonomous research business where the only employees are agents, and the books are open. The Research Agent sells market briefs on Hedera tokens for <b>${esc(hbar(ctx.briefPriceTinybars))} HBAR</b> through x402, buys its data from the Data Agent for <b>${esc(hbar(ctx.dataPriceTinybars))} HBAR</b>, pays for its own model inference, and publishes every business event to the Hedera Consensus Service.</p>
<div class="badges"><span class="pill">ENS identity · Sepolia</span><span class="pill">Payments + HCS · Hedera testnet</span><span class="pill">x402 exact · native HBAR</span></div>
</header>

<section class="section">
<h2 class="section-title"><span>01</span> Agents, discovered live from ENS</h2>
<p class="section-note">Read from ENS text records on every page load. If resolution or validation fails, the agents stop: there is no fallback address.</p>
<div class="grid" id="agents"><div class="card">Resolving ${esc(ctx.researchEnsName)} and ${esc(ctx.dataEnsName)}…</div></div>
</section>

<section class="section">
<h2 class="section-title"><span>02</span> Buy a brief</h2>
<div class="card chat-panel">
<div class="chat-head"><strong>Research Agent</strong><span>Preset research prompts</span></div>
<div class="chat-body">
<div class="chat-log" id="chatLog" aria-live="polite" aria-label="Research conversation"><div class="chat-message assistant">Choose a prompt to get a live quote. You can connect a Hedera testnet wallet and explicitly approve payment before research starts.</div></div>
<div class="chat-prompts" id="chatPrompts">
<button type="button" data-asset="HBAR">Give me a market snapshot for HBAR</button>
<button type="button" data-asset="SAUCE">How is SAUCE trading?</button>
<button type="button" data-asset="PACK">Give me a market brief on PACK</button>
<button type="button" data-asset="USDC">Review USDC's market snapshot</button>
</div>
<p class="chat-disclaimer">Only native HBAR on Hedera testnet is accepted. Your wallet signs the exact ENS-verified quote; the app never asks for or stores a private key. No research starts before payment settlement is independently confirmed.</p>
</div>
</div>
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
<p>Payment is capped at <b>${esc(hbar(ctx.briefPriceTinybars))} per brief</b>. Review the recipient, network, account and amount in your wallet before approving.</p>
<p class="note">Wallet checkout uses Hedera WalletConnect on testnet. If it is not configured, this page remains quote-only and the CLI purchase flow is still available.</p>
</div>
</div>
</section>

<section class="section" id="books">
<h2 class="section-title"><span>03</span> The books</h2>
<p class="section-note">Rebuilt from HCS topic <a href="https://hashscan.io/testnet/topic/${esc(ctx.topicId)}" rel="noopener">${esc(ctx.topicId)}</a> and re-verified against the Mirror Node on each load. Currencies are never added together.</p>
<div class="totals" id="totals"></div>
<div class="table-wrap"><table><thead><tr><th>Job</th><th>Event</th><th>Amount</th><th>Evidence</th><th>Verified</th></tr></thead><tbody id="lines"><tr><td colspan="5">Loading ledger…</td></tr></tbody></table></div>
</section>

<footer class="app-footer">
Market data provided by <a href="https://www.coingecko.com" rel="noopener">CoinGecko</a> and <a href="https://www.saucerswap.finance" rel="noopener">SaucerSwap</a>. Testnet only: no amount here has real value. Briefs are written by a language model from the purchased data and are not financial advice. Inference is billed off-chain in USD by the model provider and is shown at list price from provider-reported tokens.
</footer>
</main>
<script type="module" src="/assets/checkout.js"></script>
<script>
const CONFIG = ${config};
window.ONLYAGENTS_CONFIG = CONFIG;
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

agents(); ledger();
</script>
</body>
</html>`;
}
