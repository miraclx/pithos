/* What a browser sees at /: one page that says what Pithos is, gives its link, lets a person who runs Proteus put theirs
   in that link, and says how to run Pithos oneself. Apps never see it: they ask for /manifest.json, or for / without
   text/html in their Accept (src/index.js). /configure, where Stremio's Configure goes, sends the browser here.
   The look: warm greys, one clay colour, a small jar as the mark (a pithos is one), dark or light as the device is set,
   each heading in the margin beside what it heads. The page holds everything it needs: no fonts, scripts or images from
   anywhere else. It never holds a person's link, Proteus or secret: their link is shown from Pithos's answer only. */

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

const PITHOS_REPO = 'https://github.com/miraclx/pithos';
const PROTEUS_REPO = 'https://github.com/miraclx/proteus';
const AIOHUB_REPO = 'https://github.com/miraclx/aiohub';

/* The mark: a jar with a band of film around its belly. */
const MARK_PATHS = (clay, band) => `<path d="M22 12C12 17 7 28 8 41c1 11 9 18 16 21h16c7-3 15-10 16-21 1-13-4-24-14-29Z" fill="${clay}"/><path d="M8.3 31h47.4c.3 4.3.2 8.7-.4 13H8.7c-.6-4.3-.7-8.7-.4-13Z" fill="${band}"/><path d="M29 33.5l7 4-7 4Z" fill="${clay}"/><path d="M19 7h26v6H19Z" fill="${clay}"/>`;
const mark = (size) => `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${MARK_PATHS('var(--accent)', 'var(--bg)')}</svg>`;
const FAVICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${MARK_PATHS('#c8643a', '#fff')}</svg>`)}`;

/* What Pithos sent for Elf (2003) on 31 Dec 2026, its first five of fifteen files: each one's title and size as an app
   gets them, and what the rest hold. */
const SAMPLE = {title: 'Elf (2003)', rows: [
  ['2160p · MP4 · H264 · English', '4.6 GB'], ['1080p · MP4 · H264 · English', '2.0 GB'], ['720p · MP4 · H264 · English', '720 MB'],
  ['1080p · MP4 · H264 · Hindi', '2.1 GB'], ['1080p · MP4 · H264 · Russian', '1.9 GB']],
  more: '10 more, down to 360p, with Spanish, Latin American and Brazilian dubs. The English files carry subtitles in 14 languages.'};

export const stremioWeb = (link) => `https://web.stremio.com/#/addons?addon=${encodeURIComponent(link)}`;

const STYLE = `
:root {color-scheme: light dark;
  --bg: #131110; --card: #1a1816; --line: #2e2a26; --text: #efe9e2; --muted: #a39a90; --faint: #847b71;
  --accent: #e08c62; --accent-ink: #1a0f09; --ok: #8fd0a0; --bad: #ff9a8a; --field: #0e0d0c;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Charter, Georgia, serif}
@media (prefers-color-scheme: light) {:root {
  --bg: #f7f4ef; --card: #fffdf9; --line: #e2dbd1; --text: #1f1b17; --muted: #675e54; --faint: #8a8074;
  --accent: #b3522d; --accent-ink: #fff; --ok: #1d7a48; --bad: #b3261e; --field: #fff}}
* {box-sizing: border-box}
html {-webkit-text-size-adjust: 100%}
body {margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased}
main {max-width: 880px; margin: 0 auto; padding: 28px 28px 40px}
a {color: var(--accent); text-underline-offset: 3px; text-decoration-thickness: 1px}
p {margin: 0 0 12px}
code, pre {font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
p code {font-size: .88em; overflow-wrap: anywhere}
b {font-weight: 600}
:focus-visible {outline: 2px solid var(--accent); outline-offset: 2px}
.muted {color: var(--muted)}

.top {display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 14px}
.top .brand {display: inline-flex; align-items: center; gap: 9px; color: var(--text); text-decoration: none; font: 600 18px/1 var(--serif)}
.top nav a {color: var(--muted); text-decoration: none; margin-left: 18px}
.top nav a:hover {color: var(--text)}

section {display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 0 36px; padding: 34px 0; border-top: 1px solid var(--line)}
section > h2 {margin: 0; font: 500 19px/1.35 var(--serif)}
section > h2 small {display: block; margin-top: 3px; font: 14px/1.4 system-ui, -apple-system, sans-serif; color: var(--faint)}
section > div > :last-child {margin-bottom: 0}

.intro {display: block; border: 0; padding: 44px 0 36px}
.intro h1 {margin: 0 0 16px; max-width: 19ch; font: 400 clamp(32px, 5.4vw, 46px)/1.12 var(--serif); letter-spacing: -.01em}
.intro > p {max-width: 60ch; font-size: 17px; color: var(--muted)}

figure {margin: 24px 0 0; max-width: 620px}
figcaption {font-size: 13.5px; color: var(--faint); margin: 0 0 8px}
.streams {border: 1px solid var(--line); border-radius: 10px; background: var(--card); padding: 3px 0}
.streams div {display: grid; grid-template-columns: 70px minmax(0, 1fr) auto; gap: 12px; padding: 7px 16px; font-size: 15px; font-variant-numeric: tabular-nums}
.streams div + div {border-top: 1px solid var(--line)}
.streams i {font-style: normal; font-size: 12.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--faint); padding-top: 2px}
.streams span:last-child {color: var(--faint)}
.streams p {margin: 0; padding: 9px 16px 7px; border-top: 1px solid var(--line); font-size: 14px; color: var(--faint)}

.link {display: flex; margin: 2px 0 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--field); overflow: hidden}
.link code {flex: 1; min-width: 0; padding: 12px 14px; font-size: 14.5px; line-height: 1.5; overflow-wrap: anywhere}
.link button {flex: none; border: 0; padding: 0 22px; background: var(--accent); color: var(--accent-ink); font: 600 15px/1 system-ui, -apple-system, sans-serif; cursor: pointer}
.link.yours {border-color: var(--accent)}
.said {min-height: 22px; margin: 0 0 12px; font-size: 14px; color: var(--muted)}
.said:empty {min-height: 0; margin-bottom: 12px}
.said.ok {color: var(--ok)} .said.bad {color: var(--bad)}
.said button {border: 0; background: none; padding: 0; color: var(--accent); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer}

table {width: 100%; border-collapse: collapse; font-size: 15px}
th, td {text-align: left; vertical-align: top; padding: 9px 14px 9px 0; border-top: 1px solid var(--line)}
tr:first-child > * {border-top: 0}
.where th {width: 112px; font-weight: 600}
.where td {color: var(--muted)}
.where td b {color: var(--text)}
.compare {margin: 8px 0 18px}
.compare th {font-weight: 500}
.compare thead th {font-size: 13.5px; color: var(--faint); padding-bottom: 6px}
.compare td {width: 27%; color: var(--muted)}
.compare td.yes {color: var(--text)}

form {margin-top: 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; max-width: 620px}
label {display: grid; gap: 5px; font-size: 14px; font-weight: 600}
input {width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: 15px/1.3 system-ui, -apple-system, sans-serif}
.go {grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; margin-top: 2px}
.go button {border: 1px solid var(--accent); border-radius: 8px; padding: 10px 16px; background: var(--accent); color: var(--accent-ink); font: 600 15px/1.2 system-ui, -apple-system, sans-serif; cursor: pointer}
.go button.quiet {border: 0; padding: 0; background: none; color: var(--accent); font-weight: 500; text-decoration: underline; text-underline-offset: 3px}
.go button:disabled {opacity: .55; cursor: default}
form .said {grid-column: 1 / -1; margin: 0}
form .said:empty {display: none}
form .note {grid-column: 1 / -1; margin: 0; font-size: 14px; color: var(--faint)}

pre {margin: 14px 0; padding: 12px 14px; border-radius: 8px; background: var(--field); border: 1px solid var(--line); overflow-x: auto; font-size: 13.5px; line-height: 1.7}
pre .prompt {color: var(--faint); user-select: none}
footer {padding-top: 18px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--faint)}
footer a {color: var(--faint)}

@media (max-width: 700px) {
  main {padding: 18px 18px 32px}
  .top nav a:not(:last-child) {display: none}
  .intro {padding: 38px 0 30px}
  section {grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 28px 0}
  .streams div {grid-template-columns: minmax(0, 1fr) auto; padding: 7px 12px; font-size: 14.5px}
  .streams i {display: none}
  .streams p {padding: 9px 12px 7px}
  .link {flex-direction: column}
  .link button {padding: 13px}
  .where th, .where td {display: block; width: auto; padding: 0}
  .where th {padding-top: 12px}
  .where td {padding-bottom: 12px; border-top: 0}
  .where tr:first-child th {padding-top: 0}
  .where tr + tr th {border-top: 1px solid var(--line)}
  .compare {font-size: 14px}
  .compare td {width: 30%}
  form {grid-template-columns: 1fr}
}`;

/* origin: where this Pithos runs, so the link and its buttons name this one. version: the manifest's. */
export function landingPage(origin, version) {
  const link = `${origin}/manifest.json`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Pithos: MovieBox in Stremio, AIOStreams and AIOHub</title>
<meta name="description" content="Add Pithos to Stremio, AIOStreams or AIOHub and each film or series you open lists MovieBox’s copies of it, every quality and language, playing straight from MovieBox.">
<meta name="theme-color" content="#131110" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#f7f4ef" media="(prefers-color-scheme: light)">
<link rel="icon" href="${FAVICON}">
<style>${STYLE}</style></head><body><main>

<div class="top"><a class="brand" href="/">${mark(26)}Pithos</a><nav><a href="#proteus">Proteus</a><a href="#run">Run your own</a><a href="${PITHOS_REPO}">GitHub</a></nav></div>

<section class="intro">
<h1>MovieBox’s films and series, among your other streams.</h1>
<p>Add Pithos to Stremio, AIOStreams or AIOHub. Open a film or an episode, and MovieBox’s copies of it are listed with the rest: every quality and language it has, best first, playing straight from MovieBox.</p>
<figure><figcaption>What Pithos lists for ${SAMPLE.title}</figcaption>
<div class="streams">${SAMPLE.rows.map(([title, size]) => `<div><i>Pithos</i><span>${title}</span><span>${size}</span></div>`).join('')}<p>${SAMPLE.more}</p></div>
</figure>
</section>

<section id="add" aria-labelledby="add-h">
<h2 id="add-h">Add it</h2>
<div>
<div class="link" id="linkbox"><code id="link">${escapeHtml(origin)}<wbr>/manifest.json</code><button id="copy" type="button">Copy</button></div>
<p class="said" id="copied" role="status"></p>
<p class="said" id="yours" hidden>This is your own link, with your Proteus in it. <button id="plain" type="button">Back to the plain link</button></p>
<table class="where">
<tr><th>Stremio</th><td><a id="open" href="${escapeHtml(link.replace(/^https?:/, 'stremio:'))}">Open in Stremio</a> on a device that has it, or <a id="web" href="${escapeHtml(stremioWeb(link))}">add it in Stremio Web</a>. Pasting the link into the search on <b>Addons</b> works too.</td></tr>
<tr><th>AIOStreams</th><td>In <b>Addons</b>, choose <b>Add it by URL</b> under the Marketplace and paste the link.</td></tr>
<tr><th>AIOHub</th><td>In your hub’s sources, paste it under <b>+ Add a source by link</b>.</td></tr>
<tr><th>Other apps</th><td>Any app that adds Stremio addons by link takes it the same way.</td></tr>
</table>
</div>
</section>

<section id="proteus" aria-labelledby="proteus-h">
<h2 id="proteus-h">Your Proteus<small>If you run one</small></h2>
<div>
<p>The link above is all most people need. Pithos runs on Cloudflare and finds titles through MovieBox’s TV app. MovieBox’s phone app and website know a little more, and they answer home networks while turning Cloudflare away.</p>
<p><a href="${PROTEUS_REPO}">Proteus</a> is a small relay you run on a computer at home. Put yours in your link, and Pithos asks those two through it, for you.</p>
<table class="compare">
<thead><tr><th></th><th>The plain link</th><th>With your Proteus</th></tr></thead>
<tr><th>Titles in MovieBox’s TV app</th><td class="yes">Yes</td><td class="yes">Yes</td></tr>
<tr><th>The few only its phone app lists</th><td>No</td><td class="yes">Yes</td></tr>
<tr><th>Sizes of films</th><td class="yes">Yes</td><td class="yes">Yes</td></tr>
<tr><th>Sizes of episodes</th><td>Those already sized</td><td class="yes">Yes</td></tr>
</table>
<p class="muted">Your computer only looks things up, once for each title or episode, and video still comes straight from MovieBox. While it sleeps, your link plays like the plain one. Whatever it finds is kept for a week for everyone on this Pithos.</p>
<form id="make" autocomplete="off">
<label>Proteus URL<input id="url" type="url" inputmode="url" spellcheck="false" placeholder="https://proteus.example.com"></label>
<label>Secret<input id="secret" type="password" spellcheck="false" placeholder="The one Proteus printed"></label>
<div class="go"><button type="submit">Put it in my link</button><button id="check" class="quiet" type="button">Check Proteus first</button></div>
<p class="said" id="status" role="status"></p>
<p class="note">Proteus also keeps the secret in <code>~/.config/proteus/secret</code>. Your link carries both, sealed, so keep it to yourself.</p>
</form>
</div>
</section>

<section id="run" aria-labelledby="run-h">
<h2 id="run-h">Run your own</h2>
<div>
<p>Pithos is one small Cloudflare Worker, free to copy under MIT or Apache-2.0. A free Cloudflare account runs it.</p>
<pre><code><span class="prompt">$ </span>git clone ${PITHOS_REPO}
<span class="prompt">$ </span>cd pithos
<span class="prompt">$ </span>npx wrangler deploy</code></pre>
<p>For your copy to make Proteus links, first give it a <code>CONFIG_KEY</code>, any long random text: <code>npx wrangler secret put CONFIG_KEY</code>. The source and its notes are <a href="${PITHOS_REPO}">on GitHub</a>.</p>
</div>
</section>

<footer>Pithos v${escapeHtml(version)} · <a href="${PITHOS_REPO}">GitHub</a> · <a href="${PROTEUS_REPO}">Proteus</a> · <a href="${AIOHUB_REPO}">AIOHub</a></footer>
</main>
<script>
const $ = (id) => document.getElementById(id), plain = ${JSON.stringify(link).replace(/</g, '\\u003c')};
let link = plain;
const show = (text, kind = '', at = $('status')) => {at.textContent = text; at.className = 'said ' + kind;};
/* The link box, Open in Stremio and Stremio Web always act on the link shown. */
function use(next) {
  link = next;
  $('link').textContent = next;
  $('open').href = next.replace(/^https?:/, 'stremio:');
  $('web').href = 'https://web.stremio.com/#/addons?addon=' + encodeURIComponent(next);
  $('linkbox').classList.toggle('yours', next !== plain);
  $('yours').hidden = next === plain;
  $('copied').textContent = '';
}
$('plain').onclick = () => use(plain);
$('copy').onclick = async () => {
  try {await navigator.clipboard.writeText(link); show('Copied. Paste it where you watch.', 'ok', $('copied'));}
  catch {getSelection().selectAllChildren($('link')); show('Selected. Copy it from here.', '', $('copied'));}
};
const ask = async (path) => {
  const res = await fetch(path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({url: $('url').value, secret: $('secret').value})});
  return res.json().catch(() => ({ok: false, message: 'Pithos didn’t answer. Try again.'}));
};
async function run(button, path, waiting, then) {
  button.disabled = true; show(waiting);
  try {const got = await ask(path); show(got.message ?? '', got.ok ? 'ok' : 'bad'); if (got.ok && then) then(got);}
  catch {show('Pithos didn’t answer. Try again.', 'bad');}
  finally {button.disabled = false;}
}
$('check').onclick = () => run($('check'), '/configure/check', 'Asking MovieBox through your Proteus…');
$('make').onsubmit = (event) => {
  event.preventDefault();
  run($('make').querySelector('[type=submit]'), '/configure/link', 'Making your link…', (got) => {
    use(got.link);
    show('Done. The link in Add it is now yours: add it in place of the plain one.', 'ok');
    $('add').scrollIntoView({behavior: 'smooth', block: 'start'});
  });
};
</script>
</body></html>`;
}
