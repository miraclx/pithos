/* Pithos: MovieBox films and series for Stremio, AIOStreams and AIOHub.
   For each title it asks Cinemeta for the title's name, then MovieBox's TV app for the title (its search, then its browse
   list) and for the title's files. Each file is a plain link to MovieBox's CDN that any app plays as it is (29 Dec 2026: any user agent or
   none, no Referer, from any network, and a link fetched on one network plays on another). A title the TV app doesn't list
   is looked up in MovieBox's phone app through Proteus, when the Worker has one; its files still come from the TV app. */

const MANIFEST = {
  id: 'org.aiohub.pithos',
  version: '2.1.0',
  name: 'Pithos',
  description: 'MovieBox streams for Stremio.',
  resources: ['stream'],
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  catalogs: [],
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
     placeholders, so it isn't asked, and an episode goes out with no size.
   - subtitles: an episode's come from stream-captions, one call a file, all at once. Each link lasts 7 days (its CloudFront policy). */
async function filesOf(ctx, subjectId, season, episode) {
  const film = !season && !episode;
  const [play, listed] = await Promise.all([
    tv(ctx, '/wefeed-tv-bff/subject/play-info', {subjectId, se: season, ep: episode}),
    film ? tv(ctx, '/wefeed-tv-bff/subject/resource', {subjectId, se: 0, ep: 0}, true).catch(() => null) : null,
  ]);
  const files = play.resources ?? [], byId = new Map((listed?.items ?? []).map(item => [String(item.resourceId), item]));
  const captions = film ? files.map(file => byId.get(String(file.resourceId))?.captions ?? [])
    : await Promise.all(files.map(file => tv(ctx, '/wefeed-tv-bff/subject/stream-captions', {subjectId, streamId: file.resourceId, se: season, ep: episode}, true).then(data => data.captions ?? [], () => [])));
  const out = files.map((file, n) => ({...file, size: Number(byId.get(String(file.resourceId))?.size) || 0, captions: captions[n]}));
  ctx.said.push(`files ${out.length} sized ${out.filter(file => file.size).length} subtitled ${out.filter(file => file.captions.length).length}`);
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
   Cloudflare (440) and GitHub (403). So when this Pithos has a Proteus (the Worker's secrets PROTEUS_URL and
   PROTEUS_SECRET), a title the TV app misses is searched for there, through Proteus, on a computer MovieBox answers. Only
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
/* One call to the phone app's API through Proteus: MovieBox's status, its JSON and the token it hands out. Throws when
   Proteus didn't answer, or refused the link (a wrong secret, a clock off), so no other host is tried for nothing. */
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
  const claim = {u: `${host}${path}${query ? `?${query}` : ''}`, m: method, h: headers, exp: Math.floor(Date.now() / 1000) + 300,
    ...(bodyText === null ? {} : {b: b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc(bodyText))))})};
  const res = await fetch(`${ctx.proteus.url}/s/${await proteusLink(ctx.proteus.secret, claim)}`, {method, body: bodyText ?? undefined, signal: AbortSignal.timeout(ms)})
    .catch(() => {throw new Error('Proteus did not answer');});
  const said = res.status >= 400 ? (await res.clone().text().catch(() => '')).trim().slice(0, 40) : '';
  const json = /json/i.test(res.headers.get('content-type') ?? '') ? await res.json().catch(() => null) : null;
  if (res.status >= 400 && !json && !PROTEUS_SAYS.has(said)) throw new Error(`Proteus did not answer (${res.status})`);
  if (said === 'bad signature' || said === 'expired' || said === 'bad header' || said === 'unknown field') throw new Error(`Proteus: ${said}`);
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
/* The streams for one Stremio id. Only MovieBox's real answers are kept, for 5 minutes; a failure is asked again. */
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
  const [imdbId, s, e] = id.split(':'), isMovie = type === 'movie', key = `${type}:${id}`;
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

const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store'}});
export default {
  async fetch(request, env, execution) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({error: 'Method not allowed'}, 405);
    const path = url.pathname;
    if (path === '/healthz') return new Response('ok');
    if (path === '/' || path === '/manifest.json') return json(MANIFEST);
    const match = /^\/stream\/(movie|series)\/(tt\d+(?::\d+:\d+)?)\.json$/.exec(decodeURIComponent(path));
    if (!match) return json({error: 'Not found'}, 404);
    const started = Date.now();
    // A Proteus, when the Worker has both secrets: asked only for a title the TV app misses. Neither is ever logged.
    const proteus = env?.PROTEUS_URL && env?.PROTEUS_SECRET ? {url: String(env.PROTEUS_URL).trim().replace(/\/+$/, ''), secret: String(env.PROTEUS_SECRET)} : null;
    const ctx = {deadline: started + BUDGET, said: [], home: url.origin, proteus, waitUntil: execution?.waitUntil?.bind(execution)};
    const streams = await streamsFor(ctx, match[1], match[2]);
    // One line a lookup for Workers logs: where it ran, what each call answered, how many files. Never a link.
    // A title found by neither MovieBox's TV app nor (with a Proteus) its phone app, one line an ask, to count what is
    // missed. phone, with a Proteus: none (the phone app hasn't it either, or has only another film), slow (no answer in
    // time; the lookup goes on), failed (Proteus didn't answer, or refused).
    if (ctx.miss) console.log(JSON.stringify({pithos: 'miss', imdb: match[2].split(':')[0], type: match[1], ...(ctx.phone ? {phone: ctx.phone} : {})}));
    console.log(JSON.stringify({pithos: 'lookup', colo: request.cf?.colo, id: match[2], said: ctx.said, files: streams.filter(s => s.url).length, ms: Date.now() - started}));
    return json({streams});
  },
};
