/* What a browser sees: the landing page at / and the Proteus page at /configure. Apps never see these: they ask for
   /manifest.json, or for / without text/html in their Accept (src/index.js).
   Both pages share one look, a storage jar's clay and ink (a pithos is one), dark or light as the device is set, and
   hold everything they need: no fonts, scripts or images from anywhere else. Neither page ever shows a person's link,
   Proteus or secret. */

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

const PITHOS_REPO = 'https://github.com/miraclx/pithos';
const PROTEUS_REPO = 'https://github.com/miraclx/proteus';
const AIOHUB_REPO = 'https://github.com/miraclx/aiohub';

/* The jar: wide mouth, round belly, a strip of film around it, a frame showing play. clip: an id unique on the page. */
const jar = (clip) => `<svg class="jar" viewBox="0 0 200 240" role="img" aria-label="A clay storage jar wrapped in a strip of film">
<defs>
<linearGradient id="${clip}-clay" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--clay-dark)"/><stop offset=".42" stop-color="var(--clay)"/><stop offset="1" stop-color="var(--clay-deep)"/></linearGradient>
<clipPath id="${clip}"><path d="M68 42C42 56 24 88 25 128c1 42 30 78 57 93h36c27-15 56-51 57-93 1-40-17-72-43-86Z"/></clipPath>
</defs>
<path d="M68 42C42 56 24 88 25 128c1 42 30 78 57 93h36c27-15 56-51 57-93 1-40-17-72-43-86Z" fill="url(#${clip}-clay)"/>
<g clip-path="url(#${clip})">
<path d="M10 74q9-7 18 0t18 0 18 0 18 0 18 0 18 0 18 0 18 0 18 0 18 0" fill="none" stroke="var(--clay-line)" stroke-width="3" stroke-linecap="round"/>
<path d="M10 186q9-7 18 0t18 0 18 0 18 0 18 0 18 0 18 0 18 0 18 0 18 0" fill="none" stroke="var(--clay-line)" stroke-width="3" stroke-linecap="round"/>
<rect x="0" y="100" width="200" height="56" fill="var(--film)"/>
<g fill="var(--film-hole)">${[...Array(12)].map((_, n) => `<rect x="${6 + n * 17}" y="104" width="9" height="6" rx="1.5"/><rect x="${6 + n * 17}" y="146" width="9" height="6" rx="1.5"/>`).join('')}</g>
<g fill="var(--frame)"><rect x="18" y="115" width="44" height="26" rx="3" opacity=".55"/><rect x="70" y="115" width="60" height="26" rx="3"/><rect x="138" y="115" width="44" height="26" rx="3" opacity=".55"/></g>
<path d="M94 121l14 7-14 7Z" fill="var(--film)"/>
</g>
<path d="M66 44c4 6 64 6 68 0l-6-10H72Z" fill="var(--clay-deep)"/>
<ellipse cx="100" cy="32" rx="40" ry="8" fill="var(--clay)"/>
<ellipse cx="100" cy="32" rx="30" ry="5" fill="var(--clay-mouth)"/>
<path d="M84 221h32l4 9H80Z" fill="var(--clay-deep)"/>
</svg>`;

/* The look both pages share. Terracotta and ochre on warm ink by night, the same on parchment by day. */
const BASE_STYLE = `
:root {color-scheme: light dark;
  --bg: #120d0a; --bg-glow: #2a160c; --surface: #1c1410; --surface-2: #241a14; --line: #3a2b21; --text: #f5ebdf; --muted: #bba795;
  --accent: #ec7a45; --accent-ink: #1a0d06; --ochre: #e8b75c; --ok: #8fd6a2; --bad: #ff9b86; --field: #0e0a08;
  --clay: #d9693a; --clay-dark: #a8461f; --clay-deep: #7b3014; --clay-line: #f0a070; --clay-mouth: #3a1608;
  --film: #1a110c; --film-hole: #d9693a; --frame: #e8b75c;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
@media (prefers-color-scheme: light) {:root {
  --bg: #f7efe4; --bg-glow: #f3d9bf; --surface: #fffaf3; --surface-2: #fbf2e6; --line: #e6d5c1; --text: #2a1c13; --muted: #75604f;
  --accent: #b3471f; --accent-ink: #fff; --ochre: #9a6a12; --ok: #1d7a48; --bad: #b3261e; --field: #fff;
  --clay: #cf6234; --clay-dark: #a3441d; --clay-deep: #7b3014; --clay-line: #f2b083; --clay-mouth: #4a1d0b;
  --film: #2a1c13; --film-hole: #f7efe4; --frame: #f0c46e}}
* {box-sizing: border-box}
html {-webkit-text-size-adjust: 100%}
body {margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased}
a {color: var(--accent); text-underline-offset: 3px}
p {margin: 10px 0}
b {font-weight: 650}
.key {height: 14px; background: var(--accent); opacity: .85;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='14'%3E%3Cpath d='M0 13H28M3 13V1H17V9H9V5H13' fill='none' stroke='black' stroke-width='2'/%3E%3C/svg%3E") repeat-x left / 28px 14px;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='14'%3E%3Cpath d='M0 13H28M3 13V1H17V9H9V5H13' fill='none' stroke='black' stroke-width='2'/%3E%3C/svg%3E") repeat-x left / 28px 14px}
.wrap {max-width: 1040px; margin: 0 auto; padding: 0 22px}
.eyebrow {font: 600 12px/1 var(--mono); letter-spacing: .16em; text-transform: uppercase; color: var(--ochre); margin: 0 0 14px}
h1, h2, h3 {font-family: var(--serif); font-weight: 600; letter-spacing: -.01em; line-height: 1.1}
h2 {font-size: clamp(28px, 5vw, 40px); margin: 0 0 14px}
h3 {font-size: 21px; margin: 0 0 6px}
.muted {color: var(--muted)}
.small {font-size: 14px}
.button {display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 46px; padding: 11px 20px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--surface-2); color: var(--text); font: 600 15px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  text-decoration: none; cursor: pointer; transition: transform .15s ease, border-color .15s ease}
.button:hover {border-color: var(--accent); transform: translateY(-1px)}
.button:focus-visible, input:focus-visible {outline: 3px solid var(--ochre); outline-offset: 2px}
.button.primary {background: var(--accent); border-color: var(--accent); color: var(--accent-ink)}
.button svg {width: 17px; height: 17px; flex: none}
.button:disabled {opacity: .55; cursor: default; transform: none}
.actions {display: flex; flex-wrap: wrap; gap: 10px; align-items: center}
code, pre {font-family: var(--mono)}
p code, li code {font-size: .88em; padding: 1px 6px; border-radius: 6px; background: var(--surface-2); border: 1px solid var(--line); overflow-wrap: anywhere}
pre {margin: 16px 0; padding: 16px 18px; border-radius: 14px; background: var(--field); border: 1px solid var(--line); overflow-x: auto; font-size: 14px; line-height: 1.7}
pre .prompt {color: var(--ochre); user-select: none}
.card {background: var(--surface); border: 1px solid var(--line); border-radius: 20px; padding: 22px}
@media (prefers-reduced-motion: reduce) {* {transition: none !important; animation: none !important}}`;

const GITHUB_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2.5v11l9.5-5.5Z"/></svg>';
const COPY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3"/></svg>';
const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M22 12C12 17 7 28 8 41c1 11 9 18 16 21h16c7-3 15-10 16-21 1-13-4-24-14-29Z" fill="#d9693a"/><rect x="4" y="31" width="56" height="13" fill="#1a110c"/><path d="M29 34l7 3.5-7 3.5Z" fill="#e8b75c"/><ellipse cx="32" cy="10" rx="13" ry="4" fill="#d9693a"/></svg>')}`;

const head = (title, description) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#120d0a" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#f7efe4" media="(prefers-color-scheme: light)">
<link rel="icon" href="${FAVICON}">`;

/* ---------- the landing page ---------- */
/* What Pithos is, how to add it, what a person's Proteus adds and how little it is needed, and how to run one's own.
   origin: where this Pithos runs, so the install link and Stremio's button name this one. version: the manifest's. */
export function landingPage(origin, version) {
  const link = `${origin}/manifest.json`, stremio = link.replace(/^https?:/, 'stremio:');
  return `${head('Pithos: MovieBox films and series in Stremio, AIOStreams and AIOHub', 'Add Pithos to Stremio, AIOStreams or AIOHub and every film or series you open lists MovieBox’s copies of it, every quality and language, playing straight from MovieBox.')}
<style>${BASE_STYLE}
.hero {position: relative; overflow: hidden; background: radial-gradient(1100px 520px at 78% 18%, var(--bg-glow), transparent 62%)}
.hero .wrap {display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, .7fr); gap: 32px; align-items: center; padding-top: 64px; padding-bottom: 64px}
.wordmark {font: 600 15px/1 var(--mono); letter-spacing: .3em; text-transform: uppercase; color: var(--muted); margin: 0 0 28px; display: flex; gap: 12px; align-items: center}
.wordmark span {color: var(--ochre)}
h1 {font-size: clamp(42px, 7.4vw, 76px); line-height: 1; letter-spacing: -.025em; margin: 0 0 22px; text-wrap: balance}
h1 em {font-style: italic; color: var(--accent)}
.lead {font-size: clamp(18px, 2.3vw, 21px); line-height: 1.55; color: var(--muted); max-width: 34em; margin: 0 0 30px}
.lead b {color: var(--text)}
.jar {width: 100%; max-width: 360px; height: auto; justify-self: center; filter: drop-shadow(0 30px 50px rgba(0,0,0,.35))}
.gets {display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: 20px; overflow: hidden}
.gets > div {background: var(--surface); padding: 22px 22px 24px}
.gets b {display: block; font-family: var(--serif); font-size: 19px; font-weight: 600; margin-bottom: 4px}
.gets span {color: var(--muted); font-size: 14.5px; line-height: 1.5}
section.block {padding: 84px 0 0}
.linkbox {display: flex; align-items: stretch; gap: 8px; margin: 22px 0 18px; padding: 8px; border-radius: 18px; background: var(--field); border: 1px solid var(--line)}
.linkbox code {flex: 1; min-width: 0; align-self: center; padding: 6px 10px; font-size: 15px; overflow-wrap: anywhere}
.apps {display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 26px}
.apps .card {padding: 20px 20px 22px}
.apps .card p {margin: 0; color: var(--muted); font-size: 15px}
.apps .card b {color: var(--text)}
.split {display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: 48px; align-items: start}
.compare {display: grid; grid-template-columns: 1fr 1fr; gap: 14px}
.compare .card {padding: 20px}
.compare .with {border-color: var(--accent); background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 10%, var(--surface)), var(--surface))}
.compare h3 {font-size: 19px; margin-bottom: 12px}
.compare ul {list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: 15px; line-height: 1.45}
.compare li {display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 8px}
.compare li::before {content: ""; width: 8px; height: 8px; margin-top: 7px; border-radius: 2px; background: var(--ochre); transform: rotate(45deg)}
.compare .with li.plus::before {background: var(--accent)}
.compare small {display: block; color: var(--muted); font-size: 13.5px}
.notes {display: grid; gap: 14px; margin-top: 22px}
.notes p {margin: 0; padding-left: 16px; border-left: 2px solid var(--line); color: var(--muted); font-size: 15px}
.notes b {color: var(--text)}
.own {margin-top: 84px; border-radius: 28px; padding: clamp(24px, 5vw, 48px); background: var(--surface); border: 1px solid var(--line); display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 36px; align-items: center}
.own pre {margin: 0}
footer {margin-top: 84px; padding: 28px 0 40px; border-top: 1px solid var(--line)}
footer .wrap {display: flex; flex-wrap: wrap; gap: 10px 22px; align-items: center; color: var(--muted); font-size: 14px}
footer a {color: var(--muted); font-weight: 600; text-decoration: none}
footer a:hover {color: var(--text)}
footer .spacer {flex: 1}
#copied {min-height: 20px; margin: 0; font-size: 14px; color: var(--ok)}
@media (max-width: 900px) {
  .gets {grid-template-columns: 1fr 1fr}
  .apps {grid-template-columns: 1fr}
  .split, .own {grid-template-columns: 1fr; gap: 26px}
}
@media (max-width: 640px) {
  .hero .wrap {grid-template-columns: 1fr; padding-top: 28px; padding-bottom: 44px; gap: 0}
  .jar {order: -1; max-width: 150px; justify-self: start; margin: 0 0 6px -8px}
  .wordmark {margin-bottom: 18px}
  .compare {grid-template-columns: 1fr}
  .gets > div {padding: 16px 14px 18px}
  .gets b {font-size: 17px}
  .gets span {font-size: 13.5px}
  .linkbox {flex-direction: column}
  .linkbox .button {width: 100%}
  .actions .button {flex: 1 1 auto}
  section.block {padding-top: 64px}
}
</style></head><body>
<div class="key" aria-hidden="true"></div>
<header class="hero"><div class="wrap">
<div>
<p class="wordmark">Pithos <span>·</span> v${escapeHtml(version)}</p>
<h1>MovieBox, in the app you <em>already</em> watch in.</h1>
<p class="lead">Add Pithos to <b>Stremio</b>, <b>AIOStreams</b> or <b>AIOHub</b>, and every film or series you open lists MovieBox’s copies of it beside your other streams, best quality first, playing straight from MovieBox.</p>
<div class="actions"><a class="button primary" href="${escapeHtml(stremio)}">${PLAY_ICON}Install in Stremio</a><a class="button" href="#add">Other apps</a></div>
</div>
${jar('jar-hero')}
</div></header>
<div class="wrap"><div class="gets">
<div><b>Every quality</b><span>Each resolution MovieBox has, from 4K down, the best on top.</span></div>
<div><b>Every language</b><span>Each audio MovieBox has, the original first and each dub named, so your app picks yours.</span></div>
<div><b>Subtitles</b><span>MovieBox’s own for each file, in every language it has them.</span></div>
<div><b>Ready at once</b><span>Add the link, open a title, press play.</span></div>
</div></div>

<main class="wrap">
<section class="block" id="add">
<p class="eyebrow">Add it</p>
<h2>One link, any app that takes addons</h2>
<p class="muted">This is the whole setup. Copy it once and paste it wherever you watch.</p>
<div class="linkbox"><code id="link">${escapeHtml(origin)}<wbr>/manifest.json</code><button id="copy" class="button" type="button" data-link="${escapeHtml(link)}">${COPY_ICON}Copy link</button></div>
<p id="copied" role="status"></p>
<div class="apps">
<div class="card"><h3>Stremio</h3><p>Press <b>Install in Stremio</b> above, on the device Stremio is on. Or paste the link into the search box on Stremio’s <b>Addons</b> page.</p></div>
<div class="card"><h3>AIOStreams</h3><p>Open <b>Addons</b>, choose <b>Add it by URL</b> under the Marketplace, and paste the link as its manifest URL.</p></div>
<div class="card"><h3>AIOHub</h3><p>In your hub’s sources, paste the link under <b>+ Add a source by link</b>. The hub names it from the link.</p></div>
</div>
</section>

<section class="block split" id="proteus">
<div>
<p class="eyebrow">Optional · Proteus</p>
<h2>A little more, from a computer of yours</h2>
<p class="muted">Pithos runs on Cloudflare and finds everything above through MovieBox’s TV app. MovieBox’s phone app and website know a little more, and they answer home networks while turning Cloudflare away.</p>
<p class="muted"><a href="${PROTEUS_REPO}">Proteus</a> is a small relay you run on a computer at home. Add yours, and your own Pithos link asks those two through it.</p>
<div class="actions" style="margin-top: 22px"><a class="button primary" href="/configure">Make your Proteus link</a><a class="button" href="${PROTEUS_REPO}">${GITHUB_ICON}Get Proteus</a></div>
</div>
<div>
<div class="compare">
<div class="card"><h3>The plain link</h3><ul>
<li>Films and series from MovieBox’s TV app</li>
<li>Every quality, language and subtitle it has</li>
<li>Sizes for every film</li>
<li>Sizes for episodes someone’s Proteus has already sized</li>
</ul></div>
<div class="card with"><h3>Your Proteus link</h3><ul>
<li>Everything the plain link has</li>
<li class="plus"><span>The few titles the TV app leaves out<small>About 1 title in 100, found through MovieBox’s phone app</small></span></li>
<li class="plus"><span>Sizes for every episode<small>From MovieBox’s website, so size limits work on series too</small></span></li>
</ul></div>
</div>
<div class="notes">
<p><b>Your computer carries lookups only,</b> once for each title or episode. Video still comes straight from MovieBox to your app.</p>
<p><b>When it sleeps, your link plays like the plain one,</b> and picks the extras back up when it wakes. Pithos waits for it a few seconds at most.</p>
<p><b>What it finds is shared.</b> A title or episode it finds is kept for a week for everyone on this Pithos.</p>
</div>
</div>
</section>

<section class="own" id="run">
<div>
<p class="eyebrow">Open source</p>
<h2>Run your own Pithos</h2>
<p class="muted">Pithos is one small Cloudflare Worker, free to copy under MIT or Apache-2.0. A free Cloudflare account runs it, with nothing else to host.</p>
<p class="muted small">To let your copy make Proteus links, give it a <code>CONFIG_KEY</code> before you deploy: any long random text, with <code>npx wrangler secret put CONFIG_KEY</code>. Everything else works without it.</p>
<div class="actions" style="margin-top: 20px"><a class="button" href="${PITHOS_REPO}">${GITHUB_ICON}Pithos on GitHub</a></div>
</div>
<pre><code><span class="prompt">$ </span>git clone ${PITHOS_REPO}
<span class="prompt">$ </span>cd pithos
<span class="prompt">$ </span>npx wrangler deploy</code></pre>
</section>
</main>

<footer><div class="wrap">
<span>Pithos ${escapeHtml(version)}</span>
<a href="${PITHOS_REPO}">GitHub</a>
<a href="${PROTEUS_REPO}">Proteus</a>
<a href="${AIOHUB_REPO}">AIOHub</a>
<a href="/configure">Make a Proteus link</a>
<span class="spacer"></span>
<span>MovieBox films and series for your apps</span>
</div></footer>
<script>
const copied = document.getElementById('copied'), link = document.getElementById('copy').dataset.link;
document.getElementById('copy').onclick = async () => {
  try {await navigator.clipboard.writeText(link); copied.textContent = 'Copied. Paste it in your app.';}
  catch {getSelection().selectAllChildren(document.getElementById('link')); copied.textContent = 'Selected. Copy it from here.';}
};
</script>
</body></html>`;
}

/* ---------- /configure: a person's own link, with their Proteus ---------- */
/* No link, Proteus details or secret are ever put in the page: the link it makes is shown from the answer only. */
export const configurePage = (origin) => `${head('Pithos: add your Proteus', 'Make a Pithos install link that also asks MovieBox through your own Proteus.')}
<style>${BASE_STYLE}
main {max-width: 700px; margin: 0 auto; padding: 36px 22px 56px}
.back {display: inline-flex; align-items: center; gap: 10px; font: 600 13px/1 var(--mono); letter-spacing: .26em; text-transform: uppercase; color: var(--muted); text-decoration: none; margin-bottom: 30px}
.back:hover {color: var(--text)}
.back svg.jar {width: 26px; filter: none}
h1 {font-size: clamp(36px, 7vw, 52px); margin: 0 0 16px; letter-spacing: -.02em}
.card {margin: 22px 0}
label {display: block; font-weight: 650; font-size: 14px; margin: 14px 0 6px}
label:first-child {margin-top: 0}
input {width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: inherit}
.actions {margin-top: 18px}
code.link {display: block; overflow-wrap: anywhere; padding: 14px; margin: 12px 0 0; border-radius: 12px; border: 1px solid var(--line); background: var(--field); font-size: 13px; line-height: 1.5}
.status {min-height: 22px; margin-top: 12px; font-size: 14px; color: var(--muted)} .ok {color: var(--ok)} .bad {color: var(--bad)} [hidden] {display: none}
</style></head><body>
<div class="key" aria-hidden="true"></div>
<main>
<a class="back" href="/">${jar('jar-back')}Pithos</a>
<h1>Add your Proteus</h1>
<p>Pithos plays MovieBox films and series by itself, through MovieBox’s TV app. If you run <a href="https://github.com/miraclx/proteus">Proteus</a> on a computer of yours, your own link can also find the few titles the TV app leaves out, about 1 title in 100, and give every episode its file size.</p>
<p class="muted small">Only those lookups go through your computer, once for each title or episode, and video plays straight from MovieBox. When the computer is asleep or off, your link plays like the plain one.</p>
<div class="card">
<label for="url">Proteus URL</label><input id="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://proteus.example.com">
<label for="secret">Proteus secret</label><input id="secret" type="password" autocomplete="off" spellcheck="false" placeholder="The secret Proteus printed">
<p class="muted small">Proteus also keeps it in <code>~/.config/proteus/secret</code> on that computer.</p>
<div class="actions"><button id="check" type="button" class="button">Check Proteus</button><button id="make" type="button" class="button primary">Make my install link</button></div>
<div id="status" class="status" role="status"></div>
</div>
<div id="done" class="card" hidden>
<p style="margin-top: 0">Your install link. Add it in Stremio, or paste it into AIOStreams or AIOHub in place of the plain one. Keep it to yourself: it carries your Proteus, sealed.</p>
<code id="link" class="link"></code>
<div class="actions"><a id="install" class="button primary" href="#">Install in Stremio</a><button id="copy" type="button" class="button">Copy link</button></div>
</div>
<p class="muted small">The plain link, for anyone without a Proteus: <code>${escapeHtml(origin)}/manifest.json</code></p>
</main><script>
const $ = (id) => document.getElementById(id), status = $('status');
const say = (text, kind = '') => {status.textContent = text; status.className = 'status ' + kind;};
const ask = async (path) => {
  const res = await fetch(path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({url: $('url').value, secret: $('secret').value})});
  return res.json().catch(() => ({ok: false, message: 'Pithos didn’t answer. Try again.'}));
};
async function run(button, path, waiting, then) {
  button.disabled = true; say(waiting);
  try {const got = await ask(path); say(got.message ?? '', got.ok ? 'ok' : 'bad'); if (got.ok && then) then(got);}
  catch {say('Pithos didn’t answer. Try again.', 'bad');}
  finally {button.disabled = false;}
}
$('check').onclick = () => run($('check'), '/configure/check', 'Asking MovieBox through your Proteus…');
$('make').onclick = () => run($('make'), '/configure/link', 'Making your link…', (got) => {
  $('link').textContent = got.link; $('install').href = got.link.replace(/^https?:/, 'stremio:'); $('done').hidden = false;
});
$('copy').onclick = () => navigator.clipboard.writeText($('link').textContent).then(() => say('Copied.', 'ok'));
</script></body></html>`;
