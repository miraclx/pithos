/* Pithos: MovieBox films and series for Stremio, AIOStreams and AIOHub.
   For each title it asks Cinemeta for the title's name, then MovieBox's TV app for the title (its search, then its browse
   list) and for the title's files. Each file is a plain link to MovieBox's CDN that any app plays as it is (29 Dec 2026: any user agent or
   none, no Referer, from any network, and a link fetched on one network plays on another). */

const MANIFEST = {
  id: 'org.aiohub.pithos',
  version: '2.0.0',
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
/* The signature MovieBox checks: method, accept, content type, an empty body, the time, and the path with its query sorted. */
export function tvSignature(path, params, ts) {
  const query = Object.entries(params).map(([key, value]) => [key, String(value)]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`).join('&');
  const canonical = ['GET', 'application/json', 'application/json', '', String(ts), '', query ? `${path}?${query}` : path].join('\n');
  return `${ts}|2|${hmacMd5B64(APP_KEY, canonical)}`;
}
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
     the resolution; the video codec.
   - behaviorHints.videoSize (getSize) when known, so size limits apply; behaviorHints.duration in seconds (getDuration), so with
     the size it has a bitrate, and its running time can be checked against the title's.
   - subtitles: MovieBox's own for this file, each with its language.
   - behaviorHints.bingeGroup, so an app playing the next episode keeps to Pithos at the same resolution; notWebReady for HEVC,
     which browsers can't play in MP4.
   Not known without reading the file, so not said: audio codec and channels, HDR or Dolby Vision, the release's source. */
export function streamsOf(resources, name = '', audio = null) {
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
      ...(name ? {filename: `${[name, audio?.[0], p, codec].filter(Boolean).join(' ')}.mp4`} : {}),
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
const matchKey = (type, imdbId) => `https://pithos.match/v1/${type}/${imdbId}`;
async function matchGet(type, imdbId) {
  const hit = await globalThis.caches?.default?.match(matchKey(type, imdbId)).catch(() => null);
  return hit ? hit.json().catch(() => null) : null;
}
const matchPut = (type, imdbId, value, seconds) => globalThis.caches?.default?.put(matchKey(type, imdbId),
  new Response(JSON.stringify(value), {headers: {'content-type': 'application/json', 'cache-control': `max-age=${seconds}`}})).catch(() => {});
/* The streams for one Stremio id. Only MovieBox's real answers are kept, for 5 minutes; a failure is asked again. */
// A language MovieBox names that has no code here ("Swahili dub"): shown by its name, unknown to an aggregator.
const namedAudio = (name) => {const said = String(name ?? '').replace(/\s*(dub|sub)$/i, '').trim(); return said && !/^original/i.test(said) ? ['', said, ''] : null;};
// Work that may finish after the answer: kept past it by the Worker's waitUntil when there is one.
const later = (ctx, promise) => ctx.waitUntil ? ctx.waitUntil(promise) : promise;
/* Finding a title: Cinemeta's name, year and running time, then MovieBox's title and its versions. The search first. It
   settles the title only with exactly this name from the same year or the next: the search often has another title of the
   same name and leaves out the right one ("Obsession" 2022 for 2026's, "The Wedding Party" 2025 for 2016's, 30 Dec).
   Otherwise the browse list, filtered by year, is asked, and a title of exactly this name there wins. Null: Cinemeta had
   no answer, so nothing is kept. */
async function findMatch(ctx, type, imdbId, isMovie) {
  const meta = await cinemeta(ctx, type, imdbId);
  if (!meta) return null;
  const exact = (item) => Boolean(item) && stripTitle(item.title) === stripTitle(meta.name);
  const yearOff = (item) => {const year = /(19|20)\d{2}/.exec(String(item?.releaseDate ?? ''))?.[0]; return meta.year && year ? Math.abs(Number(year) - Number(meta.year)) : 0;};
  let picked = pickCandidate(await search(ctx, stripTitle(meta.name).slice(0, 80) || meta.name, isMovie), meta.name, meta.year, isMovie);
  if (!exact(picked) || yearOff(picked) > 1) {
    const listed = pickCandidate(await browse(ctx, meta, isMovie), meta.name, meta.year, isMovie);
    if (listed && (!picked || (exact(listed) && (!exact(picked) || yearOff(listed) < yearOff(picked))))) picked = listed;
  }
  if (!picked) {later(ctx, matchPut(type, imdbId, {none: true}, NONE_S)); return {none: true};}
  const versions = await versionsOf(ctx, picked.subjectId);
  return {meta, picked: {subjectId: picked.subjectId, title: picked.title, releaseDate: picked.releaseDate}, versions, yearOff: yearOff(picked)};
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
    if (match) ctx.said.push(match.none ? 'match kept: none' : 'match kept');
    else {
      match = await findMatch(ctx, type, imdbId, isMovie);
      if (!match) return [];
    }
    if (match.none) {ctx.miss = true; return remember([]);}
    const {meta, picked, versions} = match;
    ctx.said.push(`picked ${String(picked.title).slice(0, 40)} ${String(picked.releaseDate ?? '').slice(0, 4)}`);
    // Every audio version MovieBox has of it, the original first, each its own stream labelled with its language. A version
    // with subtitles (type 1) is the original's audio and is not served twice. With no versions listed, the title found alone,
    // its language from a dub named in its brackets.
    const audios = versions.filter(item => item.type !== 1);
    const lead = audios.find(item => item.original);
    const served = [lead, ...audios.filter(item => item !== lead)].filter(Boolean).slice(0, MOST_VERSIONS)
      .map(item => ({subjectId: item.subjectId, audio: languageOf(item.lanCode) ?? namedAudio(item.lanName)}));
    if (!versions.some(item => String(item.subjectId) === String(picked.subjectId)) && served.length < MOST_VERSIONS)
      served.push({subjectId: picked.subjectId, audio: dubOf(picked.title) ? Object.values(LANGUAGE).find(item => item[1] === dubOf(picked.title)) ?? null : null});
    const files = await Promise.all(served.map(one => filesOf(ctx, one.subjectId, se, ep).catch(() => [])));
    const named = isMovie ? `${meta.name}${meta.year ? ` (${meta.year})` : ''}` : `${meta.name} S${String(se).padStart(2, '0')}E${String(ep).padStart(2, '0')}`;
    // A film of this name from another year is MovieBox's dating (it often dates a title by when it was added) or another film.
    // Its length tells them apart: it is kept only when a file runs within a fifth of the film's running time (Cinemeta's),
    // so "Cry Freedom" (1987, 157 min) is not served for the 1981 film, nor a 4-hour upload for "The Wedding Party" (2016).
    if (!match.checked && isMovie && match.yearOff > 1 && meta.minutes) {
      const fits = files.flat().some(file => Math.abs(Number(file.duration) / 60 - meta.minutes) <= meta.minutes / 5);
      ctx.said.push(`year ${match.yearOff} off, length ${fits ? 'fits' : 'does not fit'}`);
      if (!fits) {ctx.miss = true; later(ctx, matchPut(type, imdbId, {none: true}, NONE_S)); return remember([]);}
    }
    if (!match.kept) later(ctx, matchPut(type, imdbId, {...match, checked: true, kept: true}, MATCH_S));
    const streams = served.flatMap((one, n) => streamsOf(files[n], named, one.audio));
    if (!streams.length && files.flat().some(isStandIn)) return trouble('standin');
    return remember(streams);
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
    const ctx = {deadline: started + BUDGET, said: [], home: url.origin, waitUntil: execution?.waitUntil?.bind(execution)};
    const streams = await streamsFor(ctx, match[1], match[2]);
    // One line a lookup for Workers logs: where it ran, what each call answered, how many files. Never a link.
    // A title MovieBox's TV app doesn't have (or has only as another film), one line an ask, to count what is missed.
    if (ctx.miss) console.log(JSON.stringify({pithos: 'miss', imdb: match[2].split(':')[0], type: match[1]}));
    console.log(JSON.stringify({pithos: 'lookup', colo: request.cf?.colo, id: match[2], said: ctx.said, files: streams.filter(s => s.url).length, ms: Date.now() - started}));
    return json({streams});
  },
};
