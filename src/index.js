/* Pithos: a small Stremio addon for MovieBox streams.
   It returns direct MovieBox CDN links. The CDN wants a Referer, so each stream carries behaviorHints.proxyHeaders.request;
   apps that honour RequiredHttpHeaders (AIOStreams app, Odin) play directly from the user's own IP. No proxying here. */

const MANIFEST = {
  id: 'org.aiohub.pithos',
  version: '1.0.0',
  name: 'Pithos',
  description: 'MovieBox streams. Direct CDN links with the Referer they require.',
  resources: ['stream'],
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  catalogs: [],
  behaviorHints: {configurable: false, configurationRequired: false},
};

const MOBILE_HOSTS = ['https://api3.aoneroom.com', 'https://api4.aoneroom.com', 'https://api5.aoneroom.com', 'https://api6.aoneroom.com'];
const TOKEN_HOST = 'https://apig.inmoviebox.com';
const TOKEN_PATH = '/wefeed-mobile-bff/tab/ranking-list';
const H5_BASE = 'https://h5-api.aoneroom.com/wefeed-h5api-bff';
const SITE_HOST = 'moviebox01.com';
const SITE_ORIGIN = `https://${SITE_HOST}`;
const CDN_REFERER = 'https://moviebox01.com/';
const MOBILE_SECRET_B64 = '76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O';
const MOBILE_UA = 'com.community.mbox.in/50020130 (Linux; U; Android 14; en_US; Pixel 8; Build/UD1A.230803.041; Cronet/145.0.7582.0)';
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
const PACKAGE = {package_name: 'com.community.mbox.in', version_name: '4.0.03.0920.03', version_code: 50020130};
const WAIT = 7000;
const CACHE_MS = 5 * 60 * 1000, CACHE_MOST = 200;

/* ---------- MD5 and HMAC-MD5 (Workers has no HMAC-MD5 in Web Crypto) ---------- */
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
      let f, g, round = i >> 4;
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

function b64ToBytes(value) {return Uint8Array.from(atob(value), ch => ch.charCodeAt(0));}
function bytesToB64(bytes) {let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return btoa(text);}
export function hmacMd5B64(key, message) {
  const k = key.length > 64 ? md5Bytes(key) : key, data = enc(message);
  const inner = new Uint8Array(64 + data.length), outer = new Uint8Array(64 + 16);
  for (let i = 0; i < 64; i++) {const byte = k[i] ?? 0; inner[i] = byte ^ 0x36; outer[i] = byte ^ 0x5c;}
  inner.set(data, 64); outer.set(md5Bytes(inner), 64);
  return bytesToB64(md5Bytes(outer));
}
const SECRET = b64ToBytes(MOBILE_SECRET_B64);

/* ---------- MovieBox mobile API ---------- */
let deviceId = '';
const device = () => deviceId ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
let tokenCache = null, playerDomainCache = null, streamCache = new Map();

function canonical(method, accept, contentType, path, pairs, body, ts) {
  const sorted = pairs.slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const query = sorted.map(([key, value]) => `${key}=${value}`).join('&');
  return [method.toUpperCase(), accept, contentType, body === null ? '' : String(enc(body).length), String(ts), body === null ? '' : md5Hex(body), query ? `${path}?${query}` : path].join('\n');
}

async function mobileRequest(host, path, {method = 'GET', params = null, body = null, token = null, timeout = WAIT} = {}) {
  const pairs = Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => [key, String(value)]);
  const query = pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
  const url = `${host}${path}${query ? `?${query}` : ''}`;
  const bodyText = body === null ? null : JSON.stringify(body);
  const accept = 'application/json', contentType = bodyText === null ? 'application/json' : 'application/json; charset=utf-8';
  const ts = Date.now();
  const signature = `${ts}|2|${hmacMd5B64(SECRET, canonical(method, accept, contentType, path, pairs, bodyText, ts))}`;
  const info = {...PACKAGE, os: 'android', os_version: '14', device_id: device(), install_store: 'official', brand: 'google', model: 'Pixel 8', system_language: 'en', net: 'NETWORK_WIFI', region: 'NG', timezone: 'Africa/Lagos', sp_code: ''};
  const headers = {
    Accept: accept, 'Content-Type': contentType,
    'x-client-token': `${ts},${md5Hex(String(ts).split('').reverse().join(''))}`,
    'x-tr-signature': signature,
    'User-Agent': MOBILE_UA,
    'x-client-info': JSON.stringify(info),
    'x-client-status': '0',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {method, headers, body: bodyText ?? undefined, signal: AbortSignal.timeout(timeout)});
  let json = null;
  try {json = await res.json();} catch {json = null;}
  let nextToken = null;
  try {nextToken = JSON.parse(res.headers.get('x-user') || '{}').token || null;} catch {nextToken = null;}
  return {status: res.status, json, token: nextToken, raw: res};
}

// A token request that keeps the token, with one retry ring across the API hosts.
const TOKEN_WAYS = [
  [TOKEN_HOST, TOKEN_PATH, {tabId: 0, categoryType: '4516404531735022304', page: 1, perPage: 1}],
  ...MOBILE_HOSTS.map(host => [host, '/wefeed-mobile-bff/tab-operating', {page: 1, tabId: 0, version: ''}]),
];
async function mobileToken(force = false) {
  if (!force && tokenCache && Date.now() - tokenCache.at < 10 * 60 * 1000) return tokenCache.token;
  for (const [host, path, params] of TOKEN_WAYS) {
    const got = await mobileRequest(host, path, {params}).catch(() => null);
    if (got?.token) {tokenCache = {token: got.token, at: Date.now()}; return got.token;}
  }
  return tokenCache?.token ?? null;
}

async function mobileApi(path, options = {}) {
  let token = options.token ?? await mobileToken();
  for (let attempt = 0; attempt < 2; attempt++) {
    const hosts = options.hosts ?? MOBILE_HOSTS;
    for (let h = 0; h < hosts.length; h++) {
      const host = hosts[(h + (options.ring ?? 0)) % hosts.length];
      try {
        const got = await mobileRequest(host, path, {...options, token});
        if (got.status === 407 || got.status === 441 || got.status === 401) {
          if (attempt === 0) {token = await mobileToken(true); break;}
        }
        if (got.status === 200 && got.json?.data) return got.json.data;
        if (got.status === 200) return got.json;
      } catch { /* try the next host */ }
    }
    if (attempt === 1) break;
  }
  return null;
}

export async function searchMovieBox(keyword) {
  const data = await mobileApi('/wefeed-mobile-bff/subject-api/search/v2', {method: 'POST', body: {page: 1, perPage: 20, keyword, restrictKid: 1}});
  if (!data) return [];
  const groups = data.results ?? data.items ?? [];
  if (!Array.isArray(groups)) return [];
  const out = [];
  for (const group of groups) {
    if (Array.isArray(group?.subjects)) out.push(...group.subjects);
    else if (group?.subjectId) out.push(group);
  }
  return out.filter(item => item && typeof item === 'object');
}

/* ---------- MovieBox web BFF ---------- */
function webHeaders(token, referer) {
  const headers = {
    'User-Agent': WEB_UA, Accept: 'application/json',
    'X-Client-Info': JSON.stringify({timezone: 'Africa/Lagos'}), 'X-Request-Lang': 'en',
    Referer: referer || `${SITE_ORIGIN}/`, Origin: SITE_ORIGIN,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function webGet(path, {token = null, referer = null, timeout = WAIT} = {}) {
  const res = await fetch(`${H5_BASE}${path}`, {headers: webHeaders(token, referer), signal: AbortSignal.timeout(timeout)});
  let json = null;
  try {json = await res.json();} catch {json = null;}
  let nextToken = token;
  try {const user = JSON.parse(res.headers.get('x-user') || '{}'); if (user?.token) nextToken = user.token;} catch { /* keep */ }
  return {status: res.status, json, token: nextToken};
}

async function playerDomain(token) {
  if (playerDomainCache && Date.now() - playerDomainCache.at < 60 * 60 * 1000) return playerDomainCache.domain;
  try {
    const got = await webGet('/media-player/get-domain', {token, timeout: 5000});
    const data = got.json?.data, domain = typeof data === 'string' && /^https?:\/\//.test(data) ? data.replace(/\/+$/, '') : null;
    if (domain) {playerDomainCache = {domain, at: Date.now()}; return domain;}
  } catch { /* fall through */ }
  return SITE_ORIGIN;
}

async function cinemeta(type, id) {
  const base = String(id).split(':')[0];
  const kind = type === 'series' ? 'series' : 'movie';
  const res = await fetch(`https://v3-cinemeta.strem.io/meta/${kind}/${encodeURIComponent(base)}.json`, {redirect: 'follow', headers: {'User-Agent': 'Pithos/1.0'}, signal: AbortSignal.timeout(WAIT)});
  if (!res.ok) return null;
  const json = await res.json().catch(() => null), meta = json?.meta;
  if (!meta?.name) return null;
  const release = String(meta.releaseInfo ?? meta.year ?? '');
  return {name: String(meta.name), year: /(19|20)\d{2}/.exec(release)?.[0] ?? null};
}

/* ---------- title matching ---------- */
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'les', 'le', 'la', 'des', 'de', 'du', 'un', 'une', 'version', 'francaise', 'française', 'vf', 'vostfr', 'film', 'movie', 'serie', 'série', 'season', 'saison', 'part', 'partie', 'chapter', 'chapitre']);
const stripTitle = (value) => String(value ?? '')
  .replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ')
  .replace(/\bS\d+(?:\s*-\s*S\d+)?\b/gi, ' ').replace(/\bSaison\s*\d+\b/gi, ' ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (value) => new Set(stripTitle(value).split(' ').filter(word => word && !STOP.has(word) && !/^(?:s\d+|\d+)$/.test(word)));
const numTokens = (value) => new Set((stripTitle(value).match(/\b\d+\b/g) ?? []));
const detailPathOf = (item) => {
  const url = String(item?.detailUrl || item?.playUrl?.playUrl || '');
  const found = /(?:detail|movies)\/([^/?#]+)/.exec(url);
  return found && found[1] && !/^(?:detail|movies)$/.test(found[1]) ? found[1] : '';
};

export function pickCandidate(items, wantedTitle, wantedYear, isMovie) {
  const want = tokens(wantedTitle), wantNums = numTokens(wantedTitle);
  if (!want.size) return null;
  let best = null, bestScore = 0;
  for (const item of items) {
    if (!item || (isMovie ? item.subjectType !== 1 : item.subjectType !== 2)) continue;
    const cand = tokens(item.title), nums = numTokens(item.title);
    if (!cand.size) continue;
    let inter = 0; for (const word of want) if (cand.has(word)) inter++;
    if (!inter) continue;
    const inWant = inter / want.size, inCand = inter / cand.size;
    if (inWant < (want.size >= 2 ? 0.75 : 0.5) || inCand < 0.4) continue;
    if ([...wantNums].some(n => !nums.has(n)) || [...nums].some(n => !wantNums.has(n))) continue;
    const normWant = stripTitle(wantedTitle), normCand = stripTitle(item.title);
    let score = inWant * 60 + inCand * 20;
    if (normWant === normCand) score += 60;
    else if (normCand.startsWith(normWant) || normWant.startsWith(normCand)) score += 10;
    const year = /(19|20)\d{2}/.exec(String(item.releaseDate ?? item.season ?? ''))?.[0];
    if (wantedYear && year) {
      const diff = Math.abs(Number(year) - Number(wantedYear));
      if (diff === 0) score += 30; else if (diff <= 1) score += 12; else if (diff > 6) score -= 20;
    }
    if (item.hasResource === false) score -= 8;
    if (detailPathOf(item)) score += 15; else score -= 10;
    if (score > bestScore) {bestScore = score; best = item;}
  }
  return bestScore >= 30 ? best : null;
}

/* ---------- play response to Stremio streams ---------- */
function formatSize(value) {
  const n = Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n <= 0) return /^[\d.,]+\s*(?:TB|GB|MB|KB)$/i.test(String(value ?? '').trim()) ? String(value).trim() : '';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2).replace(/\.?0+$/, '')} GB`;
  return `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}

export function streamsFromPlay(playData, {isSeries = false, season = 0, episode = 0} = {}) {
  const streams = [];
  const add = (entry, fallbackFormat = '') => {
    if (!entry || typeof entry !== 'object') return;
    if (entry.vipLocked) return;
    const url = entry.url || entry.playUrl || entry.resourceLink || entry.streamUrl;
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
    const duration = Number(entry.duration);
    if (Number.isFinite(duration) && duration > 0 && duration < 120) return;
    const resolution = /(\d{3,4})/.exec(String(entry.resolutions ?? entry.resolution ?? entry.quality ?? ''))?.[1];
    const quality = resolution ? `${resolution}p` : '';
    const format = String(entry.format || fallbackFormat || 'MP4').toUpperCase();
    const codec = String(entry.codecName ?? entry.codec ?? '').toUpperCase();
    const size = formatSize(entry.size);
    const request = {Referer: CDN_REFERER};
    const signKey = entry.signHeaderKey || entry.sign_header_key;
    const signValue = entry.signHeaderValue || entry.sign_header_value;
    if (entry.signCookie) request[signKey || 'Cookie'] = String(entry.signCookie);
    else if (signKey && signValue) request[signKey] = String(signValue);
    const bits = [quality, format, codec, size].filter(Boolean);
    const title = bits.length ? bits.join(' · ') : (isSeries ? `S${season}E${episode}` : 'Film');
    streams.push({
      name: 'Pithos',
      title,
      description: `MovieBox · ${title}`,
      url,
      behaviorHints: {proxyHeaders: {request}},
    });
  };
  for (const item of Array.isArray(playData?.streams) ? playData.streams : []) add(item, 'MP4');
  for (const item of Array.isArray(playData?.hls) ? playData.hls : []) add(item, 'HLS');
  for (const item of Array.isArray(playData?.dash) ? playData.dash : []) add(item, 'DASH');
  const seen = new Set(), out = [];
  for (const stream of streams) {
    let key;
    try {const u = new URL(stream.url); key = `${u.host}${u.pathname}`;} catch {key = stream.url;}
    if (seen.has(key)) continue;
    seen.add(key); out.push(stream);
  }
  const rank = (stream) => Number(/(\d{3,4})p/.exec(stream.title)?.[1] ?? 0);
  out.sort((a, b) => rank(b) - rank(a));
  return out;
}

/* ---------- the addon flow ---------- */
async function streamsFor(type, rawId) {
  const isSeries = type === 'series';
  const id = decodeURIComponent(rawId);
  if (!/^tt\d+(?::\d+:\d+)?$/i.test(id)) return [];
  const cacheKey = `${type}:${id}`;
  const cached = streamCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.streams;

  let season = 0, episode = 0;
  if (isSeries) {
    const parts = id.split(':');
    season = Math.max(0, Number(parts[1]) || 1);
    episode = Math.max(0, Number(parts[2]) || 1);
  }
  const [meta, token] = await Promise.all([cinemeta(type, id).catch(() => null), mobileToken().catch(() => null)]);
  if (!meta || !token) return [];
  const query = stripTitle(meta.name).slice(0, 80) || meta.name;
  let candidates = await searchMovieBox(query).catch(() => []);
  let picked = pickCandidate(candidates, meta.name, meta.year, !isSeries);
  if (!picked) {
    const short = query.replace(/\b(?:2|3|4|5)\b/g, '').trim();
    if (short && short !== query) {candidates = await searchMovieBox(short).catch(() => []); picked = pickCandidate(candidates, meta.name, meta.year, !isSeries);}
  }
  if (!picked) return [];
  const detailPath = detailPathOf(picked);
  if (!detailPath) return [];
  const [domain, detail] = await Promise.all([
    playerDomain(token).catch(() => SITE_ORIGIN),
    webGet(`/detail?detailPath=${encodeURIComponent(detailPath)}`, {token}).catch(() => null),
  ]);
  const detailToken = detail?.token || token, subject = detail?.json?.data?.subject || {};
  const subjectId = String(subject.subjectId || picked.subjectId || '');
  if (!subjectId) return [];
  const referer = `${domain}/spa/videoPlayPage/movies/${detailPath}?id=${subjectId}&type=/movie/detail&detailSe=${isSeries ? season : 0}&detailEp=${isSeries ? episode : 0}&lang=en`;
  const qs = `subjectId=${encodeURIComponent(subjectId)}&se=${season}&ep=${episode}&detailPath=${encodeURIComponent(detailPath)}&host=${SITE_HOST}`;
  const play = await webGet(`/subject/play?${qs}`, {token: detailToken, referer}).catch(() => null);
  const streams = streamsFromPlay(play?.json?.data, {isSeries, season, episode});
  if (streamCache.size >= CACHE_MOST) streamCache.delete(streamCache.keys().next().value);
  streamCache.set(cacheKey, {at: Date.now(), streams});
  return streams;
}

const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS'};
const json = (status, body, more = {}) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', ...cors, ...more}});

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, {error: 'Method not allowed'});
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
    if (path === '' || path === '/') return json(200, {name: MANIFEST.name, manifest: '/manifest.json', stream: '/stream/{type}/{id}.json', health: '/healthz'});
    if (path === '/healthz') return new Response('ok', {status: 200, headers: {'content-type': 'text/plain', ...cors}});
    if (path === '/manifest.json') return json(200, MANIFEST, {'cache-control': 'public, max-age=3600'});
    const match = /^\/stream\/(movie|series)\/(.+)\.json$/.exec(path);
    if (!match) return json(404, {error: 'Not found'});
    const [, type, rawId] = match;
    try {
      const streams = await streamsFor(type, rawId);
      return json(200, {streams}, {'cache-control': 'no-store'});
    } catch (error) {
      console.error('pithos stream failed', error instanceof Error ? error.message : String(error));
      return json(200, {streams: []});
    }
  },
};
