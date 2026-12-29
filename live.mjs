// Plays a film and an episode from MovieBox for real, through Pithos's own lookup, and names the step that broke:
// lookup, token, search, subject, play or file. Straight from MovieBox, or through a Proteus when PROTEUS_URL and
// PROTEUS_SECRET are set, as Pithos goes in relay mode (MovieBox refuses some regions, GitHub's among them).
//   npm run live                                  Elf, and Breaking Bad S1E1
//   npm run live -- movie:tt0319343 series:tt0903747:1:1
// Exit 0: every step worked. Exit 1: MovieBox changed something, or sent a stand-in. Exit 2: the check could not get
// through from this network (refused, no answer, too slow), or Cinemeta failed; that says nothing about MovieBox's API.
// It never prints a link: MovieBox's file links carry signatures, and a Proteus's address is its owner's. Only MovieBox's
// hosts, paths, statuses and short reasons.
import {appendFileSync} from 'node:fs';
import {configContext, entriesOf, isStandIn, pickCandidate, streamsFor} from './src/index.js';

const TITLES = [
  // best: the height of the best real file MovieBox had for it (29 Dec 2026), so a quiet fall to lower files is caught.
  {type: 'movie', id: 'tt0319343', label: 'Elf (movie tt0319343)', best: 2160},
  {type: 'series', id: 'tt0903747:1:1', label: 'Breaking Bad S1E1 (series tt0903747:1:1)', best: 1080},
];
const DEADLINE = 30000; // Pithos gives a request 12 s; a slow network here is not a broken MovieBox.
const RETRY_MS = 20000, FILE_MS = 15000, HEAD_BYTES = 256 * 1024, SMALLEST = 10 * 1024 * 1024;
const VERDICT = {
  changed: 'MovieBox answered differently than Pithos expects: it changed something.',
  standin: 'MovieBox sent a stand-in clip instead of the title.',
  blocked: 'MovieBox refused this network or its region, not the request: run it from another network, or through a Proteus (PROTEUS_URL, PROTEUS_SECRET), to tell.',
  unreachable: 'MovieBox did not answer from here in time: it is down, or it drops this network.',
  lower: 'MovieBox gave a lower best quality than it had: Pithos may be asking it the wrong way, or MovieBox took the better files away.',
  elsewhere: 'Cinemeta, which names the title for Pithos, failed. MovieBox was not reached.',
};
const SERIOUS = new Set(['changed', 'standin', 'lower']);
const RELAY = process.env.PROTEUS_URL && process.env.PROTEUS_SECRET ? {relayUrl: process.env.PROTEUS_URL.replace(/\/+$/, ''), relaySecret: process.env.PROTEUS_SECRET} : null;

const clean = (value, most = 90) => String(value ?? '').replace(/https?:\/\/\S+/g, '<link>').replace(/\s+/g, ' ').trim().slice(0, most);
const mb = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;
const clock = (seconds) => seconds >= 3600 ? `${Math.floor(seconds / 3600)}h${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}m` : `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, '0')}s`;
const errorText = (error) => clean(`${error?.name ?? 'Error'}: ${error?.cause?.code ?? error?.cause?.message ?? error?.message ?? error}`);

function stepOf(url) {
  const {host, pathname} = new URL(url);
  if (host === 'v3-cinemeta.strem.io') return 'lookup';
  if (/\/tab\/ranking-list$|\/tab-operating$/.test(pathname)) return 'token';
  if (pathname.endsWith('/search/v2')) return 'search';
  if (pathname.endsWith('/visitor-login')) return 'tv-login';
  if (/\/wefeed-tv-bff\/subject\/play-info(\/v2)?$/.test(pathname)) return 'tv-play';
  if (pathname.endsWith('/subject/play')) return 'web-play';
  if (pathname.endsWith('/get-domain')) return 'domain';
  return 'other';
}
/* One answer the flow got, read from its copy: status, JSON or the start of the page, and whether it carried a token. */
async function record(url, res, error) {
  const event = {step: stepOf(url), url};
  if (!res) return {...event, error: errorText(error)};
  const text = await res.text().catch(() => '');
  let json = null, token = false;
  try {json = JSON.parse(text);} catch { /* not JSON */ }
  try {token = !!JSON.parse(res.headers.get('x-user') || '{}').token;} catch { /* no token */ }
  return {...event, status: res.status, type: (res.headers.get('content-type') ?? '').split(';')[0], json, page: json ? '' : text.slice(0, 4000), token};
}
/* What came back, in a few words: never the body, never a link. */
function said(event) {
  if (!event) return 'not asked';
  if (event.error) return `no answer (${event.error})`;
  const bits = [String(event.status)];
  if (event.json && typeof event.json === 'object') {
    if (event.json.code !== undefined && event.json.code !== 0) bits.push(`code ${clean(event.json.code, 20)}`);
    if (event.json.message && event.json.message !== 'ok') bits.push(`"${clean(event.json.message, 60)}"`);
  } else {
    bits.push(event.type || 'no content type');
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(event.page)?.[1];
    bits.push(title ? `page "${clean(title, 60)}"` : event.page.trim() ? `"${clean(event.page, 40)}"` : 'empty');
  }
  return bits.join(' ');
}
/* Refused for where the request came from, rather than for what it asked: a refusal page instead of the API's JSON, or
   JSON that talks about regions, IPs or proxies. */
const PLACE = /region|countr|area|location|\bip\b|vpn|proxy|blocked|restrict|access denied|forbidden/i;
function verdictOf(events) {
  const real = events.filter(Boolean);
  if (!real.length || real.every(event => event.error)) return 'unreachable';
  const refused = (event) => !event.error && [401, 403, 429, 451].includes(event.status)
    && (!event.json ? true : PLACE.test(String(event.json.message ?? '')));
  // MovieBox naming the place it was asked from ("Service not available in current region") is about where, whatever else came back.
  if (real.some(event => refused(event) && event.json && PLACE.test(String(event.json.message ?? '')))) return 'blocked';
  return real.some(refused) && !real.some(event => !event.error && !refused(event) && event.status !== 200) ? 'blocked' : 'changed';
}
function resultsOf(event) {
  const data = event?.json?.data ?? event?.json, groups = data?.results ?? data?.items;
  if (!Array.isArray(groups)) return null;
  return groups.flatMap(group => Array.isArray(group?.subjects) ? group.subjects : group?.subjectId ? [group] : []).filter(item => item && typeof item === 'object');
}
function playSummary(name, event, list) {
  if (!event) return {line: `${name}: not asked`};
  if (event.status !== 200 || !event.json) return {line: `${name}: ${said(event)}`, failed: true};
  const entries = entriesOf(list(event.json.data ?? {}));
  const standIns = entries.filter(([entry, url]) => isStandIn(entry, url)).length;
  const files = entries.length - standIns;
  return {line: `${name}: ${files} file${files === 1 ? '' : 's'}${standIns ? `, ${standIns} stand-in${standIns === 1 ? '' : 's'}` : ''}`, files, standIns};
}

async function firstBytes(res, most) {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts = [];
  let got = 0;
  while (got < most) {
    const {value, done} = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
  }
  reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(got, most));
  let at = 0;
  for (const part of parts) {out.set(part.subarray(0, out.length - at), at); at += part.length; if (at >= out.length) break;}
  return out;
}
function formatOf(bytes) {
  const ascii = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 8 && ascii(4, 8) === 'ftyp') return 'MP4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'Matroska';
  if (bytes[0] === 0x47 && (bytes.length < 189 || bytes[188] === 0x47)) return 'MPEG-TS';
  const text = new TextDecoder().decode(bytes.subarray(0, 512)).trimStart();
  if (text.startsWith('#EXTM3U')) return 'HLS playlist';
  if (/<MPD[\s>]/.test(text)) return 'DASH manifest';
  return null;
}
/* An MP4's length in seconds, from its movie header when that sits in the first bytes. */
function mp4Seconds(bytes) {
  for (let t = 4; t + 32 <= bytes.length; t++) {
    if (bytes[t] !== 0x6d || bytes[t + 1] !== 0x76 || bytes[t + 2] !== 0x68 || bytes[t + 3] !== 0x64) continue; // mvhd
    const view = new DataView(bytes.buffer, bytes.byteOffset), version = bytes[t + 4];
    const scale = version === 1 ? view.getUint32(t + 24) : view.getUint32(t + 16);
    const length = version === 1 ? Number(view.getBigUint64(t + 28)) : view.getUint32(t + 20);
    return scale ? length / scale : null;
  }
  return null;
}
/* The first bytes of the stream a player would pick, with the headers Pithos hands the player. */
async function checkFile(stream) {
  const request = stream.behaviorHints?.proxyHeaders?.request ?? {};
  let res;
  try {
    res = await fetch(stream.url, {headers: {...request, Range: `bytes=0-${HEAD_BYTES - 1}`}, redirect: 'follow', signal: AbortSignal.timeout(FILE_MS)});
  } catch (error) {return {ok: false, said: `the CDN gave no answer (${errorText(error)})`, verdict: 'unreachable'};}
  // Through Proteus, by its main URL or its video tunnel's (which names itself on the answer): never print either.
  const host = RELAY && ((res.url || stream.url).startsWith(RELAY.relayUrl) || res.headers.has('proteus-video')) ? 'Proteus' : new URL(res.url || stream.url).host, type = (res.headers.get('content-type') ?? '').split(';')[0] || 'no content type';
  if (res.status !== 206 && res.status !== 200) {
    const event = await record(res.url || stream.url, res);
    return {ok: false, said: `${stream.title} from ${host}: ${said(event)}`, verdict: verdictOf([event])};
  }
  const bytes = await firstBytes(res, HEAD_BYTES);
  if (isStandIn({}, res.url)) return {ok: false, said: `${stream.title}: ${host} sent it on to a stand-in clip`, verdict: 'standin'};
  const format = formatOf(bytes);
  if (!format) return {ok: false, said: `${stream.title} from ${host}: ${res.status} ${type}, not video (starts "${clean(new TextDecoder().decode(bytes.subarray(0, 40)), 40)}")`, verdict: 'changed'};
  const total = Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? (res.status === 200 ? res.headers.get('content-length') : 0) ?? 0);
  const seconds = format === 'MP4' ? mp4Seconds(bytes) : null;
  const bits = [`${res.status} ${type}`, total ? mb(total) : 'size not given', format, seconds ? clock(seconds) : '', `from ${host}`].filter(Boolean);
  const line = `${stream.title}: ${bits.join(', ')}`;
  if (seconds && isStandIn({duration: seconds}, res.url)) return {ok: false, said: `${line}: ${Math.round(seconds)} s long, a stand-in`, verdict: 'standin'};
  const listed = Number(stream.behaviorHints?.videoSize ?? 0);
  if (total && listed && Math.abs(total - listed) > listed * 0.01) return {ok: false, said: `${line}, but the list said ${mb(listed)}: a stand-in?`, verdict: 'standin'};
  if (total && format !== 'HLS playlist' && format !== 'DASH manifest' && total < SMALLEST) return {ok: false, said: `${line}: too small for a film or an episode, a stand-in?`, verdict: 'standin'};
  return {ok: true, said: line};
}

/* One run of the flow for one title: each step's line, and the first that broke. */
async function attempt({type, id, best}, round) {
  const events = [], timings = [], steps = [];
  const ctx = configContext(RELAY ? {videoMode: 'relay', ...RELAY} : {videoMode: 'direct'}, `live:${round}:${type}:${id}`, 'https://pithos.invalid/configure');
  ctx.deadline = Date.now() + DEADLINE;
  ctx.watch = (url, res, error) => events.push(record(url, res, error));
  const started = performance.now();
  let streams = [], threw = null;
  try {streams = await streamsFor(ctx, type, id, timings);} catch (error) {threw = error;}
  const ms = Math.round(performance.now() - started);
  const seen = await Promise.all(events), of = (step) => seen.filter(event => event.step === step);
  const done = (step, line) => steps.push({step, ok: true, line});
  const broke = (step, line, verdict) => ({steps: [...steps, {step, ok: false, line}], broke: {step, line, verdict}, ms});
  if (threw) return broke('flow', `Pithos threw: ${errorText(threw)}`, 'changed');

  const look = of('lookup').at(-1), meta = look?.json?.meta;
  if (!meta?.name) return broke('lookup', `Cinemeta: ${said(look)}`, 'elsewhere');
  const year = /(19|20)\d{2}/.exec(String(meta.releaseInfo ?? meta.year ?? ''))?.[0] ?? null;
  done('lookup', `Cinemeta names it ${meta.name}${year ? ` (${year})` : ''}`);

  const tokens = of('token'), searches = of('search');
  if (tokens.some(event => event.token)) done('token', `visitor token from ${new URL(tokens.find(event => event.token).url).host}`);
  else if (!tokens.length && searches.length) done('token', 'visitor token kept from the title before');
  else return broke('token', tokens.length ? `${tokens.length} hosts tried, last: ${said(tokens.at(-1))}` : 'not asked', verdictOf(tokens));

  const answered = searches.filter(event => event.status === 200 && resultsOf(event));
  if (!answered.length) {
    const odd = searches.find(event => event.status === 200);
    return broke('search', odd ? `200 without a result list (${said(odd)})` : `${searches.length} hosts tried, last: ${said(searches.at(-1))}`, odd ? 'changed' : verdictOf(searches));
  }
  const results = answered.map(resultsOf);
  done('search', `${results.map(list => list.length).join(' then ')} results`);

  const picked = results.map(list => pickCandidate(list, meta.name, year, type !== 'series')).find(Boolean);
  const web = of('web-play').at(-1), tv = of('tv-play').at(-1), tvLogin = of('tv-login').at(-1);
  if (!picked) {
    const names = results.at(-1).slice(0, 3).map(item => `"${clean(item.title, 40)}" (type ${item.subjectType})`).join(', ');
    return broke('subject', `no result matches "${meta.name}"${year ? ` (${year})` : ''}; first: ${names || 'none'}`, 'changed');
  }
  if (!web && !tv) return broke('subject', `"${clean(picked.title, 40)}" has no subjectId or page`, 'changed');
  const query = web ? new URL(web.url).searchParams : new URL(tv.url).searchParams;
  done('subject', `"${clean(picked.title, 40)}", subject ${query.get('subjectId')}${query.get('detailPath') ? `, page ${query.get('detailPath')}` : ''}`);

  const site = playSummary('website', web, data => data);
  const app = tv ? playSummary('TV app', tv, data => ({streams: data.resources}))
    : {line: `TV app: ${tvLogin && !tvLogin.token && !tvLogin.json?.data?.token ? `login ${said(tvLogin)}` : 'not asked'}`, failed: true};
  const playable = streams.filter(stream => stream.url);
  const playLine = `${site.line}; ${app.line}`;
  if (!playable.length) {
    if (ctx.late) return broke('play', `${playLine}; out of time`, 'unreachable');
    if ((site.standIns || app.standIns) && !site.files && !app.files) return broke('play', playLine, 'standin');
    const failed = [site.failed && web, app.failed && (tv ?? tvLogin)].filter(Boolean);
    return broke('play', playLine, failed.length ? verdictOf(failed) : 'changed');
  }
  done('play', `${playLine}; Pithos lists ${playable.length}`);

  const file = await checkFile(playable[0]);
  if (!file.ok) return broke('file', file.said, file.verdict);
  done('file', file.said);
  // Several labels can name one file, and Pithos keeps each file at its lowest, so the top label is a real file's.
  const top = Number(/(\d{3,4})p/.exec(playable[0].title ?? '')?.[1] ?? 0);
  if (best && top < best) return broke('quality', `the best file is ${top ? `${top}p` : 'unlabelled'}; MovieBox had ${best}p`, 'lower');
  if (best) done('quality', `${top}p, as before`);
  return {steps, ms};
}

const lines = [];
const say = (line = '') => {lines.push(line); console.log(line);};
const titles = process.argv.slice(2).length
  ? process.argv.slice(2).map(arg => {const [type, ...id] = arg.split(':'); return {type, id: id.join(':'), label: `${type} ${id.join(':')}`};})
  : TITLES;
say(`Pithos live check, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, ${RELAY ? 'through Proteus' : 'straight from MovieBox'}`);
const failures = [];
for (const title of titles) {
  if (!['movie', 'series'].includes(title.type) || !/^tt\d+(?::\d+:\d+)?$/.test(title.id)) {say(`skipped "${title.type}:${title.id}": use movie:tt123 or series:tt123:1:1`); continue;}
  say();
  let run = await attempt(title, 1);
  if (run.broke) {
    say(`${title.label}: broke at ${run.broke.step} (${run.broke.line}), trying once more in ${RETRY_MS / 1000} s`);
    await new Promise(resolve => setTimeout(resolve, RETRY_MS));
    run = await attempt(title, 2);
  }
  say(`${title.label}, ${(run.ms / 1000).toFixed(1)} s${run.ms > 12000 ? ', slower than the 12 s Pithos allows a request' : ''}`);
  for (const step of run.steps) say(`  ${step.ok ? 'ok  ' : 'FAIL'}  ${step.step.padEnd(7)}  ${step.line}`);
  if (run.broke) failures.push({title, ...run.broke});
}
say();
if (!failures.length) say('Every step worked.');
for (const {title, step, line, verdict} of failures) say(`${SERIOUS.has(verdict) ? 'BROKE' : 'COULD NOT CHECK'}: ${title.label} at ${step}: ${line}. ${VERDICT[verdict]}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`text\n${lines.join('\n')}\n\`\`\`\n`);
process.exitCode = failures.some(failure => SERIOUS.has(failure.verdict)) ? 1 : failures.length ? 2 : 0;
