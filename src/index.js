/* Pithos: a Stremio stream addon for MovieBox.
   Each install link carries its own encrypted settings. On Cloudflare, which MovieBox turns away, lookups go through the
   link's Proteus; elsewhere Pithos asks MovieBox itself. Video plays through Proteus (relay) or straight from the MovieBox
   CDN with a Referer hint (direct). */

const MANIFEST = {
  id: 'org.aiohub.pithos',
  version: '1.4.2',
  name: 'Pithos',
  description: 'MovieBox streams for Stremio.',
  resources: ['stream'],
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  catalogs: [],
  behaviorHints: {configurable: true, configurationRequired: false},
};

const MOBILE_HOSTS = ['https://api3.aoneroom.com', 'https://api4.aoneroom.com', 'https://api5.aoneroom.com', 'https://api6.aoneroom.com'];
const TOKEN_HOST = 'https://apig.inmoviebox.com';
const TOKEN_PATH = '/wefeed-mobile-bff/tab/ranking-list';
const H5_BASE = 'https://h5-api.aoneroom.com/wefeed-h5api-bff';
const SITE_HOST = 'moviebox01.com';
const SITE_ORIGIN = `https://${SITE_HOST}`;
const CDN_REFERER = 'https://moviebox01.com/';
/* Since 24 Dec 2026 MovieBox's web API answers 403 "invalid request" to /detail and /subject/play unless the request
   carries the header its own site sends: "h5sec" and a no-break space. That space must go out as the single byte 0xA0,
   as fetch sends a header value (Latin-1); MovieBox refuses it as UTF-8 (C2 A0). */
const SITE_GATE = 'h5sec\u00a0';
const MOBILE_SECRET_B64 = '76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O';
const MOBILE_UA = 'com.community.mbox.in/50020130 (Linux; U; Android 14; en_US; Pixel 8; Build/UD1A.230803.041; Cronet/145.0.7582.0)';
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
const PACKAGE = {package_name: 'com.community.mbox.in', version_name: '4.0.03.0920.03', version_code: 50020130};
/* Since 25 Dec 2026 (between 02:25 and 11:00 UTC) the phone app's play-info and the website's /subject/play answer
   every title with one 23-second stand-in clip (/other/2026/10/10/80da5272….mp4). The TV app's API still lists the
   real files, as hxreborn/morphe-patches found on 24 Dec (TvFiles). It takes the phone app's signature with a TV app
   identity and an anonymous visitor token. Its play-info/v2 gives 360p and 480p alone (its higher labels name the 480p
   file); its first play-info, without /v2, gives a file of its own at each quality, up to 2160p (29 Dec, read from each
   file's own header: Elf 1920×1080 and 3840×2160, Breaking Bad S1E1 1280×720 and 1920×1080). */
const TV_HOST = 'https://tv.aoneroom.com';
const TV_PACKAGE = {package_name: 'com.community.mbox.tv', version_code: 50040023};
const TV_UA = 'Dalvik/2.1.0 (Linux; U; Android 11; BRAVIA 4K VH2 Build/RP1A.200720.011)';
/* MovieBox's stand-ins: anything under two minutes, its /other/ notice files, and the clips other clients list. */
const STAND_IN = /aoneroom\.com\/other\/|\/notice\.mp4|80da52722ee7de7a4303290af6783424|b164fbfb4347792950bdfbfb563d39d9|9a0461bc39da389663bf3dbb17091d3f|1c7de0bd3393702d9191801f15f88f8d/i;
export const isStandIn = (entry, url) => STAND_IN.test(url) || (Number(entry.duration) > 0 && Number(entry.duration) < 120);
/* MovieBox's visitor tokens, phone app's and TV app's alike, last 90 days (their own expiry, 29 Dec 2026). Kept for a day,
   a lookup after a quiet spell finds one ready instead of waiting on a login through Proteus; one MovieBox refuses is
   dropped for every link and minted again on the spot. */
const TOKEN_MS = 24 * 60 * 60 * 1000, DOMAIN_MS = 60 * 60 * 1000;
const WAIT = 7000;
// The whole stream request, error stream included, answers inside 15 s (ANSWER), a common addon timeout in Stremio
// clients and aggregators: 12 s of lookups, then, only when no call reached Proteus, 2 to 5 s to ask whether it is up.
const BUDGET = 12000, ANSWER = 15000, PROBE = 2000, PROBE_MOST = 5000, LEAST = 300;
const CACHE_MS = 5 * 60 * 1000, CACHE_MOST = 200;
/* Map.set with a size bound: the stream cache is keyed per install link, and anyone can make links. */
const keep = (map, key, value) => {
  if (!map.has(key) && map.size >= CACHE_MOST) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
};
/* MovieBox turns away lookups from Cloudflare's network, so a link made on a Worker needs a Proteus. */
const hostNeedsRelay = () => globalThis.navigator?.userAgent === 'Cloudflare-Workers';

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
function bytesToB64url(bytes) {return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');}
function b64urlToBytes(value) {const b64 = String(value).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - String(value).length % 4) % 4); return b64ToBytes(b64);}

/* ---------- configuration (stateless, encrypted in the install URL) and relay signing ---------- */
const privateIpv4 = host => {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || a >= 224;
};
const privateIpv6 = host => {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === '::' || h === '::1' || h.startsWith('::ffff:') || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
};
/* A relay base URL: https, no credentials/query/fragment; localhost or private IPs only when the deployment explicitly allows it. */
export function cleanRelayUrl(value, {allowLocal = false} = {}) {
  if (typeof value !== 'string' || value.length > 500) return null;
  let url; try {url = new URL(value.trim());} catch {return null;}
  if (url.username || url.password || url.search || url.hash || !url.hostname) return null;
  const host = url.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  if (url.protocol !== 'https:' && !(allowLocal && local && url.protocol === 'http:')) return null;
  if (!allowLocal) {
    if (local || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && privateIpv4(host)) return null;
    if (host.includes(':') && privateIpv6(host)) return null;
  }
  return url.toString().replace(/\/+$/, '');
}
/* Config: {videoMode, relayUrl?, relaySecret?}. Relay is needed for lookup on hosts MovieBox blocks (Cloudflare Workers) and for
   video relay; standalone Node needs neither and uses direct mode. */
export function cleanConfig(value, {allowLocal = false, requireRelay = false} = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rawUrl = typeof value.relayUrl === 'string' ? value.relayUrl.trim() : '';
  const rawSecret = typeof value.relaySecret === 'string' ? value.relaySecret : '';
  if (!!rawUrl !== !!rawSecret) return null;
  let relayUrl = '', relaySecret = '';
  if (rawUrl) {
    const cleanUrl = cleanRelayUrl(rawUrl, {allowLocal});
    if (!cleanUrl || rawSecret.length > 1024 || /[\u0000-\u001f]/.test(rawSecret)) return null;
    relayUrl = cleanUrl; relaySecret = rawSecret;
  }
  const videoMode = value.videoMode === undefined ? (relayUrl ? 'relay' : 'direct') : value.videoMode;
  if (videoMode !== 'direct' && videoMode !== 'relay') return null;
  if ((videoMode === 'relay' || requireRelay) && !relayUrl) return null;
  return {videoMode, ...(relayUrl ? {relayUrl, relaySecret} : {})};
}
const configKey = async (env) => {
  const raw = typeof env?.CONFIG_KEY === 'string' ? env.CONFIG_KEY : '';
  if (!raw) return null;
  const digest = await crypto.subtle.digest('SHA-256', enc(raw));
  return crypto.subtle.importKey('raw', digest, {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']);
};
export async function sealConfig(env, config) {
  const clean = cleanConfig(config);
  if (!clean) throw new Error('invalid configuration');
  const key = await configKey(env); if (!key) throw new Error('CONFIG_KEY is not set');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, enc(JSON.stringify({v: 1, ...clean}))));
  const out = new Uint8Array(12 + sealed.length); out.set(iv); out.set(sealed, 12);
  return bytesToB64url(out);
}
export async function openConfig(env, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,4096}$/.test(token)) return null;
  const key = await configKey(env).catch(() => null); if (!key) return null;
  try {
    const bytes = b64urlToBytes(token);
    if (bytes.length < 12 + 16) return null;
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.subarray(0, 12)}, key, bytes.subarray(12));
    const got = JSON.parse(new TextDecoder().decode(plain));
    if (!got || got.v !== 1) return null;
    return cleanConfig(got);
  } catch {return null;}
}
export const configContext = (config, cacheKey, setupUrl) => ({
  cacheKey, setupUrl, videoMode: config.videoMode, deadline: Date.now() + BUDGET,
  relay: config.relayUrl ? {url: config.relayUrl, secret: config.relaySecret} : null,
  trouble: '', late: false, // what went wrong on the way, for the error stream
  videoUrl: '', // the Proteus video tunnel's URL, from its answers this request; video links go there when it has one
  heard: false, // whether Proteus itself answered any call this request: then it is up, whatever failed after
  answerBy: Date.now() + ANSWER,
});
/* Milliseconds this call may take: its own timeout, cut to what is left of the request's budget. */
const timeLeft = (ctx, want) => Math.min(want, (ctx.deadline ?? Infinity) - Date.now());
/* The live check (live.mjs) sets ctx.watch to see a copy of each answer the flow gets, or the error, as it happens. */
function watched(ctx, url, pending) {
  if (typeof ctx.watch !== 'function') return pending;
  return pending.then(res => {ctx.watch(url, res.clone()); return res;}, error => {ctx.watch(url, null, error); throw error;});
}
const sha256B64url = async (text) => bytesToB64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc(text))));
/* Proteus capabilities: base64url(JSON claim) + '.' + base64url(HMAC-SHA256(secret, body)). Matches vectors/capability.json. */
export async function signCapability(secret, claim) {
  const body = bytesToB64url(enc(JSON.stringify(claim)));
  const key = await crypto.subtle.importKey('raw', enc(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(body)));
  return `${body}.${bytesToB64url(sig)}`;
}
/* Proteus's own one-line answers (proteus src/main.rs: Denied, upstream_failed, signed_body, method_not_allowed). */
const PROTEUS_SAYS = new Set(['malformed', 'bad signature', 'bad payload', 'no target', 'expired', 'bad method', 'bad header', 'bad rewrite', 'bad prefix', 'bad path', 'unknown field', 'target not allowed', 'body mismatch', 'body too large', 'body unreadable', 'method not allowed', 'target timed out', 'target unreachable']);
/* Whether an answer through the relay URL came from Proteus: a success or a JSON body (MovieBox's answer, relayed), or
   one of Proteus's own refusals. A gateway's error page (a tunnel or proxy in front of a stopped Proteus) is none of
   these, so it leaves the question to the health probe. */
const fromProteus = (res, said) => res.status < 400 || /json/i.test(res.headers.get('content-type') ?? '') || PROTEUS_SAYS.has(said);
/* Fetch a MovieBox URL, through the person's Proteus when they have one. Each signed link allows this exact URL, method,
   headers and (for a body) its SHA-256, for five minutes. Notes a refused secret or an expired claim on ctx. */
async function relayFetch(ctx, url, {method = 'GET', headers: given, body, timeout = WAIT} = {}) {
  const ms = timeLeft(ctx, timeout);
  if (ms < LEAST) {ctx.late = true; throw new Error('out of time');}
  const signal = AbortSignal.timeout(ms);
  method = method.toUpperCase();
  if (!ctx.relay) return watched(ctx, url, fetch(url, {method, headers: given, body, signal}));
  const headers = {};
  if (given) for (const [name, value] of new Headers(given)) headers[name] = value;
  const claim = {u: url, m: method, h: headers, exp: Math.floor(Date.now() / 1000) + 300};
  if (body !== undefined && body !== null) claim.b = await sha256B64url(body);
  const cap = await signCapability(ctx.relay.secret, claim);
  const res = await watched(ctx, url, fetch(`${ctx.relay.url}/s/${cap}`, {method, body, signal}));
  const said = res.status >= 400 ? (await res.clone().text().catch(() => '')).trim() : '';
  if (res.status === 403 && said === 'bad signature') ctx.trouble = 'secret';
  else if (res.status === 403 && said === 'expired') ctx.trouble = 'clock';
  // A Proteus that refuses a header MovieBox now needs (SITE_GATE: a byte outside ASCII) predates sending it.
  if (res.status === 400 && said === 'bad header') ctx.trouble = 'update';
  if (fromProteus(res, said)) ctx.heard = true;
  // Proteus 0.4.0 names its video tunnel on every answer it relays, and never passes on a target's header of that name.
  const video = cleanRelayUrl(res.headers.get('proteus-video') ?? '');
  if (video) ctx.videoUrl = video;
  return res;
}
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
let adId = '';
const gaid = () => adId ||= crypto.randomUUID();
const streamCache = new Map();
/* Anonymous MovieBox values every install link can share (visitor tokens, the player domain): this isolate's Map first,
   then Cloudflare's cache for the colo, so a fresh isolate or another person's link skips the login (25 Dec 2026). Node
   has no caches, so there the Map alone serves. Never per-person data: relay secrets and signed links stay out. */
const SHARED_URL = 'https://shared.pithos/moviebox/', sharedMap = new Map();
const sharedCache = () => globalThis.caches?.default ?? null;
async function sharedGet(name) {
  const hit = sharedMap.get(name);
  if (hit && hit.until > Date.now()) return hit.value;
  const res = await sharedCache()?.match(SHARED_URL + name).catch(() => null);
  const got = res ? await res.json().catch(() => null) : null;
  if (!got?.value || !(got.until > Date.now())) return null;
  sharedMap.set(name, got);
  return got.value;
}
async function sharedPut(name, value, ms) {
  const entry = {value, until: Date.now() + ms};
  sharedMap.set(name, entry);
  await sharedCache()?.put(SHARED_URL + name, new Response(JSON.stringify(entry), {headers: {'content-type': 'application/json', 'cache-control': `max-age=${Math.ceil(ms / 1000)}`}})).catch(() => {});
  return value;
}
async function sharedDrop(name) {
  sharedMap.delete(name);
  await sharedCache()?.delete(SHARED_URL + name).catch(() => {});
}

function canonical(method, accept, contentType, path, pairs, body, ts) {
  const sorted = pairs.slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const query = sorted.map(([key, value]) => `${key}=${value}`).join('&');
  return [method.toUpperCase(), accept, contentType, body === null ? '' : String(enc(body).length), String(ts), body === null ? '' : md5Hex(body), query ? `${path}?${query}` : path].join('\n');
}

// tv: sign as MovieBox's TV app does (plain JSON type, its own short client info, no client status).
async function mobileRequest(ctx, host, path, {method = 'GET', params = null, body = null, token = null, timeout = WAIT, tv = false} = {}) {
  const pairs = Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => [key, String(value)]);
  const query = pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
  const url = `${host}${path}${query ? `?${query}` : ''}`;
  const bodyText = body === null ? null : JSON.stringify(body);
  const accept = 'application/json', contentType = bodyText === null || tv ? 'application/json' : 'application/json; charset=utf-8';
  const ts = Date.now();
  const signature = `${ts}|2|${hmacMd5B64(SECRET, canonical(method, accept, contentType, path, pairs, bodyText, ts))}`;
  const info = tv ? {device_id: device(), os_version: '11', gaid: gaid(), ...TV_PACKAGE}
    : {...PACKAGE, os: 'android', os_version: '14', device_id: device(), install_store: 'official', brand: 'google', model: 'Pixel 8', system_language: 'en', net: 'NETWORK_WIFI', region: 'NG', timezone: 'Africa/Lagos', sp_code: ''};
  const headers = {
    Accept: accept, 'Content-Type': contentType,
    'x-client-token': `${ts},${md5Hex(String(ts).split('').reverse().join(''))}`,
    'x-tr-signature': signature,
    'User-Agent': tv ? TV_UA : MOBILE_UA,
    'x-client-info': JSON.stringify(info),
    ...(tv ? {} : {'x-client-status': '0'}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await relayFetch(ctx, url, {method, headers, body: bodyText ?? undefined, timeout});
  let json = null;
  try {json = await res.json();} catch {json = null;}
  let nextToken = null;
  try {nextToken = JSON.parse(res.headers.get('x-user') || '{}').token || null;} catch {nextToken = null;}
  return {status: res.status, json, token: nextToken, raw: res};
}

// The ways to a token: the ranking list on its own host, and each API host's tab list.
const TOKEN_WAYS = [
  [TOKEN_HOST, TOKEN_PATH, {tabId: 0, categoryType: '4516404531735022304', page: 1, perPage: 1}],
  ...MOBILE_HOSTS.map(host => [host, '/wefeed-mobile-bff/tab-operating', {page: 1, tabId: 0, version: ''}]),
];
// force: MovieBox refused the shared token, so drop it for every link and mint another.
async function mobileToken(ctx, force = false) {
  if (force) await sharedDrop('mobile-token');
  else {const cached = await sharedGet('mobile-token'); if (cached) return cached;}
  if (timeLeft(ctx, WAIT) < LEAST) {ctx.late = true; return null;}
  // Every way at once, and the first token wins: one by one, a host that hangs held the next for its whole 7 s, and the
  // ranking list alone took up to 5 s through Proteus (29 Dec 2026).
  const token = await Promise.any(TOKEN_WAYS.map(async ([host, path, params]) => {
    const got = await mobileRequest(ctx, host, path, {params});
    if (!got.token) throw new Error('no token');
    return got.token;
  })).catch(() => null);
  return token ? sharedPut('mobile-token', token, TOKEN_MS) : null;
}

async function mobileApi(ctx, path, options = {}) {
  let token = options.token ?? await mobileToken(ctx);
  for (let attempt = 0; attempt < 2; attempt++) {
    const hosts = options.hosts ?? MOBILE_HOSTS;
    for (let h = 0; h < hosts.length; h++) {
      const host = hosts[(h + (options.ring ?? 0)) % hosts.length];
      if (timeLeft(ctx, WAIT) < LEAST) {ctx.late = true; return null;}
      try {
        const got = await mobileRequest(ctx, host, path, {...options, token});
        if (got.status === 407 || got.status === 441 || got.status === 401) {
          if (attempt === 0) {token = await mobileToken(ctx, true); break;}
        }
        if (got.status === 200 && got.json?.data) return got.json.data;
        if (got.status === 200) return got.json;
      } catch { /* try the next host */ }
    }
    if (attempt === 1) break;
  }
  return null;
}

export async function searchMovieBox(ctx, keyword) {
  const data = await mobileApi(ctx, '/wefeed-mobile-bff/subject-api/search/v2', {method: 'POST', body: {page: 1, perPage: 20, keyword, restrictKid: 1}});
  if (!data) return null; // every host failed: no answer, unlike an empty result
  const groups = data.results ?? data.items ?? [];
  if (!Array.isArray(groups)) return [];
  const out = [];
  for (const group of groups) {
    if (Array.isArray(group?.subjects)) out.push(...group.subjects);
    else if (group?.subjectId) out.push(group);
  }
  return out.filter(item => item && typeof item === 'object');
}

/* ---------- MovieBox TV API ---------- */
async function tvToken(ctx, force = false) {
  if (force) await sharedDrop('tv-token');
  else {const cached = await sharedGet('tv-token'); if (cached) return cached;}
  const got = await mobileRequest(ctx, TV_HOST, '/wefeed-tv-bff/user/visitor-login', {method: 'POST', body: {}, tv: true, timeout: 5000});
  const token = got.status === 200 ? got.json?.data?.token : null;
  return typeof token === 'string' && token ? sharedPut('tv-token', token, TOKEN_MS) : null;
}
/* The TV app's files for one title or episode as play data, or null when both calls failed: its first play-info, which
   has every quality as a file of its own (up to 2160p), else play-info/v2 (360p and 480p). Several qualities can name one
   file (v2 named Elf's 480p to 2160p by the same 480p file on 25 Dec), so each file keeps its lowest label. */
const TV_PLAY_PATHS = ['/wefeed-tv-bff/subject/play-info', '/wefeed-tv-bff/subject/play-info/v2'];
async function tvPlay(ctx, subjectId, season, episode, token) {
  let said = null;  // a stand-in answer, kept so the caller can say MovieBox sent one
  for (const path of TV_PLAY_PATHS) {
    const got = await tvPlayAt(ctx, path, subjectId, season, episode, token).catch(() => null);
    if (got && got.streams.some(entry => !isStandIn(entry, String(entry.url ?? '')))) return got;
    said ??= got;
  }
  return said;
}
async function tvPlayAt(ctx, path, subjectId, season, episode, token) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const got = await mobileRequest(ctx, TV_HOST, path, {params: {subjectId, se: season, ep: episode}, token, tv: true});
    if ((got.status === 401 || got.status === 407 || got.status === 441) && attempt === 0) {token = await tvToken(ctx, true).catch(() => null); continue;}
    if (got.status !== 200 || !got.json) return null;
    const height = (file) => Number(/(\d{3,4})/.exec(String(file?.resolution ?? ''))?.[1] ?? 0);
    const files = Array.isArray(got.json.data?.resources) ? got.json.data.resources.slice().sort((a, b) => height(a) - height(b)) : [];
    return {streams: files.map(file => ({...file, format: 'MP4'}))};
  }
  return null;
}

/* ---------- MovieBox web BFF ---------- */
function webHeaders(token, referer) {
  const headers = {
    'User-Agent': WEB_UA, Accept: 'application/json',
    'X-Client-Info': JSON.stringify({timezone: 'Africa/Lagos'}), 'X-Request-Lang': 'en',
    Referer: referer || `${SITE_ORIGIN}/`, Origin: SITE_ORIGIN, 'x-fetc-url': SITE_GATE,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function webGet(ctx, path, {token = null, referer = null, timeout = WAIT} = {}) {
  const res = await relayFetch(ctx, `${H5_BASE}${path}`, {headers: webHeaders(token, referer), timeout});
  let json = null;
  try {json = await res.json();} catch {json = null;}
  let nextToken = token;
  try {const user = JSON.parse(res.headers.get('x-user') || '{}'); if (user?.token) nextToken = user.token;} catch { /* keep */ }
  return {status: res.status, json, token: nextToken};
}

async function playerDomain(ctx, token) {
  const cached = await sharedGet('player-domain');
  if (cached) return cached;
  try {
    const got = await webGet(ctx, '/media-player/get-domain', {token, timeout: 5000});
    const data = got.json?.data, domain = typeof data === 'string' && /^https?:\/\//.test(data) ? data.replace(/\/+$/, '') : null;
    if (domain) return sharedPut('player-domain', domain, DOMAIN_MS);
  } catch { /* fall through */ }
  return SITE_ORIGIN;
}

async function cinemeta(ctx, type, id) {
  const base = String(id).split(':')[0];
  const kind = type === 'series' ? 'series' : 'movie';
  const url = `https://v3-cinemeta.strem.io/meta/${kind}/${encodeURIComponent(base)}.json`;
  const res = await watched(ctx, url, fetch(url, {redirect: 'follow', headers: {'User-Agent': 'Pithos/1.1'}, signal: AbortSignal.timeout(Math.max(LEAST, timeLeft(ctx, WAIT)))}));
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
/* A title's page on the site, /detail/<slug>. MovieBox's search stopped naming it (detailUrl empty since 24 Dec), but the
   site takes the subjectId in base 62, lowest digit first, as the slug: its own pages are "<title>-<that>". */
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const slugOf = (subjectId) => {
  if (!/^\d{1,20}$/.test(String(subjectId ?? ''))) return '';
  let rest = BigInt(subjectId), out = '';
  for (; rest > 0n; rest /= 62n) out += B62[Number(rest % 62n)];
  return out;
};
const detailPathOf = (item) => {
  const url = String(item?.detailUrl || item?.playUrl?.playUrl || '');
  const found = /(?:detail|movies)\/([^/?#]+)/.exec(url);
  return found && found[1] && !/^(?:detail|movies)$/.test(found[1]) ? found[1] : slugOf(item?.subjectId);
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

/* Each playable entry of one play answer with its URL and the format its list implies. */
export function entriesOf(playData) {
  const out = [];
  for (const [list, format] of [[playData?.streams, 'MP4'], [playData?.hls, 'HLS'], [playData?.dash, 'DASH']]) {
    for (const entry of Array.isArray(list) ? list : []) {
      if (!entry || typeof entry !== 'object' || entry.vipLocked) continue;
      const url = entry.url || entry.playUrl || entry.resourceLink || entry.streamUrl;
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) out.push([entry, url, format]);
    }
  }
  return out;
}
const standIns = (playData) => entriesOf(playData).filter(([entry, url]) => isStandIn(entry, url)).length;
/* Streams from play answers, each {data, referer}: the website's CDN wants its Referer, while the TV app's CDN answers
   429 to that Referer (25 Dec) and is sent none. */
function candidateStreams(sources, {isSeries = false, season = 0, episode = 0} = {}) {
  const streams = [];
  const add = (entry, url, fallbackFormat, referer) => {
    if (isStandIn(entry, url)) return;
    const resolution = /(\d{3,4})/.exec(String(entry.resolutions ?? entry.resolution ?? entry.quality ?? ''))?.[1];
    const quality = resolution ? `${resolution}p` : '';
    const format = String(entry.format || fallbackFormat || 'MP4').toUpperCase();
    // How the file plays: one file, an HLS playlist, or a DASH manifest. Kept off the stream Stremio sees.
    let path = ''; try {path = new URL(url).pathname;} catch { /* not a URL */ }
    const kind = format === 'DASH' || /\.mpd$/i.test(path) ? 'DASH' : format === 'HLS' || /\.m3u8?$/i.test(path) ? 'HLS' : 'FILE';
    const codec = String(entry.codecName ?? entry.codec ?? '').toUpperCase();
    const size = formatSize(entry.size);
    // The CDN refuses some players' own User-Agent (curl and ExoPlayer get 428, 25 Dec), so a browser's goes with every file.
    const request = referer ? {Referer: referer, 'User-Agent': WEB_UA} : {'User-Agent': WEB_UA};
    const signKey = entry.signHeaderKey || entry.sign_header_key;
    const signValue = entry.signHeaderValue || entry.sign_header_value;
    if (entry.signCookie) request[signKey || 'Cookie'] = String(entry.signCookie);
    else if (signKey && signValue) request[signKey] = String(signValue);
    const bits = [quality, format, codec, size].filter(Boolean);
    const title = bits.length ? bits.join(' · ') : (isSeries ? `S${season}E${episode}` : 'Film');
    // AIOStreams drops the description line when it also parses it as the filename, losing the size text; give it the exact byte count.
    const rawSize = Number(String(entry.size ?? '').trim()), videoSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : undefined;
    streams.push({name: 'Pithos', title, description: `MovieBox · ${title}`, url, request, kind, ...(videoSize ? {videoSize} : {})});
  };
  for (const {data, referer} of sources) for (const [entry, url, format] of entriesOf(data)) add(entry, url, format, referer);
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
// Stremio applies proxyHeaders only to a stream marked notWebReady, which sends it through its streaming server.
const directStream = ({request, videoSize, kind, ...stream}) => ({...stream, behaviorHints: {notWebReady: true, proxyHeaders: {request}, ...(videoSize ? {videoSize} : {})}});
export function streamsFromPlay(playData, opts = {}) {
  return candidateStreams([{data: playData, referer: CDN_REFERER}], opts).map(directStream);
}
/* What a Proteus takes, asked once an hour per Proteus and only when there is HLS or DASH to send, with one signed folder
   link (v0.3.0's p) opened at a path every folder link refuses. Each build answers it its own way, before contacting
   anyone: v0.3.0 "bad path" (folder links, which relay DASH); v0.2.0 "unknown field" and v0.1.x "bad payload" (a name
   after the link); a build before v0.1.0 404. Any other answer (a refused secret, Proteus down) is not remembered, and
   that request gets the plainest links. */
const PLAIN = {names: false, folders: false};
const relayAnswers = {'bad path': {names: true, folders: true}, 'unknown field': {names: true, folders: false}, 'bad payload': {names: true, folders: false}};
const relays = new Map();
async function relayTakes(ctx) {
  const hit = relays.get(ctx.relay.url);
  if (hit && Date.now() - hit.at < DOMAIN_MS) return hit.takes;
  const ms = timeLeft(ctx, PROBE);
  if (ms < LEAST) return PLAIN;
  const probe = await signCapability(ctx.relay.secret, {p: 'https://pithos-probe.invalid/folder/'});
  const res = await fetch(`${ctx.relay.url}/s/${probe}/probe;1`, {signal: AbortSignal.timeout(ms)}).catch(() => null);
  const said = res?.status === 400 ? (await res.text().catch(() => '')).trim() : '';
  const takes = res?.status === 404 ? PLAIN : relayAnswers[said];
  if (!takes) return PLAIN;
  keep(relays, ctx.relay.url, {at: Date.now(), takes});
  return takes;
}
/* A manifest's folder and its path inside it, for a Proteus folder link: a folder at least one deep, and a path with
   nothing a folder link refuses (Pithos keeps to no %, ; or backslash at all). Null when the URL has no such shape. */
export function folderOf(href) {
  let url;
  try {url = new URL(href);} catch {return null;}
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const folder = new URL('.', url);
  const rest = url.pathname.slice(folder.pathname.length);
  if (folder.pathname === '/' || !rest || /[%;\\]/.test(url.pathname)) return null;
  return {prefix: folder.href, rest: rest + url.search};
}
/* How each video goes through Proteus. A file: a link for that file, as always. An HLS or DASH manifest: a folder link
   for its folder, with r so Proteus rewrites only the entries that would leave it; the path after the link is the
   manifest's own, so its name is there for apps that read one. A Proteus before v0.3.0 refuses the folder field, so it
   gets what v0.2.0 takes: HLS as a link for the playlist with r: 'hls' (every Proteus takes r; earlier ones ignore it),
   named /stream.m3u8 when the Proteus takes a name, and no DASH, whose templates no one can sign one segment at a time.
   Every link goes to the Proteus's video tunnel when it names one: a tunnel carries its connections one after another,
   so a film playing through the main URL held each lookup behind its bytes, 11 to 55 s for a TLS handshake that took 1
   to 2 s otherwise (29 Dec 2026), and opening another title failed while anyone watched. */
async function streamsForConfig(ctx, base) {
  if (ctx.videoMode !== 'relay' || !ctx.relay) return base.map(directStream);
  const at = ctx.videoUrl || ctx.relay.url;
  const takes = base.some(stream => stream.kind !== 'FILE') ? await relayTakes(ctx) : PLAIN;
  const relayable = takes.folders ? base : base.filter(stream => stream.kind !== 'DASH');
  // A day: past any watch session and a hub's six-hour failover copy, while a link that leaks stops working the next day.
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return Promise.all(relayable.map(async ({request, videoSize, kind, ...stream}) => {
    // The CDN rejects a request without a browser-like User-Agent. Sign one for the relay so the player's UA does not matter.
    const h = {...request, 'User-Agent': WEB_UA};
    const r = {HLS: 'hls', DASH: 'dash'}[kind];
    const folder = r && takes.folders ? folderOf(stream.url) : null;
    let url;
    if (folder) {
      url = `${at}/s/${await signCapability(ctx.relay.secret, {p: folder.prefix, h, exp, r})}/${folder.rest}`;
    } else {
      // A file link with r: v0.3.0 gives a DASH template a folder link of its own, so DASH still plays when its folder
      // can't be named.
      const cap = await signCapability(ctx.relay.secret, {u: stream.url, m: ['GET', 'HEAD'], h, exp, ...(r ? {r} : {})});
      const name = takes.names && kind === 'HLS' ? '/stream.m3u8' : takes.names && kind === 'DASH' ? '/stream.mpd' : '';
      url = `${at}/s/${cap}${name}`;
    }
    return {...stream, url, ...(videoSize ? {behaviorHints: {videoSize}} : {})};
  }));
}

/* ---------- the addon flow ---------- */
// One stream that says what went wrong and what to do. Selecting it opens this link's setup page, where Check Proteus lives.
const TROUBLE = {
  unreachable: 'Pithos can’t reach your Proteus. Start proteus on its computer, then open this title again.',
  secret: 'Your Proteus turned Pithos’s secret away. Select this, paste the secret Proteus printed and make a new link.',
  clock: 'Your Proteus saw Pithos’s request as expired. Set the clock right on its computer.',
  update: 'Your Proteus can’t send what MovieBox now asks for. Update Proteus on its computer, then open this title again.',
  moviebox: 'MovieBox isn’t answering right now. Try this title again in a few minutes.',
  slow: 'MovieBox took too long to answer. Open this title again to retry.',
  standin: 'MovieBox is sending a short stand-in clip instead of this title. Try it again later.',
};
/* The health probe's time: what is left of the 15 s answer, less half a second to send it, at least PROBE and at most
   PROBE_MOST. Proteus's healthz through its tunnel took 1.4 to 4.1 s on 29 Dec 2026, so 2 s alone could call it down. */
const probeTime = (ctx) => Math.max(PROBE, Math.min(PROBE_MOST, (ctx.answerBy ?? Infinity) - 500 - Date.now()));
/* Why a lookup failed: what Proteus said on the way; else, when Proteus answered nothing this request, whether it is up
   at all; else MovieBox. A Proteus that answered any call is up, so what failed is MovieBox. */
async function troubleOf(ctx) {
  if (ctx.trouble) return ctx.trouble;
  if (ctx.relay && !ctx.heard) {
    const up = await fetch(`${ctx.relay.url}/healthz`, {signal: AbortSignal.timeout(probeTime(ctx))})
      .then(async res => res.ok && (await res.text()).trim() === 'ok').catch(() => false);
    if (!up) return 'unreachable';
  }
  return ctx.late ? 'slow' : 'moviebox';
}
async function troubleStreams(ctx, why = '') {
  const said = TROUBLE[why || await troubleOf(ctx)];
  return [{name: 'Pithos', title: said, description: said, externalUrl: ctx.setupUrl}];
}
export async function streamsFor(ctx, type, rawId, timings = []) {
  const isSeries = type === 'series';
  const id = decodeURIComponent(rawId);
  if (!/^tt\d+(?::\d+:\d+)?$/i.test(id)) return [];
  const cacheKey = `${ctx.cacheKey}|${type}:${id}`;
  const cached = streamCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) {timings.push('cache;dur=0;desc=hit'); return cached.streams;}
  timings.push('cache;dur=0;desc=miss');
  const timed = async (name, work) => {const started = performance.now(); try {return await work();} finally {timings.push(`${name};dur=${Math.round(performance.now() - started)}`);}};
  // Remember only what MovieBox answered. A failed call (relay down, timeout) answers with an uncached error stream instead.
  const remember = (streams) => keep(streamCache, cacheKey, {at: Date.now(), streams}).streams;

  let season = 0, episode = 0;
  if (isSeries) {
    const parts = id.split(':');
    season = Math.max(0, Number(parts[1]) || 1);
    episode = Math.max(0, Number(parts[2]) || 1);
  }
  const [meta, token] = await Promise.all([
    timed('cinemeta', () => cinemeta(ctx, type, id).catch(() => null)),
    timed('token', () => mobileToken(ctx).catch(() => null)),
  ]);
  if (!token) return troubleStreams(ctx);
  if (!meta) return [];
  // The player domain is the same for every title and only needs the token: fetch it beside the search instead of after it.
  // So is the TV app's visitor login.
  const domainTask = timed('domain', () => playerDomain(ctx, token).catch(() => SITE_ORIGIN));
  const tvLogin = timed('tvtoken', () => tvToken(ctx).catch(() => null));
  const query = stripTitle(meta.name).slice(0, 80) || meta.name;
  let candidates = await timed('search', () => searchMovieBox(ctx, query).catch(() => null));
  if (!candidates) return troubleStreams(ctx);
  let picked = pickCandidate(candidates, meta.name, meta.year, !isSeries);
  if (!picked) {
    const short = query.replace(/\b(?:2|3|4|5)\b/g, '').trim();
    if (short && short !== query) {
      candidates = await timed('search2', () => searchMovieBox(ctx, short).catch(() => null));
      if (!candidates) return troubleStreams(ctx);
      picked = pickCandidate(candidates, meta.name, meta.year, !isSeries);
    }
  }
  if (!picked) return remember([]);
  // Play takes the search's subjectId and the page slug it derives, so no /detail call stands between search and play.
  const subjectId = String(picked.subjectId ?? ''), detailPath = detailPathOf(picked);
  if (!subjectId || !detailPath) return remember([]);
  const domain = await domainTask;
  const referer = `${domain}/spa/videoPlayPage/movies/${detailPath}?id=${subjectId}&type=/movie/detail&detailSe=${isSeries ? season : 0}&detailEp=${isSeries ? episode : 0}&lang=en`;
  const qs = `subjectId=${encodeURIComponent(subjectId)}&se=${season}&ep=${episode}&detailPath=${encodeURIComponent(detailPath)}&host=${SITE_HOST}`;
  // The website and the TV app side by side: the website gave up to 2160p until it turned to stand-ins on 25 Dec, the TV
  // app gives up to 2160p too (tvPlay). Whichever has the real film plays; null is a call that failed.
  const tvAuth = await tvLogin;
  const [play, tv] = await Promise.all([
    timed('play', () => webGet(ctx, `/subject/play?${qs}`, {token, referer}).catch(() => null)),
    timed('tv', () => tvPlay(ctx, subjectId, season, episode, tvAuth).catch(() => null)),
  ]);
  const web = play?.status === 200 && play.json ? play.json.data ?? {} : null;
  const sources = [web && {data: web, referer: CDN_REFERER}, tv && {data: tv, referer: null}].filter(Boolean);
  const found = candidateStreams(sources, {isSeries, season, episode});
  if (!found.length) {
    // Never remembered: a stand-in or a failed call says nothing lasting about the title, so the next open asks again.
    if (sources.some(source => standIns(source.data))) return troubleStreams(ctx, 'standin');
    if (sources.length < 2) return troubleStreams(ctx);
    return remember([]);
  }
  const streams = await timed('sign', () => streamsForConfig(ctx, found));
  return remember(streams);
}

const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS'};
const json = (status, body, more = {}) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', ...cors, ...more}});
const manifestFor = (setupOnly) => setupOnly ? {...MANIFEST, behaviorHints: {configurable: true, configurationRequired: true}} : MANIFEST;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const pageHtml = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
:root {color-scheme: light dark; --bg: #0d0e12; --card: #171922; --line: #2a2e3d; --text: #eef0f6; --muted: #9aa1b5; --accent: #7c9cff; --ok: #6fd39b; --bad: #ff8a8a; --btn: #24283a; --field: #10121a;}
@media (prefers-color-scheme: light) {:root {--bg: #f5f6fa; --card: #fff; --line: #dde1ea; --text: #181b24; --muted: #5f677c; --accent: #365fd6; --ok: #197a4c; --bad: #b32626; --btn: #eef1f7; --field: #fff;}}
* {box-sizing: border-box} body {margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, Segoe UI, sans-serif}
main {max-width: 760px; margin: 0 auto; padding: 32px 20px 48px} h1 {font-size: 34px; margin: 0 0 6px} h2 {font-size: 21px; margin: 0 0 8px} p {margin: 8px 0} .muted {color: var(--muted); font-size: 14px}
.card {background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 18px; margin: 16px 0}
label {display: block; font-weight: 600; font-size: 14px; margin: 12px 0 5px} input[type=text], input[type=password], input[type=url] {width: 100%; padding: 11px 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--field); color: var(--text); font: inherit}
fieldset {border: 0; padding: 0; margin: 16px 0 0} legend {font-weight: 600; font-size: 14px; margin-bottom: 8px} .choice {display: flex; gap: 9px; align-items: flex-start; font-weight: 400; margin: 8px 0; padding: 0} .choice input {margin-top: 4px} .choice span {font-size: 14px} .choice small {display: block; color: var(--muted)}
.actions {display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px} button, .button {display: inline-flex; align-items: center; justify-content: center; padding: 10px 15px; border-radius: 9px; border: 1px solid var(--line); background: var(--btn); color: var(--text); font: inherit; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer}
button.primary, .button.primary {background: var(--accent); border-color: var(--accent); color: #fff} button:disabled {opacity: .55; cursor: default} code, .code {display: block; overflow-wrap: anywhere; padding: 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--field); font: 13px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace}
p code {display: inline; padding: 1px 5px; border-radius: 5px} footer {display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--line)} footer a {color: var(--muted); font-size: 14px; font-weight: 600; text-decoration: none} footer a:hover {color: var(--text)}
.status {min-height: 22px; margin-top: 10px; font-size: 14px; color: var(--muted)} .status.ok {color: var(--ok)} .status.bad {color: var(--bad)} .warn {color: var(--bad); font-size: 14px} a {color: var(--accent)}
</style></head><body><main>${body}
<footer><a href="/">About Pithos</a><a href="https://github.com/miraclx/pithos">Pithos on GitHub</a><a href="https://github.com/miraclx/proteus">Proteus on GitHub</a></footer></main></body></html>`;

function renderConfigure(env, {values = {}, message = '', status = 200, keepToken = ''} = {}) {
  const relayUrl = typeof values.relayUrl === 'string' ? values.relayUrl : '';
  // Outside Cloudflare, Pithos reaches MovieBox itself, so a new link starts on Straight from MovieBox there.
  const mode = values.videoMode === 'direct' || (values.videoMode === undefined && !hostNeedsRelay()) ? 'direct' : 'relay';
  const result = message ? `<p class="warn" role="alert">${escapeHtml(message)}</p>` : '';
  const noKey = !env?.CONFIG_KEY ? '<p class="warn">This Pithos has no <code>CONFIG_KEY</code> yet, so it cannot make install links. Its owner sets one with <code>npx wrangler secret put CONFIG_KEY</code>.</p>' : '';
  const lead = hostNeedsRelay()
    ? 'This Pithos runs on Cloudflare, and MovieBox turns Cloudflare away, so it asks MovieBox through Proteus on a computer of yours.'
    : 'This Pithos runs outside Cloudflare and asks MovieBox itself. Add a Proteus only to play video through it.';
  const optional = hostNeedsRelay() ? '' : '<p class="muted">To play straight from MovieBox, leave both blank.</p>';
  const keepField = keepToken ? `<input type="hidden" name="keep" value="${escapeHtml(keepToken)}">` : '';
  const html = pageHtml('Pithos', `
<h1>Pithos</h1>
<p>Watch MovieBox films and series in Stremio.</p>
<p class="muted">${lead}</p>
${result}${noKey}
<form class="card" method="post" action="/configure" id="configure-form">
  <h2>Your Proteus</h2>
  <p class="muted">Run <code>proteus</code> on any computer MovieBox answers. It prints a URL and a secret: paste both here. <a href="https://github.com/miraclx/proteus">Get Proteus</a></p>
  ${optional}${keepField}
  <label for="relay-url">Proteus URL</label>
  <input id="relay-url" name="relayUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://proteus.abc123.opentunnel.xyz" value="${escapeHtml(relayUrl)}">
  <label for="relay-secret">Proteus secret</label>
  <input id="relay-secret" name="relaySecret" type="password" autocomplete="off" placeholder="${keepToken ? 'Leave blank to keep the secret from your current link' : 'The secret Proteus printed'}">
  <p class="muted">Proteus also saves it in <code>~/.config/proteus/secret</code> on that computer.</p>
  <button type="button" id="test-relay">Check Proteus</button>
  <div id="relay-status" class="status" role="status" aria-live="polite"></div>
  <fieldset>
    <legend>How video plays</legend>
    <label class="choice"><input type="radio" name="videoMode" value="relay"${mode === 'relay' ? ' checked' : ''}><span>Through your Proteus<small>Plays in every app. Video streams through your Proteus computer, so away from home its upload speed sets the quality.</small></span></label>
    <label class="choice"><input type="radio" name="videoMode" value="direct"${mode === 'direct' ? ' checked' : ''}><span>Straight from MovieBox<small>Video comes to your app from MovieBox itself. Plays in apps that send the Referer header MovieBox asks for, such as Odin.</small></span></label>
  </fieldset>
  <div class="actions"><button class="primary" type="submit">Make my install link</button></div>
</form>
<script>
(() => {
  const button = document.getElementById('test-relay'), status = document.getElementById('relay-status'), form = document.getElementById('configure-form');
  button.addEventListener('click', async () => {
    status.textContent = 'Checking Proteus…'; status.className = 'status';
    try {
      const res = await fetch('/configure/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({relayUrl: form.relayUrl.value, relaySecret: form.relaySecret.value, keep: form.keep ? form.keep.value : ''})});
      const got = await res.json().catch(() => ({ok: false, error: 'Pithos could not run the check. Try again.'}));
      status.textContent = got.ok ? got.message : got.error;
      status.className = 'status ' + (got.ok ? 'ok' : 'bad');
    } catch {status.textContent = 'Pithos could not run the check. Try again.'; status.className = 'status bad';}
  });
})();
</script>`);
  return new Response(html, {status, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}});
}
function renderInstalled(manifestUrl, viaProteus) {
  const url = new URL(manifestUrl), stremio = `stremio://${url.host}${url.pathname}${url.search}`;
  return new Response(pageHtml('Your Pithos link', `
<h1>Your install link is ready</h1>
<p>Install it in Stremio, or paste it into any app that takes addon links, such as AIOStreams or AIOHub.${viaProteus ? ' Keep it to yourself: it carries your Proteus details, encrypted.' : ''}</p>
<div class="card"><code id="install-url">${escapeHtml(manifestUrl)}</code>
<div class="actions"><a class="button primary" href="${escapeHtml(stremio)}">Install in Stremio</a><button id="copy-link" type="button">Copy link</button><span id="copy-status" class="muted" role="status"></span></div></div>
<p class="muted">To change your Proteus or how video plays, open <b>Configure</b> on Pithos in Stremio, or <a href="/configure">make a new link</a>.</p>
<script>
(() => {
  const button = document.getElementById('copy-link'), status = document.getElementById('copy-status');
  button.addEventListener('click', async () => {
    try {await navigator.clipboard.writeText(document.getElementById('install-url').textContent); button.textContent = 'Copied'; status.textContent = '';}
    catch {status.textContent = 'Select the link above and copy it.';}
  });
})();
</script>`), {status: 200, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}});
}
/* The secret from the link being reconfigured, only when the Proteus URL stays the same. */
async function keptSecret(env, keepToken, relayUrl) {
  const old = typeof keepToken === 'string' && keepToken ? await openConfig(env, keepToken) : null;
  return old?.relayUrl && old.relayUrl === relayUrl ? old.relaySecret : '';
}
/* Check Proteus answers, then that it takes the secret and reaches MovieBox from its machine. */
async function configureTest(request, env) {
  const text = await request.text();
  if (text.length > 12000) return json(413, {ok: false, error: 'That request is too large.'});
  let body; try {body = JSON.parse(text);} catch {return json(400, {ok: false, error: 'Send a JSON request.'});}
  const relayUrl = cleanRelayUrl(typeof body?.relayUrl === 'string' ? body.relayUrl.trim() : '');
  if (!relayUrl) return json(400, {ok: false, error: 'Enter the https URL Proteus printed.'});
  const secret = (typeof body.relaySecret === 'string' && body.relaySecret) || await keptSecret(env, body.keep, relayUrl);
  try {
    const res = await fetch(`${relayUrl}/healthz`, {signal: AbortSignal.timeout(5000)});
    const said = (await res.text().catch(() => '')).trim();
    if (!res.ok || said !== 'ok') return json(502, {ok: false, error: 'That URL answered, but not as Proteus. Check it against the URL Proteus printed.'});
  } catch {return json(502, {ok: false, error: 'Proteus did not answer at that URL. Check that it is running.'});}
  if (!secret) return json(200, {ok: true, message: 'Proteus answered. Add its secret to check that too.'});
  try {
    const res = await relayFetch({relay: {url: relayUrl, secret}}, `${H5_BASE}/media-player/get-domain`, {headers: webHeaders(null), timeout: 8000});
    const said = (await res.text().catch(() => '')).trim().slice(0, 40);
    if (res.status === 403 && said === 'bad signature') return json(400, {ok: false, error: 'Proteus turned this secret away. Copy it again from ~/.config/proteus/secret on that computer.'});
    if (res.status === 403 && said === 'expired') return json(400, {ok: false, error: 'Proteus saw the check as expired. Set the clock right on that computer.'});
    if (res.status === 400 && said === 'bad header') return json(400, {ok: false, error: 'This Proteus can’t send what MovieBox now asks for. Update Proteus on that computer.'});
    if ((res.status === 502 && said === 'target unreachable') || (res.status === 504 && said === 'target timed out')) return json(502, {ok: false, error: 'Proteus took the secret, but could not reach MovieBox from that computer.'});
    if (!res.ok) return json(502, {ok: false, error: `Proteus took the secret, and MovieBox answered ${res.status}.`});
    return json(200, {ok: true, message: 'Proteus is ready: it took the secret and reached MovieBox.'});
  } catch {return json(502, {ok: false, error: 'Proteus stopped answering during the check. Try again.'});}
}
async function configureInstall(request, env, origin) {
  if (!env?.CONFIG_KEY) return renderConfigure(env, {status: 500, message: 'This Pithos cannot make install links until its owner sets CONFIG_KEY.'});
  const text = await request.text();
  if (text.length > 20000) return renderConfigure(env, {status: 413, message: 'That form is too large.'});
  const form = new URLSearchParams(text);
  const relayUrl = (form.get('relayUrl') ?? '').trim(), videoMode = form.get('videoMode') === 'direct' ? 'direct' : 'relay', keepToken = form.get('keep') ?? '';
  const cleanUrl = relayUrl ? cleanRelayUrl(relayUrl) : '';
  const relaySecret = form.get('relaySecret') || (cleanUrl ? await keptSecret(env, keepToken, cleanUrl) : '');
  const clean = cleanConfig({relayUrl, relaySecret, videoMode}, {requireRelay: hostNeedsRelay()});
  if (!clean) {
    const message = relayUrl && !cleanUrl ? 'Enter the https URL Proteus printed.'
      : !relayUrl && !relaySecret ? (hostNeedsRelay() ? 'Add your Proteus URL and secret. This Pithos asks MovieBox through them.' : 'To play through Proteus, add its URL and secret. To play straight from MovieBox, pick that instead.')
      : !relayUrl || !relaySecret ? 'Add both the Proteus URL and its secret.'
      : 'Check the Proteus secret: paste it exactly as Proteus printed it.';
    return renderConfigure(env, {status: 400, message, values: {relayUrl, videoMode}, keepToken: /^[A-Za-z0-9_-]+$/.test(keepToken) ? keepToken : ''});
  }
  let token;
  try {token = await sealConfig(env, clean);} catch {return renderConfigure(env, {status: 500, message: 'Pithos could not make the link. Try again.', values: {relayUrl, videoMode}});}
  return renderInstalled(`${origin}/c/${token}/manifest.json`, !!clean.relayUrl);
}
async function handleRequest(request, env = {}) {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');

  if (path === '/configure/test') {
    if (method !== 'POST') return json(405, {error: 'Method not allowed'});
    return configureTest(request, env);
  }
  if (path === '/configure') {
    if (method === 'POST') return configureInstall(request, env, url.origin);
    if (method !== 'GET' && method !== 'HEAD') return json(405, {error: 'Method not allowed'});
    return renderConfigure(env);
  }
  if (method !== 'GET' && method !== 'HEAD') return json(405, {error: 'Method not allowed'});

  // The landing page is public/index.html, served before the Worker runs (wrangler.jsonc, assets; server.js). Without it, setup.
  if (path === '' || path === '/') return new Response(null, {status: 302, headers: {location: '/configure'}});
  if (path === '/healthz') return new Response('ok', {status: 200, headers: {'content-type': 'text/plain', ...cors}});
  // The shared manifest only asks for setup: Stremio sees configurationRequired and opens /configure. It serves no streams.
  if (path === '/manifest.json') return json(200, manifestFor(true));

  const configured = /^\/c\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(path);
  if (configured) {
    const token = configured[1], sub = configured[2] || '';
    const config = await openConfig(env, token);
    if (!config) return json(404, {error: 'This install link does not open on this Pithos. Make a new one at /configure.'});
    if (sub === '/manifest.json') return json(200, manifestFor(false), {'cache-control': 'no-store'});
    // Stremio's Configure button opens the manifest's sibling /configure.
    if (sub === '/configure') return renderConfigure(env, {values: {relayUrl: config.relayUrl ?? '', videoMode: config.videoMode}, keepToken: token});
    const match = /^\/stream\/(movie|series)\/(.+)\.json$/.exec(sub);
    if (!match) return json(404, {error: 'Not found'});
    const timings = [], started = performance.now();
    try {
      const streams = await streamsFor(configContext(config, `c:${token}`, `${url.origin}/c/${token}/configure`), match[1], match[2], timings);
      const total = Math.round(performance.now() - started);
      return json(200, {streams}, {'cache-control': 'no-store', 'server-timing': [...timings, `total;dur=${total}`].join(', ')});
    } catch (error) {
      // URLs can carry a signed capability or a MovieBox token; log the error without them.
      console.error('pithos stream failed', String(error instanceof Error ? error.message : error).replace(/https?:\/\/\S+/g, '<url>'));
      return json(200, {streams: []}, {'cache-control': 'no-store'});
    }
  }

  return json(404, {error: 'Not found'});
}
export default {fetch: handleRequest};
