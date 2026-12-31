/* What a browser sees at /: one page. Pithos says what it is, gives its link and where to put it, and shows what a
   person will see for a film and an episode. A person who runs Proteus enters theirs and gets a link of their own in
   the same box, and the preview shows what that link adds. Then how to run Pithos oneself. Apps never see this page:
   they ask for /manifest.json, or for / without text/html in their Accept (src/index.js). /configure, where Stremio's
   Configure goes, sends the browser here.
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

/* The preview: what Pithos lists for three titles, on the plain link and on a link with a Proteus. Real answers, 31 Dec
   2026. Elf: the plain link's first five of fifteen files (a film carries its size on any link). Snowpiercer S2E4: the
   plain link's English and Hindi files, with no size; the sizes are what MovieBox's website lists for those files. The
   Wedding Party (2016): the plain link lists nothing (MovieBox's TV app leaves it out of its search and browse list);
   its rows are streamsOf's titles for the files the TV app gives for the id MovieBox's phone app names (its dub-info:
   original audio, en), with the sizes of the TV app's download list. Each row: title, size or ''. */
const PREVIEW = [
  {id: 'film', tab: 'Elf (2003)',
    plain: [['2160p · MP4 · H264 · English', '4.6 GB'], ['1080p · MP4 · H264 · English', '2.0 GB'], ['720p · MP4 · H264 · English', '720 MB'], ['1080p · MP4 · H264 · Hindi', '2.1 GB'], ['1080p · MP4 · H264 · Russian', '1.9 GB']],
    plainNote: '10 more, down to 360p, with Spanish, Latin American and Brazilian dubs. The English files carry subtitles in 14 languages.',
    proteusNote: 'The same list. A film looks the same on either link.'},
  {id: 'episode', tab: 'Snowpiercer 2×4',
    plain: [['2160p · MP4 · H264 · English', ''], ['1080p · MP4 · H264 · English', ''], ['720p · MP4 · H264 · English', ''], ['480p · MP4 · H264 · English', ''], ['360p · MP4 · H264 · English', ''],
      ['1080p · MP4 · H264 · Hindi', ''], ['720p · MP4 · H264 · Hindi', ''], ['480p · MP4 · H264 · Hindi', '']],
    proteus: [['2160p · MP4 · H264 · English', '3.0 GB'], ['1080p · MP4 · H264 · English', '583 MB'], ['720p · MP4 · H264 · English', '323 MB'], ['480p · MP4 · H264 · English', '210 MB'], ['360p · MP4 · H264 · English', '140 MB'],
      ['1080p · MP4 · H264 · Hindi', '1.2 GB'], ['720p · MP4 · H264 · Hindi', '449 MB'], ['480p · MP4 · H264 · Hindi', '164 MB']],
    plainNote: '6 more in French, Russian and Spanish. An episode shows its sizes here only once someone with Proteus has opened it.',
    proteusNote: '6 more in French, Russian and Spanish. With sizes, a size limit in your app works on series too.'},
  {id: 'missing', tab: 'The Wedding Party (2016)',
    plain: [],
    proteus: [['1080p · MP4 · H264 · English', '3.3 GB'], ['480p · MP4 · H264 · English', '399 MB']],
    plainNote: 'Nothing listed. A few titles, like this one, are found only with Proteus.',
    proteusNote: 'Found and listed like any other title.'},
];
const rows = (list) => list.map(([title, size]) => `<div class="row"><i>Pithos</i><span>${title}</span><span${size ? '' : ' class="none"'}>${size || 'no size'}</span></div>`).join('');
const previewOf = (one) => `<div class="view" data-for="${one.id}">
<div class="list plain">${rows(one.plain)}<p>${one.plainNote}</p></div>
<div class="list proteus">${rows(one.proteus ?? one.plain)}<p>${one.proteusNote}</p></div>
</div>`;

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
button {font: inherit; color: inherit}
:focus-visible {outline: 2px solid var(--accent); outline-offset: 2px}
.muted {color: var(--muted)}
.quiet {font-size: 14px; color: var(--faint)}

.top {display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 14px}
.top .brand {display: inline-flex; align-items: center; gap: 9px; color: var(--text); text-decoration: none; font: 600 18px/1 var(--serif)}
.top nav a {color: var(--muted); text-decoration: none; margin-left: 18px}
.top nav a:hover {color: var(--text)}

section {display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 0 36px; padding: 32px 0; border-top: 1px solid var(--line)}
section > h2 {margin: 0; font: 500 19px/1.35 var(--serif)}
section > h2 small {display: block; margin-top: 3px; font: 14px/1.4 system-ui, -apple-system, sans-serif; color: var(--faint)}
section > div > :last-child {margin-bottom: 0}

.intro {display: block; border: 0; padding: 44px 0 34px}
.intro h1 {margin: 0 0 14px; max-width: 19ch; font: 400 clamp(32px, 5.4vw, 46px)/1.12 var(--serif); letter-spacing: -.01em}
.intro p {max-width: 58ch; margin: 0; font-size: 17px; color: var(--muted)}

.link {display: flex; margin: 2px 0 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--field); overflow: hidden}
.link code {flex: 1; min-width: 0; padding: 12px 14px; font-size: 14.5px; line-height: 1.5; overflow-wrap: anywhere}
.link button {flex: none; border: 0; padding: 0 22px; background: var(--accent); color: var(--accent-ink); font-weight: 600; cursor: pointer}
.link.yours {border-color: var(--accent)}
.said {min-height: 22px; margin: 0 0 12px; font-size: 14px; color: var(--muted)}
.said:empty {min-height: 0; margin-bottom: 12px}
.said.ok {color: var(--ok)} .said.bad {color: var(--bad)}
.said button {border: 0; background: none; padding: 0; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; cursor: pointer}

table {width: 100%; border-collapse: collapse; font-size: 15px}
th, td {text-align: left; vertical-align: top; padding: 9px 14px 9px 0; border-top: 1px solid var(--line)}
tr:first-child > * {border-top: 0}
.where th {width: 112px; font-weight: 600}
.where td {color: var(--muted)}
.where td b {color: var(--text)}

.pick {display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 20px; margin: 0 0 10px}
.pick div {display: flex; flex-wrap: wrap; gap: 4px 16px}
.pick button {border: 0; background: none; padding: 2px 0; font-size: 15px; color: var(--muted); cursor: pointer; border-bottom: 1.5px solid transparent}
.pick button[aria-pressed="true"] {color: var(--text); border-bottom-color: var(--accent)}
.pick .modes {gap: 0; border: 1px solid var(--line); border-radius: 999px; padding: 2px}
.pick .modes button {font-size: 14px; padding: 3px 12px; border: 0; border-radius: 999px}
.pick .modes button[aria-pressed="true"] {background: var(--accent); color: var(--accent-ink)}
.views {max-width: 640px}
.view, .list {display: none}
.views[data-title="film"] [data-for="film"], .views[data-title="episode"] [data-for="episode"], .views[data-title="missing"] [data-for="missing"] {display: block}
.views[data-mode="plain"] .list.plain, .views[data-mode="proteus"] .list.proteus {display: block}
.list {border: 1px solid var(--line); border-radius: 10px; background: var(--card); padding: 3px 0}
.views[data-mode="proteus"] .list {border-color: color-mix(in srgb, var(--accent) 45%, var(--line))}
.row {display: grid; grid-template-columns: 70px minmax(0, 1fr) auto; gap: 12px; padding: 7px 16px; font-size: 15px; font-variant-numeric: tabular-nums}
.row + .row {border-top: 1px solid var(--line)}
.row i {font-style: normal; font-size: 12.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--faint); padding-top: 2px}
.row span:last-child {color: var(--muted)}
.row span.none {color: var(--faint); font-style: italic; font-size: 14px}
.list p {margin: 0; padding: 9px 16px 7px; font-size: 14px; color: var(--faint)}
.row + p {border-top: 1px solid var(--line)}

form {margin-top: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; max-width: 640px}
label {display: grid; gap: 5px; font-size: 14px; font-weight: 600}
input {width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: 15px/1.3 system-ui, -apple-system, sans-serif}
.go {grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; margin-top: 2px}
.go button {border: 1px solid var(--accent); border-radius: 8px; padding: 10px 18px; background: var(--accent); color: var(--accent-ink); font-weight: 600; cursor: pointer}
.go button.plainer {border: 0; padding: 0; background: none; color: var(--accent); font-weight: 500; text-decoration: underline; text-underline-offset: 3px}
.go button:disabled {opacity: .55; cursor: default}
form .said {grid-column: 1 / -1; margin: 0}
form .said:empty {display: none}

pre {margin: 14px 0; padding: 12px 14px; border-radius: 8px; background: var(--field); border: 1px solid var(--line); overflow-x: auto; font-size: 13.5px; line-height: 1.7}
pre .prompt {color: var(--faint); user-select: none}
footer {padding-top: 18px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--faint)}
footer a {color: var(--faint)}

@media (max-width: 700px) {
  main {padding: 18px 18px 32px}
  .top nav a:not(:last-child) {display: none}
  .intro {padding: 34px 0 26px}
  section {grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 26px 0}
  .row {grid-template-columns: minmax(0, 1fr) auto; padding: 7px 12px; font-size: 14.5px}
  .row i {display: none}
  .list p {padding: 9px 12px 7px}
  .link {flex-direction: column}
  .link button {padding: 13px}
  .where th, .where td {display: block; width: auto; padding: 0}
  .where th {padding-top: 12px}
  .where td {padding-bottom: 12px; border-top: 0}
  .where tr:first-child th {padding-top: 0}
  .where tr + tr th {border-top: 1px solid var(--line)}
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
<p>Add Pithos where you watch. Each film or episode you open lists MovieBox’s copies of it, every quality and language it has, best first, playing straight from MovieBox.</p>
</section>

<section id="add" aria-labelledby="add-h">
<h2 id="add-h">Add it</h2>
<div>
<div class="link" id="linkbox"><code id="link">${escapeHtml(origin)}<wbr>/manifest.json</code><button id="copy" type="button">Copy</button></div>
<p class="said" id="copied" role="status"></p>
<p class="said" id="yours" hidden>This is your own link, with your Proteus. Keep it to yourself. <button id="plain" type="button">Back to the plain link</button></p>
<table class="where">
<tr><th>Stremio</th><td><a id="open" href="${escapeHtml(link.replace(/^https?:/, 'stremio:'))}">Open in Stremio</a> on a device that has it, or <a id="web" href="${escapeHtml(stremioWeb(link))}">add it in Stremio Web</a>. Pasting the link into the search on <b>Addons</b> works too.</td></tr>
<tr><th>AIOStreams</th><td>In <b>Addons</b>, choose <b>Add it by URL</b> under the Marketplace and paste the link.</td></tr>
<tr><th>AIOHub</th><td>In your hub’s sources, paste it under <b>+ Add a source by link</b>.</td></tr>
<tr><th>Other apps</th><td>Any app that adds Stremio addons by link takes it the same way.</td></tr>
</table>
</div>
</section>

<section id="see" aria-labelledby="see-h">
<h2 id="see-h">What you’ll see</h2>
<div>
<div class="pick">
<div class="titles" role="group" aria-label="Title">${PREVIEW.map((one, i) => `<button type="button" data-title="${one.id}" aria-pressed="${i === 0}">${one.tab}</button>`).join('')}</div>
<div class="modes" role="group" aria-label="Link"><button type="button" data-mode="plain" aria-pressed="true">This link</button><button type="button" data-mode="proteus" aria-pressed="false">With Proteus</button></div>
</div>
<div class="views" id="views" data-title="film" data-mode="plain">
${PREVIEW.map(previewOf).join('\n')}
</div>
</div>
</section>

<section id="proteus" aria-labelledby="proteus-h">
<h2 id="proteus-h">With Proteus<small>If you run it</small></h2>
<div>
<p>Run Proteus at home and Pithos gives you more: every episode with its size, and the few titles it would otherwise miss. Enter yours to get a link of your own; <b>With Proteus</b> above shows the difference.</p>
<form id="make" autocomplete="off">
<label>Proteus URL<input id="url" type="url" inputmode="url" spellcheck="false" placeholder="https://proteus.example.com"></label>
<label>Secret<input id="secret" type="password" spellcheck="false" placeholder="The one Proteus printed"></label>
<div class="go"><button type="submit">Get my link</button><button id="check" class="plainer" type="button">Test my Proteus</button></div>
<p class="said" id="status" role="status"></p>
</form>
<p class="quiet" style="margin-top: 14px">Video still plays straight from MovieBox, and while that computer is off your link works like the plain one. New to Proteus? <a href="${PROTEUS_REPO}">Get it on GitHub</a>.</p>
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
const $ = (id) => document.getElementById(id), plain = ${JSON.stringify(link).replace(/</g, '\\u003c')}, views = $('views');
let link = plain;
const show = (text, kind = '', at = $('status')) => {at.textContent = text; at.className = 'said ' + kind;};
/* The preview: which title, and which link. */
function pick(kind, value) {
  views.dataset[kind] = value;
  for (const button of document.querySelectorAll('[data-' + kind + ']:not(#views)')) button.setAttribute('aria-pressed', String(button.dataset[kind] === value));
}
for (const button of document.querySelectorAll('.pick button')) button.onclick = () => button.dataset.title ? pick('title', button.dataset.title) : pick('mode', button.dataset.mode);
/* The link box, Open in Stremio and Stremio Web always act on the link shown, and the preview follows it. */
function use(next) {
  link = next;
  const own = next !== plain;
  $('link').textContent = next;
  $('open').href = next.replace(/^https?:/, 'stremio:');
  $('web').href = 'https://web.stremio.com/#/addons?addon=' + encodeURIComponent(next);
  $('linkbox').classList.toggle('yours', own);
  $('yours').hidden = !own;
  $('copied').textContent = '';
  document.querySelector('[data-mode="plain"]').textContent = own ? 'The plain link' : 'This link';
  document.querySelector('[data-mode="proteus"]').textContent = own ? 'Your link' : 'With Proteus';
  pick('mode', own ? 'proteus' : 'plain');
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
$('check').onclick = () => run($('check'), '/configure/check', 'Testing your Proteus…');
$('make').onsubmit = (event) => {
  event.preventDefault();
  run($('make').querySelector('[type=submit]'), '/configure/link', 'Getting your link…', (got) => {
    use(got.link);
    show('Your link is ready in Add it. Use it in place of the plain one.', 'ok');
    $('add').scrollIntoView({behavior: 'smooth', block: 'start'});
  });
};
</script>
</body></html>`;
}
