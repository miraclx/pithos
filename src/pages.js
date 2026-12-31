/* What a browser sees: the landing page at / and the Proteus page at /configure. Apps never see these: they ask for
   /manifest.json, or for / without text/html in their Accept (src/index.js).
   Both pages share one quiet look: warm greys, one clay colour for what to press, a small jar as the mark (a pithos is
   one), dark or light as the device is set. Each holds everything it needs: no fonts, scripts or images from anywhere
   else. Neither page ever shows a person's link, Proteus or secret. */

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

const PITHOS_REPO = 'https://github.com/miraclx/pithos';
const PROTEUS_REPO = 'https://github.com/miraclx/proteus';
const AIOHUB_REPO = 'https://github.com/miraclx/aiohub';

/* The mark: a jar with a band of film around its belly. */
const MARK_PATHS = (clay, band) => `<path d="M22 12C12 17 7 28 8 41c1 11 9 18 16 21h16c7-3 15-10 16-21 1-13-4-24-14-29Z" fill="${clay}"/><path d="M8.3 31h47.4c.3 4.3.2 8.7-.4 13H8.7c-.6-4.3-.7-8.7-.4-13Z" fill="${band}"/><path d="M29 33.5l7 4-7 4Z" fill="${clay}"/><path d="M19 7h26v6H19Z" fill="${clay}"/>`;
const mark = (size) => `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${MARK_PATHS('var(--accent)', 'var(--bg)')}</svg>`;
const FAVICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${MARK_PATHS('#c8643a', '#fff')}</svg>`)}`;

/* The look both pages share. */
const BASE_STYLE = `
:root {color-scheme: light dark;
  --bg: #131110; --card: #1b1917; --card-2: #24211e; --line: #302c28; --text: #f1ece6; --muted: #a89f95;
  --accent: #e08c62; --accent-ink: #1a0f09; --soft: rgba(224, 140, 98, .09); --ok: #8fd0a0; --bad: #ff9a8a; --field: #0f0e0d}
@media (prefers-color-scheme: light) {:root {
  --bg: #f7f5f2; --card: #fff; --card-2: #f4f0ea; --line: #e4ddd4; --text: #1f1b17; --muted: #6b6258;
  --accent: #b3522d; --accent-ink: #fff; --soft: rgba(179, 82, 45, .06); --ok: #1d7a48; --bad: #b3261e; --field: #fff}}
* {box-sizing: border-box}
html {-webkit-text-size-adjust: 100%}
body {margin: 0; background: var(--bg); color: var(--text); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased}
main {max-width: 780px; margin: 0 auto; padding: 44px 20px 48px}
a {color: var(--accent); text-underline-offset: 3px}
p {margin: 8px 0}
h1 {font-size: clamp(34px, 7vw, 44px); line-height: 1.08; letter-spacing: -.02em; margin: 0}
h2 {font-size: 21px; letter-spacing: -.01em; margin: 0 0 8px}
h3 {font-size: 16px; margin: 0 0 4px}
.muted {color: var(--muted)}
.small {font-size: 14px}
.card {background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 22px; margin: 16px 0}
.button {display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 10px 17px; border-radius: 10px;
  border: 1px solid var(--line); background: var(--card-2); color: var(--text); font: 600 15px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; text-decoration: none; cursor: pointer}
.button:hover {border-color: var(--muted)}
.button:focus-visible, input:focus-visible {outline: 2px solid var(--accent); outline-offset: 2px}
.button.primary {background: var(--accent); border-color: var(--accent); color: var(--accent-ink)}
.button svg {width: 16px; height: 16px; flex: none}
.button:disabled {opacity: .55; cursor: default}
.actions {display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px}
code, pre {font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
p code, li code {font-size: .86em; padding: 1px 5px; border-radius: 5px; background: var(--card-2); border: 1px solid var(--line); overflow-wrap: anywhere}
pre {margin: 14px 0 0; padding: 13px 15px; border-radius: 10px; background: var(--field); border: 1px solid var(--line); overflow-x: auto; font-size: 13.5px; line-height: 1.65}
pre .prompt {color: var(--muted); user-select: none}
.brand {display: inline-flex; align-items: center; gap: 12px; color: var(--text); text-decoration: none}
.mark {flex: none}
@media (max-width: 560px) {main {padding-top: 28px} .card {padding: 18px} .actions .button {flex: 1 1 auto}}`;

const GITHUB_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2.5v11l9.5-5.5Z"/></svg>';
const COPY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3"/></svg>';

const head = (title, description) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#131110" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#f7f5f2" media="(prefers-color-scheme: light)">
<link rel="icon" href="${FAVICON}">`;

/* ---------- the landing page ---------- */
/* What Pithos is, how to add it, what a person's Proteus adds and how little it is needed, and how to run one's own.
   origin: where this Pithos runs, so the install link and Stremio's button name this one. version: the manifest's. */
export function landingPage(origin, version) {
  const link = `${origin}/manifest.json`, stremio = link.replace(/^https?:/, 'stremio:');
  return `${head('Pithos: MovieBox films and series in Stremio, AIOStreams and AIOHub', 'Add Pithos to Stremio, AIOStreams or AIOHub and every film or series you open lists MovieBox’s copies of it, every quality and language, playing straight from MovieBox.')}
<style>${BASE_STYLE}
header {margin-bottom: 30px}
header .brand {margin-bottom: 20px}
.lead {font-size: 19px; margin: 0 0 6px}
.gets {display: grid; grid-template-columns: 1fr 1fr; gap: 14px 22px; margin: 0 0 26px; padding: 0; list-style: none}
.gets li {padding-left: 14px; border-left: 2px solid color-mix(in srgb, var(--accent) 45%, var(--line))}
.gets b {display: block; font-size: 15px}
.gets span {color: var(--muted); font-size: 14px}
.linkbox {display: flex; align-items: center; gap: 8px; margin: 14px 0 4px; padding: 6px 6px 6px 14px; border-radius: 12px; background: var(--field); border: 1px solid var(--line)}
.linkbox code {flex: 1; min-width: 0; font-size: 14px; overflow-wrap: anywhere}
#copied {min-height: 20px; margin: 4px 0 0; font-size: 14px; color: var(--ok)}
.apps {margin: 6px 0 0; display: grid; gap: 12px}
.apps > div {display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 12px; padding-top: 12px; border-top: 1px solid var(--line)}
.apps dt {font-weight: 650}
.apps dd {margin: 0; color: var(--muted); font-size: 15px}
.apps dd b {color: var(--text)}
.tag {display: inline-block; font-size: 12px; font-weight: 650; letter-spacing: .04em; color: var(--accent); background: var(--soft); border: 1px solid var(--line); border-radius: 999px; padding: 1px 9px; margin-left: 8px; vertical-align: 3px}
.ways {display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px}
.ways > div {border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px}
.ways > div.with {background: var(--soft)}
.ways ul {margin: 6px 0 0; padding-left: 18px; font-size: 15px}
.ways li {margin: 5px 0}
.ways li::marker {color: var(--muted)}
.ways small {display: block; color: var(--muted); font-size: 13.5px}
.notes {margin-top: 14px}
.notes p {font-size: 15px; color: var(--muted)}
.notes b {color: var(--text); font-weight: 600}
footer {display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 28px; padding-top: 18px; border-top: 1px solid var(--line); font-size: 14px; color: var(--muted)}
footer a {color: var(--muted); font-weight: 600; text-decoration: none}
footer a:hover {color: var(--text)}
@media (max-width: 560px) {
  .gets, .ways {grid-template-columns: 1fr}
  .apps > div {grid-template-columns: 1fr; gap: 2px}
  .linkbox {flex-direction: column; align-items: stretch; padding: 12px}
}
</style></head><body><main>
<header>
<a class="brand" href="/">${mark(40)}<h1>Pithos</h1></a>
<p class="lead">MovieBox films and series, in the app you already watch in.</p>
<p class="muted">Add Pithos to Stremio, AIOStreams or AIOHub, and every title you open lists MovieBox’s copies of it beside your other streams, best quality first, playing straight from MovieBox.</p>
<div class="actions"><a class="button primary" href="${escapeHtml(stremio)}">${PLAY_ICON}Install in Stremio</a><a class="button" href="#add">Other apps</a></div>
</header>

<ul class="gets">
<li><b>Every quality</b><span>Each resolution MovieBox has, the best on top.</span></li>
<li><b>Every language</b><span>Each audio it has, the original first and each dub named.</span></li>
<li><b>Subtitles</b><span>MovieBox’s own for each file, in every language it has them.</span></li>
<li><b>Ready at once</b><span>Add the link, open a title, press play.</span></li>
</ul>

<section class="card" id="add" aria-labelledby="add-h">
<h2 id="add-h">Add it</h2>
<p class="muted">One link is the whole setup. Paste it wherever you watch.</p>
<div class="linkbox"><code id="link">${escapeHtml(origin)}<wbr>/manifest.json</code><button id="copy" class="button" type="button" data-link="${escapeHtml(link)}">${COPY_ICON}Copy link</button></div>
<p id="copied" role="status"></p>
<dl class="apps">
<div><dt>Stremio</dt><dd>Press <b>Install in Stremio</b> on the device Stremio is on, or paste the link into the search box on Stremio’s <b>Addons</b> page.</dd></div>
<div><dt>AIOStreams</dt><dd>Open <b>Addons</b>, choose <b>Add it by URL</b> under the Marketplace, and paste the link as its manifest URL.</dd></div>
<div><dt>AIOHub</dt><dd>In your hub’s sources, paste the link under <b>+ Add a source by link</b>.</dd></div>
</dl>
</section>

<section class="card" id="proteus" aria-labelledby="proteus-h">
<h2 id="proteus-h">Your Proteus<span class="tag">Optional</span></h2>
<p class="muted">Pithos runs on Cloudflare and finds everything above through MovieBox’s TV app. MovieBox’s phone app and website know a little more, and they answer home networks while turning Cloudflare away. <a href="${PROTEUS_REPO}">Proteus</a> is a small relay you run on a computer at home; add yours, and your own Pithos link asks those two through it.</p>
<div class="ways">
<div><h3>The plain link</h3><ul>
<li>Films and series from MovieBox’s TV app</li>
<li>Every quality, language and subtitle it has</li>
<li>Sizes for every film, and for episodes someone’s Proteus has already sized</li>
</ul></div>
<div class="with"><h3>Your Proteus link</h3><ul>
<li>Everything the plain link has</li>
<li>The few titles the TV app leaves out<small>Found through MovieBox’s phone app</small></li>
<li>Sizes for every episode<small>From MovieBox’s website, so size limits work on series too</small></li>
</ul></div>
</div>
<div class="notes">
<p><b>Your computer carries lookups only,</b> once for each title or episode. Video still comes straight from MovieBox.</p>
<p><b>When it sleeps, your link plays like the plain one,</b> and picks the extras back up when it wakes.</p>
<p><b>What it finds is shared:</b> a title or episode it finds is kept for a week for everyone on this Pithos.</p>
</div>
<div class="actions"><a class="button primary" href="/configure">Make your Proteus link</a><a class="button" href="${PROTEUS_REPO}">${GITHUB_ICON}Get Proteus</a></div>
</section>

<section class="card" id="run" aria-labelledby="run-h">
<h2 id="run-h">Run your own Pithos</h2>
<p class="muted">Pithos is one small Cloudflare Worker, free to copy under MIT or Apache-2.0. A free Cloudflare account runs it.</p>
<pre><code><span class="prompt">$ </span>git clone ${PITHOS_REPO}
<span class="prompt">$ </span>cd pithos
<span class="prompt">$ </span>npx wrangler deploy</code></pre>
<p class="muted small" style="margin-top: 12px">To let your copy make Proteus links, give it a <code>CONFIG_KEY</code> first, any long random text: <code>npx wrangler secret put CONFIG_KEY</code>. Everything else works without it.</p>
<div class="actions"><a class="button" href="${PITHOS_REPO}">${GITHUB_ICON}Pithos on GitHub</a></div>
</section>

<footer>
<span>Pithos v${escapeHtml(version)}</span>
<a href="${PITHOS_REPO}">GitHub</a>
<a href="${PROTEUS_REPO}">Proteus</a>
<a href="${AIOHUB_REPO}">AIOHub</a>
<a href="/configure">Make a Proteus link</a>
</footer>
</main>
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
main {max-width: 680px}
.brand {margin-bottom: 26px; font-weight: 650}
h1 {font-size: clamp(30px, 6vw, 38px); margin-bottom: 10px}
label {display: block; font-weight: 650; font-size: 14px; margin: 14px 0 6px}
label:first-child {margin-top: 0}
input {width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: inherit}
code.link {display: block; overflow-wrap: anywhere; padding: 12px; margin: 12px 0 0; border-radius: 10px; border: 1px solid var(--line); background: var(--field); font-size: 13px; line-height: 1.5}
.status {min-height: 22px; margin-top: 10px; font-size: 14px; color: var(--muted)} .ok {color: var(--ok)} .bad {color: var(--bad)} [hidden] {display: none}
</style></head><body>
<main>
<a class="brand" href="/">${mark(28)}Pithos</a>
<h1>Add your Proteus</h1>
<p>Pithos plays MovieBox films and series by itself, through MovieBox’s TV app. If you run <a href="${PROTEUS_REPO}">Proteus</a> on a computer of yours, your own link can also find the few titles the TV app leaves out, and give every episode its file size.</p>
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
