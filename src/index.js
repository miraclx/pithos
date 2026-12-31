/* Pithos: MovieBox films and series for Stremio, AIOStreams and AIOHub.
   For each title it asks Cinemeta for the title's name, then MovieBox's TV app for the title (its search, then its browse
   list) and for the title's files. Each file is a plain link to MovieBox's CDN that any app plays as it is (29 Dec 2026: any user agent or
   none, no Referer, from any network, and a link fetched on one network plays on another). A title the TV app doesn't list
   is looked up in MovieBox's phone app through the person's own Proteus, when their link carries one; its files still come
   from the TV app. The same Proteus asks MovieBox's website for an episode's file sizes, which no app of MovieBox gives. */

const MANIFEST = {
  id: 'org.aiohub.pithos',
  version: '2.3.0',
  name: 'Pithos',
  description: 'MovieBox streams for Stremio.',
  resources: ['stream'],
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  catalogs: [],
  // Stremio's Configure opens /configure, where a person who runs Proteus makes their own link. The same on every link.
  behaviorHints: {configurable: true, configurationRequired: false},
};

/* MovieBox's TV app: its API checks each request's signature, made with the app's key, and needs no login (29 Dec). */
const TV_HOST = 'https://tv.aoneroom.com';
const APP_KEY = Uint8Array.from(atob('76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O'), ch => ch.charCodeAt(0));
const TV_UA = 'Dalvik/2.1.0 (Linux; U; Android 11; BRAVIA 4K VH2 Build/RP1A.200720.011)';
const TV_APP = {package_name: 'com.community.mbox.tv', version_code: 50040023};

/* The whole answer inside 8 s: AIOStreams waits about 10. The three calls take about 1 s from Nigeria. */
const BUDGET = 8000;
const CACHE_MS = 5 * 60 * 1000, CACHE_MOST = 500;
/* A title's match (its MovieBox title, its versions, Cinemeta's name) is kept 7 days in the Workers Cache API of each place
   Pithos runs, so a title asked again skips Cinemeta, the search and the browse list: only its files are asked, and their
   links re-sign hourly so they are never kept that long. A title not found is kept 12 hours. */
const MATCH_S = 7 * 86400, NONE_S = 12 * 3600;
/* A title's versions served, original first: each costs its own file calls. */
const MOST_VERSIONS = 6;
/* MovieBox's stand-ins: a short clip in place of the title (every title on its phone and web routes, 25 Dec 2026). */
export const isStandIn = (file) => (Number(file.duration) > 0 && Number(file.duration) < 120) || /\/other\//.test(String(file.url));

/* ---------- MD5 and HMAC-MD5 (Web Crypto has neither) ---------- */
const SHIFT = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
const enc = (value) => value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
const hex = (bytes) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

export function md5Bytes(input) {
  const data = enc(input), len = data.length, total = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(total);
  buf.set(data); buf[len] = 0x80;
  const view = new DataView(buf.buffer), bits = BigInt(len) * 8n;
  view.setUint32(total - 8, Number(bits & 0xffffffffn), true);
  view.setUint32(total - 4, Number((bits >> 32n) & 0xffffffffn), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const words = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(off + i * 4, true);
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      const round = i >> 4;
      if (round === 0) {f = (b & c) | (~b & d); g = i;}
      else if (round === 1) {f = (d & b) | (~d & c); g = (5 * i + 1) % 16;}
      else if (round === 2) {f = b ^ c ^ d; g = (3 * i + 5) % 16;}
      else {f = c ^ (b | ~d); g = (7 * i) % 16;}
      f = (f + a + K[i] + words[g]) >>> 0;
      a = d; d = c; c = b;
      const shift = SHIFT[round * 4 + (i % 4)];
      b = (b + ((f << shift) | (f >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  const out = new Uint8Array(16), outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true); outView.setUint32(4, b0, true); outView.setUint32(8, c0, true); outView.setUint32(12, d0, true);
  return out;
}
export const md5Hex = (value) => hex(md5Bytes(value));
export function hmacMd5B64(key, message) {
  const k = key.length > 64 ? md5Bytes(key) : key, data = enc(message);
  const inner = new Uint8Array(64 + data.length), outer = new Uint8Array(64 + 16);
  for (let i = 0; i < 64; i++) {const byte = k[i] ?? 0; inner[i] = byte ^ 0x36; outer[i] = byte ^ 0x5c;}
  inner.set(data, 64); outer.set(md5Bytes(inner), 64);
  let text = ''; for (const byte of md5Bytes(outer)) text += String.fromCharCode(byte);
  return btoa(text);
}

/* ---------- MovieBox's TV API ---------- */
/* One made-up TV per isolate, made on its first call (Workers allow no random values at load). */
let tvInfo = '';
const clientInfo = () => tvInfo ||= JSON.stringify({device_id: hex(crypto.getRandomValues(new Uint8Array(16))), os_version: '11', gaid: crypto.randomUUID(), ...TV_APP});
/* The signature MovieBox checks, its TV and phone apps alike: method, accept, content type, the body's length in bytes
   and its MD5 (both empty with no body), the time, and the path with its query sorted. */
export function signature(method, contentType, path, params, body, ts) {
  const query = Object.entries(params).map(([key, value]) => [key, String(value)]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`).join('&');
  const canonical = [method, 'application/json', contentType, body === null ? '' : String(enc(body).length), String(ts),
    body === null ? '' : md5Hex(body), query ? `${path}?${query}` : path].join('\n');
  return `${ts}|2|${hmacMd5B64(APP_KEY, canonical)}`;
}
export const tvSignature = (path, params, ts) => signature('GET', 'application/json', path, params, null, ts);
/* One GET to the TV API: its data, or an error naming what MovieBox answered. ctx.said keeps each answer, for the log. */
async function tv(ctx, path, params, quiet = false) {
  const ms = ctx.deadline - Date.now();
  if (ms < 300) throw new Error('out of time');
  const ts = Date.now();
  const query = Object.entries(params).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  const res = await fetch(`${TV_HOST}${path}?${query}`, {
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': TV_UA,
      'x-client-token': `${ts},${md5Hex(String(ts).split('').reverse().join(''))}`,
      'x-tr-signature': tvSignature(path, params, ts),
      'x-client-info': clientInfo(),
    },
    signal: AbortSignal.timeout(ms),
  });
  const json = await res.json().catch(() => null);
  if (!quiet) ctx.said.push(`${path.split('/').pop()} ${res.status}${json && json.code !== 0 ? ` code ${json.code} ${String(json.message ?? '').slice(0, 40)}` : ''}`);
  if (res.status !== 200 || json?.code !== 0) throw new Error(`MovieBox answered ${res.status}`);
  return json.data ?? {};
}
const search = async (ctx, keyword, isMovie) => (await tv(ctx, '/wefeed-tv-bff/search/result', {keyword, page: 1, perPage: 20, subjectType: isMovie ? 1 : 2})).items ?? [];
/* MovieBox's search leaves out many titles its TV app still plays (29 Dec: 42 of 105 titles from its own charts, Lucifer, Silo
   and Emily in Paris among them, with or without a sign-in; its phone app and website search leave out the same). Its browse
   list has them, filtered by kind, year, country and genre, newest first, a few hundred to a list. So a title the search
   misses is looked for there: in each of its genres (up to 3), 4 pages of 50, all at once. */
const COUNTRIES = new Set('United States,United Kingdom,Korea,Japan,Bangladesh,China,Egypt,France,Germany,India,Indonesia,Iraq,Italy,Ivory Coast,Kenya,Lebanon,Mexico,Morocco,Nigeria,Pakistan,Philippines,Russia,Saudi Arabia,South Africa,Spain,Syria,Thailand,Malaysia,Turkey'.split(','));
const GENRES = new Set('Crime,Action,Comedy,Thriller,Adventure,Animation,Biography,Documentary,Drama,Family,Fantasy,Film-Noir,Game-Show,History,Horror,Music,Musical,Mystery,News,Reality-TV,Romance,Sci-Fi,Short,Sport,Talk-Show,War,Western'.split(','));
export const yearList = (year) => {const y = Number(year); return !y ? null : y >= 2020 ? String(y) : y >= 1980 ? `${Math.floor(y / 10) * 10}s` : 'Other';};
export function browseAsks(meta, isMovie) {
  const year = yearList(meta.year), base = {channelId: isMovie ? 1 : 2, sort: 'Latest', perPage: 50, ...(year ? {year} : {}), ...(COUNTRIES.has(meta.country) ? {country: meta.country} : {})};
  const genres = (meta.genres ?? []).filter(genre => GENRES.has(genre)).slice(0, 3);
  return (genres.length ? genres.map(genre => ({...base, genre})) : [base]).flatMap(slice => [1, 2, 3, 4].map(page => ({...slice, page})));
}
async function browse(ctx, meta, isMovie) {
  const pages = await Promise.all(browseAsks(meta, isMovie).map(params => tv(ctx, '/wefeed-tv-bff/filter/list', params, true).then(data => data.items ?? [], () => null)));
  ctx.said.push(`browse ${pages.filter(Boolean).length}/${pages.length}`);
  return pages.flatMap(page => page ?? []);
}
/* A title's versions: MovieBox keeps each audio as its own title (dub-info: "Original Audio" en, "Hindi dub" hi, and "English
   sub", the original audio with subtitles, type 1). Each names its language by code. */
const versionsOf = async (ctx, subjectId) => (await tv(ctx, '/wefeed-tv-bff/subject/dub-info', {subjectId}).catch(() => ({}))).items ?? [];
/* A title's files with what MovieBox says of each, read from its API only (no file is read):
   - size: play-info gives none. For a film, the app's download list (subject/resource) has each file's size and subtitles under
     the same resourceId (30 Dec: Elf's five sizes there are the CDN's own byte counts). For an episode that list holds only
     placeholders, so it isn't asked: an episode's sizes are the ones kept, or MovieBox's website's through the person's
     Proteus (sizesFor), when they are in by the time the files are. Otherwise an episode goes out with no size.
   - subtitles: an episode's come from stream-captions, one call a file, all at once. Each link lasts 7 days (its CloudFront policy). */
async function filesOf(ctx, subjectId, season, episode) {
  const film = !season && !episode;
  const asked = Date.now(), sizing = film ? null : sizesFor(ctx, subjectId, season, episode);
  const [play, listed] = await Promise.all([
    tv(ctx, '/wefeed-tv-bff/subject/play-info', {subjectId, se: season, ep: episode}),
    film ? tv(ctx, '/wefeed-tv-bff/subject/resource', {subjectId, se: 0, ep: 0}, true).catch(() => null) : null,
  ]);
  const files = play.resources ?? [], byId = new Map((listed?.items ?? []).map(item => [String(item.resourceId), item]));
  const captions = film ? files.map(file => byId.get(String(file.resourceId))?.captions ?? [])
    : await Promise.all(files.map(file => tv(ctx, '/wefeed-tv-bff/subject/stream-captions', {subjectId, streamId: file.resourceId, se: season, ep: episode}, true).then(data => data.captions ?? [], () => [])));
  // The files are ready: the sizes get SIZE_GRACE more, never past the answer's own deadline.
  let timer;
  const sized = sizing && await Promise.race([sizing, new Promise(resolve => {timer = setTimeout(() => resolve({late: true}), Math.max(0, Math.min(SIZE_GRACE, ctx.deadline - Date.now() - 300)));})]).finally(() => clearTimeout(timer));
  const out = files.map((file, n) => ({...file, size: Number(byId.get(String(file.resourceId))?.size) || (sized?.sizes ? sizeOf(file, sized.sizes) : 0), captions: captions[n]}));
  ctx.said.push(`files ${out.length} sized ${out.filter(file => file.size).length} subtitled ${out.filter(file => file.captions.length).length}`);
  // One entry an episode's version, for the log: how many files got a size, from where, and how long the sizes took.
  if (sized) ctx.said.push(sized.late ? `sizes late ${Date.now() - asked} ms` : sized.failed ? `sizes failed ${sized.failed} ${sized.ms} ms`
    : `sizes ${out.filter(file => file.size).length} of ${out.length} from ${sized.from} ${sized.ms} ms${sized.said ? ` ${sized.said}` : ''}`);
  return out;
}

async function cinemeta(ctx, type, imdbId) {
  const res = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${imdbId}.json`, {signal: AbortSignal.timeout(Math.max(300, ctx.deadline - Date.now()))});
  ctx.said.push(`cinemeta ${res.status}`);
  const meta = res.ok ? (await res.json().catch(() => null))?.meta : null;
  if (!meta?.name) return null;
  return {name: String(meta.name), year: /(19|20)\d{2}/.exec(String(meta.releaseInfo ?? meta.year ?? ''))?.[0] ?? null,
    genres: Array.isArray(meta.genres) ? meta.genres.map(String) : [], country: String(meta.country ?? '').split(',')[0].trim(),
    minutes: Number(/(\d+)\s*min/.exec(String(meta.runtime ?? ''))?.[1]) || 0};
}

/* ---------- MovieBox's phone app, through Proteus, for a title the TV app doesn't list ---------- */
/* About 1 title in 100 is in neither the TV app's search nor its browse list, though the TV app plays it by its id (30 Dec
   2026: "The Wedding Party" (2016), "Friends Sex and Games"). The phone app's search lists them, but its API turns away
   Cloudflare (440) and GitHub (403). So when a person's link carries their Proteus (made on /configure), a
   title the TV app misses is searched for there, through Proteus, on a computer MovieBox answers. Only
   the search goes through it: the title's id comes back, and its files come from the TV app as always, so playing never
   needs that computer. Without a Proteus, a miss is a miss. */
const PHONE_HOSTS = ['https://api3.aoneroom.com', 'https://api4.aoneroom.com', 'https://api5.aoneroom.com', 'https://api6.aoneroom.com'];
const PHONE_UA = 'com.community.mbox.in/50020130 (Linux; U; Android 14; en_US; Pixel 8; Build/UD1A.230803.041; Cronet/145.0.7582.0)';
const PHONE_APP = {package_name: 'com.community.mbox.in', version_name: '4.0.03.0920.03', version_code: 50020130};
/* The phone app's search needs a visitor token (without one: 441 "miss token", 30 Dec). Any of these hands one out, in its
   x-user header; it lasts 90 days and is kept 7, and one MovieBox refuses is minted again on the spot. */
const PHONE_TOKEN_ASKS = [
  ['https://apig.inmoviebox.com', '/wefeed-mobile-bff/tab/ranking-list', {tabId: 0, categoryType: '4516404531735022304', page: 1, perPage: 1}],
  ...PHONE_HOSTS.map(host => [host, '/wefeed-mobile-bff/tab-operating', {page: 1, tabId: 0, version: ''}]),
];
const TOKEN_S = 7 * 86400;
/* The computer Proteus runs on may be asleep or off. The answer waits on it at most 4 s (less when the TV app's lookups
   have used the time), leaving 1.5 s for the title's files. A lookup still going then carries on past the answer, 20 s
   in all, and keeps what it finds, so the next ask of that title has it. */
const PHONE_WAIT = 4000, FILES_MS = 1500, PHONE_MOST = 20000, PHONE_CALL = 8000;

const b64url = (bytes) => {let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');};
/* A Proteus link: base64url(the JSON claim) '.' base64url(HMAC-SHA256(secret, that)). The claim allows one URL, one
   method, these headers and, with a body, that body's SHA-256, for five minutes (proteus src/main.rs, struct Claim). */
export async function proteusLink(secret, claim) {
  const body = b64url(enc(JSON.stringify(claim)));
  const key = await crypto.subtle.importKey('raw', enc(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return `${body}.${b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(body))))}`;
}
/* Proteus's own one-line refusals (proteus src/main.rs). An answer that is none of these, no JSON and no success is a
   gateway's page: Proteus itself didn't answer. */
const PROTEUS_SAYS = new Set(['malformed', 'bad signature', 'bad payload', 'no target', 'expired', 'bad method', 'bad header', 'bad rewrite', 'bad prefix', 'bad path', 'unknown field', 'target not allowed', 'body mismatch', 'body too large', 'body unreadable', 'method not allowed', 'target timed out', 'target unreachable']);
/* One request through the person's Proteus, its link allowing this URL, method and headers (and body) only: the answer,
   its JSON and Proteus's own refusal, if any. Throws when Proteus didn't answer, or refused the link (a wrong secret, a
   clock off), so nothing else is tried through it for nothing. */
async function viaProteus(ctx, url, {method = 'GET', headers, bodyText = null, ms}) {
  const claim = {u: url, m: method, h: headers, exp: Math.floor(Date.now() / 1000) + 300,
    ...(bodyText === null ? {} : {b: b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc(bodyText))))})};
  const res = await fetch(`${ctx.proteus.url}/s/${await proteusLink(ctx.proteus.secret, claim)}`, {method, body: bodyText ?? undefined, signal: AbortSignal.timeout(ms)})
    .catch(() => {throw new Error('Proteus did not answer');});
  const said = res.status >= 400 ? (await res.clone().text().catch(() => '')).trim().slice(0, 40) : '';
  const json = /json/i.test(res.headers.get('content-type') ?? '') ? await res.json().catch(() => null) : null;
  if (res.status >= 400 && !json && !PROTEUS_SAYS.has(said)) throw new Error(`Proteus did not answer (${res.status})`);
  if (said === 'bad signature' || said === 'expired' || said === 'bad header' || said === 'unknown field') throw new Error(`Proteus: ${said}`);
  return {res, json, said};
}
/* One call to the phone app's API through Proteus: MovieBox's status, its JSON and the token it hands out. */
let phoneDevice = '';
async function phoneCall(ctx, host, path, {method = 'GET', params = {}, body = null, token = null} = {}) {
  const ms = Math.min(PHONE_CALL, ctx.deadline - Date.now());
  if (ms < 300) throw new Error('out of time');
  const bodyText = body === null ? null : JSON.stringify(body), contentType = bodyText === null ? 'application/json' : 'application/json; charset=utf-8';
  const query = Object.entries(params).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  const ts = Date.now();
  phoneDevice ||= hex(crypto.getRandomValues(new Uint8Array(16)));
  const headers = {
    accept: 'application/json', 'content-type': contentType, 'user-agent': PHONE_UA,
    'x-client-token': `${ts},${md5Hex(String(ts).split('').reverse().join(''))}`,
    'x-tr-signature': signature(method, contentType, path, params, bodyText, ts),
    'x-client-info': JSON.stringify({...PHONE_APP, os: 'android', os_version: '14', device_id: phoneDevice, install_store: 'official', brand: 'google', model: 'Pixel 8', system_language: 'en', net: 'NETWORK_WIFI', region: 'NG', timezone: 'Africa/Lagos', sp_code: ''}),
    'x-client-status': '0', ...(token ? {authorization: `Bearer ${token}`} : {}),
  };
  const {res, json, said} = await viaProteus(ctx, `${host}${path}${query ? `?${query}` : ''}`, {method, headers, bodyText, ms});
  let handed = null; try {handed = JSON.parse(res.headers.get('x-user') || '{}').token || null;} catch {handed = null;}
  ctx.said.push(`phone ${path.split('/').pop()} ${res.status}${json && json.code !== 0 ? ` code ${json.code}` : said ? ` ${said}` : ''}`);
  return {status: res.status, json, token: typeof handed === 'string' ? handed : null};
}
const TOKEN_KEY = 'https://pithos.shared/v1/phone-token';
async function phoneToken(ctx, fresh = false) {
  if (fresh) await globalThis.caches?.default?.delete(TOKEN_KEY).catch(() => {});
  else {const kept = await cacheGet(TOKEN_KEY); if (kept?.token) return kept.token;}
  // Every way at once, the first token wins.
  const token = await Promise.any(PHONE_TOKEN_ASKS.map(async ([host, path, params]) => {
    const got = await phoneCall(ctx, host, path, {params});
    if (!got.token) throw new Error('no token');
    return got.token;
  })).catch(error => {throw error?.errors?.find(one => /Proteus/.test(one?.message)) ?? new Error('no phone token');});
  await cachePut(TOKEN_KEY, {token}, TOKEN_S);
  return token;
}
/* The phone app's search: its results, each a title with its id (subjectId), name, kind and date. MovieBox's own refusal
   of the token (401, 407, 441) mints another once; a host that fails hands over to the next. */
async function phoneSearch(ctx, keyword) {
  let token = await phoneToken(ctx);
  for (let round = 0; round < 2; round++) {
    let refused = false;
    for (const host of PHONE_HOSTS) {
      const got = await phoneCall(ctx, host, '/wefeed-mobile-bff/subject-api/search/v2', {method: 'POST', body: {page: 1, perPage: 20, keyword, restrictKid: 1}, token});
      if ([401, 407, 441].includes(got.status) || [401, 407, 441].includes(got.json?.code)) {refused = true; break;}
      if (got.status === 200 && got.json?.code === 0) {
        const groups = got.json.data?.results ?? got.json.data?.items ?? [];
        return (Array.isArray(groups) ? groups : []).flatMap(group => Array.isArray(group?.subjects) ? group.subjects : group?.subjectId ? [group] : []);
      }
    }
    if (!refused) break;
    token = await phoneToken(ctx, true);
  }
  throw new Error('the phone app did not answer');
}

/* ---------- an episode's file sizes, from MovieBox's website through Proteus ---------- */
/* MovieBox's TV app gives no episode's size (play-info has none, its download list only placeholders), nor its phone app
   (every size the stand-in's 824,720 bytes). Its website's download list has them all, one call an episode for every
   resolution (31 Dec 2026: Snowpiercer S1E1's 5 sizes and Breaking Bad S1E1's 4 are the CDN's own byte counts, and the
   files are play-info's, path for path). It answers every Cloudflare server 403 "invalid region", so it is asked through
   the person's Proteus, when their link carries one. Playing never waits on that computer: the ask starts with play-info,
   and the answer goes out without sizes when they aren't in by the time its files are, plus SIZE_GRACE. A late answer
   carries on and is kept, so the next ask of that episode has its sizes.
   Kept 7 days per title, season and episode, for everyone, like a title's match: asking again needs no Proteus, and an
   episode a Proteus link sized shows its size on the plain link too. The website having none (a region it refuses,
   an episode it lacks) is kept 12 hours; a Proteus that didn't answer isn't kept, so it is asked again next time. */
const WEB_HOST = 'https://h5.aoneroom.com';
const WEB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
/* 300 ms: MovieBox's website answered in 650-900 ms from Lagos (31 Dec), the TV app's play-info and captions take about
   as long, and both start together, so the sizes are mostly in already; the grace catches the few just behind, at a
   third of a typical answer at most. SIZE_CALL: the ask's own limit, past the answer. */
const SIZE_GRACE = 300, SIZE_CALL = 8000;
/* The website lists a title's files only to a Referer naming the title's page, /movies/<name>-<slug>. The name is
   anything; the slug is the title's id in base 62 (0-9a-zA-Z), its digits least significant first (31 Dec:
   352635356375831584, Snowpiercer, is gmpNqcz43q). With another slug, or none, the list is empty. */
const BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function webSlug(subjectId) {
  let n; try {n = BigInt(String(subjectId));} catch {return '';}
  if (n < 0n) return '';
  let out = '';
  do {out += BASE62[Number(n % 62n)]; n /= 62n;} while (n > 0n);
  return out;
}
const sizesKey = (subjectId, se, ep) => `https://pithos.sizes/v1/${subjectId}/${se}/${ep}`;
/* What the website lists, kept: each file's height, its path on the CDN and its size. No link: the path carries no
   signature. */
export const sizesFrom = (downloads) => (Array.isArray(downloads) ? downloads : []).map(one => {
  let path = ''; try {path = new URL(one.url).pathname;} catch {path = '';}
  return {p: height(one), path, size: Number(one.size) || 0};
}).filter(one => one.p && one.size > 0);
/* A file's size from the website's list of the same title (each dub is a title of its own, so a list is never matched
   across them): the entry of the same resolution, and when both name a path, the same path, so a file MovieBox has since
   replaced gets no size rather than the old one's. 0 when none fits. */
export function sizeOf(file, sizes) {
  let path = ''; try {path = new URL(file.url).pathname;} catch {path = '';}
  const same = (sizes ?? []).filter(one => one.p === height(file));
  return (same.find(one => one.path && one.path === path) ?? (same.length === 1 && (!same[0].path || !path) ? same[0] : null))?.size ?? 0;
}
const sizeAsks = new Map();
async function askWebsite(ctx, subjectId, se, ep) {
  const started = Date.now(), query = `subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}`;
  const headers = {
    'user-agent': WEB_UA, accept: 'application/json', 'x-client-info': JSON.stringify({timezone: 'Africa/Lagos'}),
    referer: `${WEB_HOST}/movies/x-${webSlug(subjectId)}?id=${encodeURIComponent(subjectId)}&type=/movie/detail&detailSe=${se}&detailEp=${ep}&lang=en`,
  };
  try {
    const {res, json} = await viaProteus(ctx, `${WEB_HOST}/wefeed-h5-bff/web/subject/download?${query}`, {headers, ms: SIZE_CALL});
    if (!json) throw new Error(`Proteus: ${res.status}`);
    const sizes = res.status === 200 && json.code === 0 ? sizesFrom(json.data?.downloads) : [];
    await cachePut(sizesKey(subjectId, se, ep), {sizes}, sizes.length ? MATCH_S : NONE_S);
    return {sizes, from: 'proteus', ms: Date.now() - started, ...(sizes.length ? {} : {said: `website ${res.status}${json.code ? ` code ${json.code}` : ''}`})};
  } catch (error) {
    return {failed: String(error?.message ?? error).replace(/https?:\/\/\S+/g, '<url>').slice(0, 40), ms: Date.now() - started};
  }
}
/* An episode's sizes: kept, or asked through Proteus, one ask an episode at a time in each place Pithos runs. Null when
   there is nothing kept and no Proteus to ask. Never throws. */
async function sizesFor(ctx, subjectId, se, ep) {
  const started = Date.now(), kept = await cacheGet(sizesKey(subjectId, se, ep));
  if (Array.isArray(kept?.sizes)) return {sizes: kept.sizes, from: 'memory', ms: Date.now() - started};
  if (!ctx.proteus) return null;
  const key = `${subjectId}:${se}:${ep}`;
  let pending = sizeAsks.get(key);
  if (!pending) {
    pending = askWebsite(ctx, subjectId, se, ep).finally(() => sizeAsks.delete(key));
    sizeAsks.set(key, pending);
    later(ctx, pending);
  }
  return pending;
}

/* ---------- title matching ---------- */
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'les', 'le', 'la', 'des', 'de', 'du', 'un', 'une', 'version', 'francaise', 'française', 'vf', 'vostfr', 'film', 'movie', 'serie', 'série', 'season', 'saison', 'part', 'partie', 'chapter', 'chapitre']);
export const stripTitle = (value) => String(value ?? '')
  .replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ')
  .replace(/\bS\d+(?:\s*-\s*S\d+)?\b/gi, ' ').replace(/\bSaison\s*\d+\b/gi, ' ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const wordsOf = (value) => new Set(stripTitle(value).split(' ').filter(word => word && !STOP.has(word) && !/^(?:s\d+|\d+)$/.test(word)));
const numbersOf = (value) => new Set(stripTitle(value).match(/\b\d+\b/g) ?? []);

/* The search result that is this title: most of its words, the same numbers, the same kind, the nearest year. */
export function pickCandidate(items, wantedTitle, wantedYear, isMovie) {
  const want = wordsOf(wantedTitle), wantNums = numbersOf(wantedTitle);
  if (!want.size) return null;
  let best = null, bestScore = 0;
  for (const item of items) {
    if (!item || item.subjectType !== (isMovie ? 1 : 2)) continue;
    const cand = wordsOf(item.title), nums = numbersOf(item.title);
    let inter = 0; for (const word of want) if (cand.has(word)) inter++;
    if (!inter) continue;
    const inWant = inter / want.size, inCand = inter / cand.size;
    if (inWant < (want.size >= 2 ? 0.75 : 0.5) || inCand < 0.4) continue;
    if ([...wantNums].some(n => !nums.has(n)) || [...nums].some(n => !wantNums.has(n))) continue;
    const normWant = stripTitle(wantedTitle), normCand = stripTitle(item.title);
    let score = inWant * 60 + inCand * 20;
    if (normWant === normCand) score += 60;
    else if (normCand.startsWith(normWant) || normWant.startsWith(normCand)) score += 10;
    const year = /(19|20)\d{2}/.exec(String(item.releaseDate ?? ''))?.[0];
    if (wantedYear && year) {
      const diff = Math.abs(Number(year) - Number(wantedYear));
      // A title that is only like this one ("National Lampoon's Vacation" for "National Lampoon's Christmas Vacation", "Attack on
      // Titan: Junior High" for "Attack on Titan") counts only from the same year or the next (29 Dec).
      if (normWant !== normCand && diff > 1) continue;
      if (diff === 0) score += 30; else if (diff <= 1) score += 12; else if (diff > 6) score -= 20;
    }
    if (item.hasResource === false) score -= 8;
    if (dubOf(item.title)) score -= 5;
    if (score > bestScore) {bestScore = score; best = item;}
  }
  return bestScore >= 15 ? best : null;
}

/* ---------- streams ---------- */
const height = (file) => Number(/(\d{3,4})/.exec(String(file.resolution ?? ''))?.[1] ?? 0);
/* Languages by MovieBox's code: [the name an aggregator knows (AIOStreams v2.39.4 utils/language-list.ts LANGUAGES), or '' for one
   it doesn't, its display name, the ISO 639-2 code apps label subtitles by]. */
const LANGUAGE = {en: ['English', 'English', 'eng'], ja: ['Japanese', 'Japanese', 'jpn'], zh: ['Chinese', 'Chinese', 'zho'], ru: ['Russian', 'Russian', 'rus'],
  ar: ['Arabic', 'Arabic', 'ara'], pt: ['Portuguese', 'Portuguese', 'por'], es: ['Spanish', 'Spanish', 'spa'], fr: ['French', 'French', 'fra'],
  de: ['German', 'German', 'deu'], it: ['Italian', 'Italian', 'ita'], ko: ['Korean', 'Korean', 'kor'], hi: ['Hindi', 'Hindi', 'hin'],
  bn: ['Bengali', 'Bengali', 'ben'], pa: ['Punjabi', 'Punjabi', 'pan'], ta: ['Tamil', 'Tamil', 'tam'], te: ['Telugu', 'Telugu', 'tel'],
  kn: ['Kannada', 'Kannada', 'kan'], ml: ['Malayalam', 'Malayalam', 'mal'], th: ['Thai', 'Thai', 'tha'], vi: ['Vietnamese', 'Vietnamese', 'vie'],
  id: ['Indonesian', 'Indonesian', 'ind'], tr: ['Turkish', 'Turkish', 'tur'], fa: ['Persian', 'Persian', 'fas'], ms: ['Malay', 'Malay', 'msa'],
  nl: ['Dutch', 'Dutch', 'nld'], pl: ['Polish', 'Polish', 'pol'], uk: ['Ukrainian', 'Ukrainian', 'ukr'], el: ['Greek', 'Greek', 'ell'],
  he: ['Hebrew', 'Hebrew', 'heb'], sv: ['Swedish', 'Swedish', 'swe'], ur: ['', 'Urdu', 'urd'], yo: ['', 'Yoruba', 'yor'], ha: ['', 'Hausa', 'hau'],
  ig: ['', 'Igbo', 'ibo'], sw: ['', 'Swahili', 'swa'], zu: ['', 'Zulu', 'zul'], af: ['', 'Afrikaans', 'afr'], fil: ['', 'Filipino', 'fil'],
  tl: ['', 'Tagalog', 'tgl'], ku: ['', 'Kurdish', 'kur'], in_id: ['Indonesian', 'Indonesian', 'ind'],
  esla: ['Latino', 'Spanish (Latin America)', 'spa'], ptbr: ['Portuguese', 'Portuguese (Brazil)', 'por']};
export const languageOf = (code) => LANGUAGE[String(code ?? '').toLowerCase()] ?? null;
/* One stream per file, best first. Several qualities can name one file (play-info/v2 named a 480p file 2160p, 25 Dec), so each
   file keeps its lowest label. Everything an aggregator reads from a stream (AIOStreams v2.39.4, parser/streams.ts) is filled
   from what MovieBox said:
   - behaviorHints.filename, named like a release ("Elf (2003) English 1080p H264.mp4"): the title, so it matches the title; the
     audio language when MovieBox names one the aggregator knows, so a dub ranks as a dub and the original as the original;
     "Dubbed" after it on every dub ("Jagun Jagun 2 (2026) French Dubbed 1080p H264.mp4"), never on the original, so an
     aggregator can rank dubs below the original even when the original's language is one it doesn't know (AIOStreams
     v2.39.4 knows no Yoruba, and marks a stream "Original" only when it parses the title's original language from it);
     the resolution; the video codec.
   - behaviorHints.videoSize (getSize) when known, so size limits apply; behaviorHints.duration in seconds (getDuration), so with
     the size it has a bitrate, and its running time can be checked against the title's.
   - subtitles: MovieBox's own for this file, each with its language.
   - behaviorHints.bingeGroup, so an app playing the next episode keeps to Pithos at the same resolution; notWebReady for HEVC,
     which browsers can't play in MP4.
   Not known without reading the file, so not said: audio codec and channels, HDR or Dolby Vision, the release's source. */
export function streamsOf(resources, name = '', audio = null, dub = false) {
  const seen = new Set(), out = [];
  for (const file of [...resources].sort((a, b) => height(a) - height(b))) {
    let url;
    try {url = new URL(file.url);} catch {continue;}
    if (url.protocol !== 'https:' || isStandIn(file) || seen.has(url.host + url.pathname)) continue;
    seen.add(url.host + url.pathname);
    const p = height(file) ? `${height(file)}p` : '', codec = String(file.codec ?? '').toUpperCase(), hevc = /^(H265|HEVC)$/.test(codec);
    const title = [p, 'MP4', codec, audio?.[1]].filter(Boolean).join(' · ');
    const size = Number(file.size) > 0 ? Number(file.size) : 0, seconds = Number(file.duration) > 0 ? Number(file.duration) : 0;
    const subtitles = (file.captions ?? []).filter(caption => /^https:\/\//.test(String(caption.url))).map(caption => ({
      id: `pithos-${caption.captionId}`, url: caption.url, lang: languageOf(caption.languageCode ?? caption.language)?.[2] ?? String(caption.languageCode ?? caption.language ?? 'und')}));
    out.unshift({name: 'Pithos', title, description: `MovieBox · ${title}`, url: url.href, ...(subtitles.length ? {subtitles} : {}), behaviorHints: {
      ...(name ? {filename: `${[name, audio?.[0], dub ? 'Dubbed' : '', p, codec].filter(Boolean).join(' ')}.mp4`} : {}),
      ...(size ? {videoSize: size} : {}), ...(seconds ? {duration: seconds} : {}),
      bingeGroup: `pithos|${p || 'file'}${audio?.[0] ? `|${audio[0]}` : ''}`, ...(hevc ? {notWebReady: true} : {})}});
  }
  return out;
}
const SAYS = {
  moviebox: 'MovieBox isn’t answering right now. Try this title again in a few minutes.',
  slow: 'MovieBox took too long to answer. Open this title again to retry.',
  standin: 'MovieBox is sending a short stand-in clip instead of this title. Try it again later.',
};
/* MovieBox names a dub in brackets after the title: "[English]", "[Hindi dub]". "[English sub]" is the original audio with
   subtitles, so it is no dub. Only a language MovieBox dubs into counts. */
const DUBS = new Set('English French Hindi Arabic Indonesian Bengali Urdu Punjabi Tamil Telugu Malayalam Kannada Tagalog Russian Kurdish Spanish Portuguese German Italian Japanese Korean Chinese Turkish Thai Swahili Yoruba Hausa Igbo Zulu'.split(' '));
export function dubOf(title) {
  const [, language, kind] = /\[([A-Za-z]+)(?: (dub|sub))?\]\s*$/i.exec(String(title ?? '')) ?? [];
  return language && kind?.toLowerCase() !== 'sub' && DUBS.has(language[0].toUpperCase() + language.slice(1).toLowerCase()) ? language[0].toUpperCase() + language.slice(1).toLowerCase() : '';
}
const cache = new Map();
/* The Workers Cache API of the place Pithos runs: a title's match, and the phone app's visitor token. */
async function cacheGet(key) {
  const hit = await globalThis.caches?.default?.match(key).catch(() => null);
  return hit ? hit.json().catch(() => null) : null;
}
const cachePut = (key, value, seconds) => globalThis.caches?.default?.put(key,
  new Response(JSON.stringify(value), {headers: {'content-type': 'application/json', 'cache-control': `max-age=${seconds}`}})).catch(() => {});
const matchKey = (type, imdbId) => `https://pithos.match/v1/${type}/${imdbId}`;
const matchGet = (type, imdbId) => cacheGet(matchKey(type, imdbId));
const matchPut = (type, imdbId, value, seconds) => cachePut(matchKey(type, imdbId), value, seconds);
/* A title not found, kept 12 hours with Cinemeta's answer, so a Proteus can still be asked for it without asking Cinemeta
   or the TV app again. asked: the phone app was asked (or the title it named was another film), so it isn't asked again. */
const keepNone = (type, imdbId, meta, asked = false) => matchPut(type, imdbId, {none: true, meta, ...(asked ? {asked: true} : {})}, NONE_S);
/* The streams for one Stremio id. Only MovieBox's real answers are kept, for 5 minutes; a failure is asked again. A miss
   kept for a link without a Proteus is no miss for a link with one, so the two are kept apart. */
// A language MovieBox names that has no code here ("Swahili dub"): shown by its name, unknown to an aggregator.
const namedAudio = (name) => {const said = String(name ?? '').replace(/\s*(dub|sub)$/i, '').trim(); return said && !/^original/i.test(said) ? ['', said, ''] : null;};
// Work that may finish after the answer: kept past it by the Worker's waitUntil when there is one.
const later = (ctx, promise) => ctx.waitUntil ? ctx.waitUntil(promise) : promise;
const yearOffOf = (meta, item) => {const year = /(19|20)\d{2}/.exec(String(item?.releaseDate ?? ''))?.[0]; return meta.year && year ? Math.abs(Number(year) - Number(meta.year)) : 0;};
/* Finding a title: Cinemeta's name, year and running time, then MovieBox's title and its versions. The search first. It
   settles the title only with exactly this name from the same year or the next: the search often has another title of the
   same name and leaves out the right one ("Obsession" 2022 for 2026's, "The Wedding Party" 2025 for 2016's, 30 Dec).
   Otherwise the browse list, filtered by year, is asked, and a title of exactly this name there wins. Null: Cinemeta had
   no answer, so nothing is kept. */
async function findMatch(ctx, type, imdbId, isMovie) {
  const meta = await cinemeta(ctx, type, imdbId);
  if (!meta) return null;
  const exact = (item) => Boolean(item) && stripTitle(item.title) === stripTitle(meta.name);
  let picked = pickCandidate(await search(ctx, stripTitle(meta.name).slice(0, 80) || meta.name, isMovie), meta.name, meta.year, isMovie);
  if (!exact(picked) || yearOffOf(meta, picked) > 1) {
    const listed = pickCandidate(await browse(ctx, meta, isMovie), meta.name, meta.year, isMovie);
    if (listed && (!picked || (exact(listed) && (!exact(picked) || yearOffOf(meta, listed) < yearOffOf(meta, picked))))) picked = listed;
  }
  if (!picked) return {none: true, meta};
  return {meta, picked: {subjectId: picked.subjectId, title: picked.title, releaseDate: picked.releaseDate}, versions: await versionsOf(ctx, picked.subjectId), yearOff: yearOffOf(meta, picked)};
}

/* Asking the phone app, through Proteus, for a title the TV app missed: its id, then its versions from the TV app. Every
   outcome is kept: a find 7 days, as the TV app's; "not there" 12 hours, not asked again; a Proteus that failed 12 hours
   as a miss that asks Proteus again. One lookup a title at a time in each place Pithos runs. */
const phoneAsks = new Map();
async function phoneLookup(ctx, type, imdbId, meta, isMovie) {
  const own = {...ctx, deadline: Date.now() + PHONE_MOST};
  try {
    const picked = pickCandidate(await phoneSearch(own, stripTitle(meta.name).slice(0, 80) || meta.name), meta.name, meta.year, isMovie);
    if (!picked) {own.said.push('phone: none'); await keepNone(type, imdbId, meta, true); return {none: true};}
    const match = {meta, picked: {subjectId: picked.subjectId, title: picked.title, releaseDate: picked.releaseDate}, versions: await versionsOf(own, picked.subjectId), yearOff: yearOffOf(meta, picked), phone: true};
    await matchPut(type, imdbId, match, MATCH_S);
    // One line a find, to count what the phone app adds.
    console.log(JSON.stringify({pithos: 'phone', imdb: imdbId, type}));
    return {found: match};
  } catch (error) {
    own.said.push(String(error?.message ?? error).replace(/https?:\/\/\S+/g, '<url>').slice(0, 80));
    await keepNone(type, imdbId, meta);
    return {failed: true};
  }
}
/* The phone app's answer, or null when there is nothing to ask: no Proteus, or it was asked already. slow: the answer
   can't wait longer; the lookup goes on and keeps what it finds. */
async function askPhone(ctx, type, imdbId, isMovie, match) {
  if (!ctx.proteus || match.asked || match.phone) return null;
  const meta = match.meta ?? await cinemeta(ctx, type, imdbId);
  if (!meta) return null;
  const key = `${type}:${imdbId}`;
  let pending = phoneAsks.get(key);
  if (!pending) {
    pending = phoneLookup(ctx, type, imdbId, meta, isMovie).finally(() => phoneAsks.delete(key));
    phoneAsks.set(key, pending);
    later(ctx, pending);
  }
  let timer;
  const slow = new Promise(resolve => {timer = setTimeout(() => resolve({slow: true}), Math.max(0, Math.min(PHONE_WAIT, ctx.deadline - Date.now() - FILES_MS)));});
  try {return await Promise.race([pending, slow]);} finally {clearTimeout(timer);}
}

/* A match's streams: every audio version MovieBox has of it, the original first, each its own stream labelled with its
   language. Null when it is another film of the same name. */
async function serve(ctx, type, imdbId, match, isMovie, se, ep) {
  const {meta, picked, versions} = match;
  ctx.said.push(`picked ${String(picked.title).slice(0, 40)} ${String(picked.releaseDate ?? '').slice(0, 4)}${match.phone ? ' (phone)' : ''}`);
  // A version with subtitles (type 1) is the original's audio and is not served twice. With no versions listed, the title
  // found alone, its language from a dub named in its brackets.
  const audios = versions.filter(item => item.type !== 1);
  const lead = audios.find(item => item.original);
  const served = [lead, ...audios.filter(item => item !== lead)].filter(Boolean).slice(0, MOST_VERSIONS)
    .map(item => ({subjectId: item.subjectId, audio: languageOf(item.lanCode) ?? namedAudio(item.lanName), dub: !item.original}));
  if (!versions.some(item => String(item.subjectId) === String(picked.subjectId)) && served.length < MOST_VERSIONS)
    served.push({subjectId: picked.subjectId, audio: dubOf(picked.title) ? Object.values(LANGUAGE).find(item => item[1] === dubOf(picked.title)) ?? null : null, dub: Boolean(dubOf(picked.title))});
  const files = await Promise.all(served.map(one => filesOf(ctx, one.subjectId, se, ep).catch(() => [])));
  const named = isMovie ? `${meta.name}${meta.year ? ` (${meta.year})` : ''}` : `${meta.name} S${String(se).padStart(2, '0')}E${String(ep).padStart(2, '0')}`;
  // A film of this name from another year is MovieBox's dating (it often dates a title by when it was added) or another film.
  // Its length tells them apart: it is kept only when a file runs within a fifth of the film's running time (Cinemeta's),
  // so "Cry Freedom" (1987, 157 min) is not served for the 1981 film, nor a 4-hour upload for "The Wedding Party" (2016).
  if (!match.checked && isMovie && match.yearOff > 1 && meta.minutes) {
    const fits = files.flat().some(file => Math.abs(Number(file.duration) / 60 - meta.minutes) <= meta.minutes / 5);
    ctx.said.push(`year ${match.yearOff} off, length ${fits ? 'fits' : 'does not fit'}`);
    if (!fits) return null;
  }
  if (!match.kept) later(ctx, matchPut(type, imdbId, {...match, checked: true, kept: true}, MATCH_S));
  return {streams: served.flatMap((one, n) => streamsOf(files[n], named, one.audio, one.dub)), files};
}

export async function streamsFor(ctx, type, id) {
  const [imdbId, s, e] = id.split(':'), isMovie = type === 'movie', key = `${ctx.proteus ? 'phone' : 'tv'}:${type}:${id}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {ctx.said.push('cache'); if (!hit.streams.length) ctx.miss = true; return hit.streams;}
  const remember = (streams) => {
    if (cache.size >= CACHE_MOST) cache.delete(cache.keys().next().value);
    cache.set(key, {at: Date.now(), streams});
    return streams;
  };
  const trouble = (why) => [{name: 'Pithos', title: SAYS[why], description: SAYS[why], externalUrl: ctx.home}];
  try {
    const se = isMovie ? 0 : Number(s) || 1, ep = isMovie ? 0 : Number(e) || 1;
    let match = await matchGet(type, imdbId);
    const wasKept = Boolean(match);
    if (match) ctx.said.push(match.none ? 'match kept: none' : 'match kept');
    else {
      match = await findMatch(ctx, type, imdbId, isMovie);
      if (!match) return [];
    }
    let got = match.none ? null : await serve(ctx, type, imdbId, match, isMovie, se, ep);
    if (!got) {
      // The TV app has no title of this name, or only another film of it: the phone app, when there is a Proteus to ask.
      const phone = await askPhone(ctx, type, imdbId, isMovie, match);
      ctx.miss = true;
      if (phone?.slow || phone?.failed) {ctx.phone = phone.slow ? 'slow' : 'failed'; return [];}
      if (phone?.found) {
        got = await serve(ctx, type, imdbId, phone.found, isMovie, se, ep);
        if (got) ctx.miss = false;
        else later(ctx, keepNone(type, imdbId, phone.found.meta, true));
      } else if (!phone && !(wasKept && match.none)) later(ctx, keepNone(type, imdbId, match.meta, match.asked || match.phone));
      if (!got && ctx.proteus) ctx.phone = 'none';
      if (!got) return remember([]);
    }
    if (!got.streams.length && got.files.flat().some(isStandIn)) return trouble('standin');
    return remember(got.streams);
  } catch (error) {
    ctx.said.push(String(error?.message ?? error).replace(/https?:\/\/\S+/g, '<url>').slice(0, 80));
    return trouble(Date.now() >= ctx.deadline - 300 ? 'slow' : 'moviebox');
  }
}

/* ---------- a person's own Proteus, sealed in their install link ---------- */
/* Pithos is shared, so it keeps no one's Proteus. A person who runs one makes their own link on /configure:
   /c/<token>/manifest.json. The token is their Proteus URL and secret, sealed with the Worker's CONFIG_KEY: AES-256-GCM
   (a key from SHA-256 of CONFIG_KEY, a random 12-byte nonce), base64url of the nonce and the sealed bytes. GCM is
   authenticated, so a token changed by one bit doesn't open, and no one holding the link can read the Proteus out of
   it. A token that doesn't open (changed, or sealed under another key) plays as the plain link: Proteus only ever adds. */
const PRIVATE_V4 = (host) => {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || a >= 224;
};
/* A Proteus URL: https, a public host, no credentials, query or fragment. */
export function cleanProteusUrl(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  let url; try {url = new URL(value.trim());} catch {return null;}
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !host) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && PRIVATE_V4(host)) return null;
  if (host.includes(':') && (host === '::' || host === '::1' || host.startsWith('::ffff:') || /^f[cd]/.test(host) || /^fe[89ab]/.test(host))) return null;
  return url.toString().replace(/\/+$/, '');
}
const cleanSecret = (value) => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
const sealKey = async (env) => typeof env?.CONFIG_KEY === 'string' && env.CONFIG_KEY
  ? crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc(env.CONFIG_KEY)), {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']) : null;
export async function sealProteus(env, proteus) {
  const url = cleanProteusUrl(proteus?.url), secret = cleanSecret(proteus?.secret), key = await sealKey(env);
  if (!url || !secret || !key) return null;
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, key, enc(JSON.stringify({v: 2, url, secret}))));
  const out = new Uint8Array(12 + sealed.length); out.set(nonce); out.set(sealed, 12);
  return b64url(out);
}
export async function openProteus(env, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,4096}$/.test(token)) return null;
  const key = await sealKey(env).catch(() => null);
  if (!key) return null;
  try {
    const bytes = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - token.length % 4) % 4)), ch => ch.charCodeAt(0));
    const got = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.subarray(0, 12)}, key, bytes.subarray(12))));
    const url = got?.v === 2 ? cleanProteusUrl(got.url) : null, secret = got?.v === 2 ? cleanSecret(got.secret) : null;
    return url && secret ? {url, secret} : null;
  } catch {return null;}
}

/* Check Proteus: the same id-only lookup a missed title makes (the phone app's search, for "Elf"), through it. */
const CHECK_SAYS = [
  [/bad signature/, 'Proteus turned this secret away. Copy it again from ~/.config/proteus/secret on that computer.'],
  [/expired/, 'Proteus saw the check as expired. Set the clock right on that computer.'],
  [/bad header|unknown field/, 'This Proteus is too old for Pithos. Update Proteus on that computer.'],
  [/Proteus did not answer/, 'Proteus didn’t answer at that URL. Check it’s running, and that the URL is the one it printed.'],
  [/out of time/, 'Proteus took too long to answer. Check the computer is awake, then try again.'],
];
async function checkProteus(proteus, said = []) {
  try {
    const items = await phoneSearch({proteus, said, deadline: Date.now() + 15000}, 'elf');
    return items.some(item => item?.subjectId)
      ? {ok: true, message: 'Proteus is ready: it took the secret and found a title on MovieBox’s phone app.'}
      : {ok: false, message: 'Proteus answered, but MovieBox’s phone app found nothing. Try again in a few minutes.'};
  } catch (error) {
    const said = String(error?.message ?? error);
    return {ok: false, message: CHECK_SAYS.find(([pattern]) => pattern.test(said))?.[1] ?? 'Proteus answered, but MovieBox’s phone app didn’t answer from that computer.'};
  }
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
/* The page: no link, Proteus details or secret are ever put in it. */
const configurePage = (origin) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Pithos: add your Proteus</title>
<style>
:root {color-scheme: light dark; --bg: #0d0e12; --card: #171922; --line: #2a2e3d; --text: #eef0f6; --muted: #9aa1b5; --accent: #7c9cff; --ok: #6fd39b; --bad: #ff8a8a; --btn: #24283a; --field: #10121a}
@media (prefers-color-scheme: light) {:root {--bg: #f5f6fa; --card: #fff; --line: #dde1ea; --text: #181b24; --muted: #5f677c; --accent: #365fd6; --ok: #197a4c; --bad: #b32626; --btn: #eef1f7; --field: #fff}}
* {box-sizing: border-box} body {margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, Segoe UI, sans-serif}
main {max-width: 720px; margin: 0 auto; padding: 32px 20px 48px} h1 {font-size: 30px; margin: 0 0 8px} p {margin: 8px 0} .muted {color: var(--muted); font-size: 14px}
.card {background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 18px; margin: 16px 0}
label {display: block; font-weight: 600; font-size: 14px; margin: 12px 0 5px} input {width: 100%; padding: 11px 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: inherit}
.actions {display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 16px} button, .button {padding: 10px 15px; border-radius: 9px; border: 1px solid var(--line); background: var(--btn); color: var(--text); font: inherit; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer}
.primary {background: var(--accent); border-color: var(--accent); color: #fff} button:disabled {opacity: .55} code {display: block; overflow-wrap: anywhere; padding: 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--field); font: 13px/1.45 ui-monospace, Menlo, monospace}
p code {display: inline; padding: 1px 5px} .status {min-height: 22px; margin-top: 10px; font-size: 14px; color: var(--muted)} .ok {color: var(--ok)} .bad {color: var(--bad)} a {color: var(--accent)} [hidden] {display: none}
</style></head><body><main>
<h1>Pithos and your Proteus</h1>
<p>Pithos finds MovieBox films and series through MovieBox’s TV app, and needs nothing else. About 1 title in 100 isn’t listed there, though the TV app plays it. If you run <a href="https://github.com/miraclx/proteus">Proteus</a> on a computer of yours, Pithos can ask MovieBox’s phone app through it for those few titles.</p>
<p class="muted">Your link also gets episodes their sizes, from MovieBox’s website. Only those searches go through your computer, once for each title or episode. Video never does. When the computer is asleep or off, Pithos plays everything as usual, without the sizes.</p>
<div class="card">
<label for="url">Proteus URL</label><input id="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://proteus.example.com">
<label for="secret">Proteus secret</label><input id="secret" type="password" autocomplete="off" spellcheck="false" placeholder="The secret Proteus printed">
<p class="muted">Proteus also keeps it in <code>~/.config/proteus/secret</code> on that computer.</p>
<div class="actions"><button id="check" type="button">Check Proteus</button><button id="make" type="button" class="primary">Make my install link</button></div>
<div id="status" class="status" role="status"></div>
</div>
<div id="done" class="card" hidden>
<p>Your install link. Add it in Stremio, or paste it into AIOStreams or AIOHub in place of the plain one. Keep it to yourself: it carries your Proteus, sealed.</p>
<code id="link"></code>
<div class="actions"><a id="install" class="button primary" href="#">Install in Stremio</a><button id="copy" type="button">Copy link</button></div>
</div>
<p class="muted">Without a Proteus, use the plain link: <code>${escapeHtml(origin)}/manifest.json</code></p>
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
const html = (body) => new Response(body, {headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY'}});
/* What the page sends: a Proteus URL and secret, as JSON, small. */
async function proteusFrom(request) {
  const text = await request.text().catch(() => '');
  if (text.length > 4096) return {error: 'That is too long to be a Proteus URL and secret.'};
  let got; try {got = JSON.parse(text);} catch {got = null;}
  const url = cleanProteusUrl(got?.url), secret = cleanSecret(got?.secret);
  if (!url) return {error: 'Enter the https URL Proteus printed.'};
  if (!secret) return {error: 'Enter the secret Proteus printed.'};
  return {proteus: {url, secret}};
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store'}});
/* The page's own answers: same origin only, so no other site can use this Worker to reach a Proteus. */
const pageJson = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});
export default {
  async fetch(request, env, execution) {
    const url = new URL(request.url);
    // A person's own link carries their Proteus: /c/<token>/... Everything after it is as on the plain link.
    const linked = /^\/c\/([A-Za-z0-9_-]{1,4096})(\/.*)$/.exec(url.pathname);
    const path = linked ? linked[2] : url.pathname;
    if (request.method === 'POST' && !linked && (path === '/configure/check' || path === '/configure/link')) {
      const got = await proteusFrom(request);
      if (got.error) return pageJson({ok: false, message: got.error}, 400);
      if (path === '/configure/check') return pageJson(await checkProteus(got.proteus));
      const token = await sealProteus(env, got.proteus);
      if (!token) return pageJson({ok: false, message: 'This Pithos can’t make links: its CONFIG_KEY isn’t set.'}, 503);
      return pageJson({ok: true, message: 'Your link is ready. Install it in place of the plain one.', link: `${url.origin}/c/${token}/manifest.json`});
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({error: 'Method not allowed'}, 405);
    if (path === '/healthz') return new Response('ok');
    if (path === '/configure') return html(configurePage(url.origin));
    if (path === '/' || path === '/manifest.json') return json(MANIFEST);
    const match = /^\/stream\/(movie|series)\/(tt\d+(?::\d+:\d+)?)\.json$/.exec(decodeURIComponent(path));
    if (!match) return json({error: 'Not found'}, 404);
    const started = Date.now();
    // The link's Proteus, asked only for a title the TV app misses. A token that doesn't open plays as the plain link.
    const proteus = linked ? await openProteus(env, linked[1]) : null;
    const ctx = {deadline: started + BUDGET, said: [], home: url.origin, proteus, waitUntil: execution?.waitUntil?.bind(execution)};
    const streams = await streamsFor(ctx, match[1], match[2]);
    // One line a lookup for Workers logs: where it ran, what each call answered, how many files. Never a link, never a
    // Proteus. link: proteus (a link with a Proteus), unreadable (a link whose token didn't open).
    // A title found by neither MovieBox's TV app nor (with a Proteus) its phone app, one line an ask, to count what is
    // missed. phone, with a Proteus: none (the phone app hasn't it either, or has only another film), slow (no answer in
    // time; the lookup goes on), failed (Proteus didn't answer, or refused).
    const link = linked ? {link: proteus ? 'proteus' : 'unreadable'} : {};
    if (ctx.miss) console.log(JSON.stringify({pithos: 'miss', imdb: match[2].split(':')[0], type: match[1], ...(ctx.phone ? {phone: ctx.phone} : {}), ...link}));
    console.log(JSON.stringify({pithos: 'lookup', colo: request.cf?.colo, id: match[2], ...link, said: ctx.said, files: streams.filter(s => s.url).length, ms: Date.now() - started}));
    return json({streams});
  },
};
