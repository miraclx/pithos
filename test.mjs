// Offline tests: no network. npm test
import assert from 'node:assert/strict';
import {createHash, createHmac} from 'node:crypto';
import worker, {browseAsks, dubOf, languageOf, hmacMd5B64, yearList, isStandIn, md5Hex, openProteus, pickCandidate, sealProteus, sizeOf, sizesFrom, streamsFor, streamsOf, tvSignature, webSlug} from './src/index.js';

assert.equal(md5Hex('abc'), createHash('md5').update('abc').digest('hex'));
assert.equal(md5Hex(''), 'd41d8cd98f00b204e9800998ecf8427e');
assert.equal(md5Hex('x'.repeat(1000)), createHash('md5').update('x'.repeat(1000)).digest('hex'));
const key = Buffer.from('76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O', 'base64');
assert.equal(hmacMd5B64(key, 'hello'), createHmac('md5', key).update('hello').digest('base64'));
// The signature: GET, accept, content type, no body, time, path and its query sorted by name, unencoded.
const canonical = 'GET\napplication/json\napplication/json\n\n1700000000000\n\n/p?a=x y&b=2';
assert.equal(tvSignature('/p', {b: 2, a: 'x y'}, 1700000000000), `1700000000000|2|${createHmac('md5', key).update(canonical).digest('base64')}`);

const items = [
  {subjectType: 1, title: 'Jagun Jagun', releaseDate: '2023-08-10', subjectId: '1'},
  {subjectType: 1, title: 'Jagun Jagun 2 (War of Warriors)', releaseDate: '2026-12-04', subjectId: '2'},
  {subjectType: 2, title: 'Breaking Bad', releaseDate: '2008-01-20', subjectId: '3'},
];
assert.equal(pickCandidate(items, 'Jagun Jagun 2 (War of Warriors)', '2026', true).subjectId, '2');
assert.equal(pickCandidate(items, 'Jagun Jagun', '2023', true).subjectId, '1');
assert.equal(pickCandidate(items, 'Breaking Bad', '2008', false).subjectId, '3');
assert.equal(pickCandidate(items, 'Breaking Bad', '2008', true), null, 'a film is never a series');
assert.equal(pickCandidate(items, 'Elf', '2003', true), null);
assert.equal(pickCandidate([{subjectType: 1, title: 'Elf', releaseDate: '2003-11-07', subjectId: '9'}], 'Elf', '2003', true).subjectId, '9');
assert.equal(pickCandidate([{subjectType: 1, title: 'Elf', releaseDate: '1985-01-01', subjectId: '9'}], 'Elf', '2003', true).subjectId, '9', 'a far year counts against, not out');

assert.ok(isStandIn({duration: 23, url: 'https://cdn.test/a.mp4'}));
assert.ok(isStandIn({duration: 0, url: 'https://cdn.test/other/2026/x.mp4'}));
assert.ok(!isStandIn({duration: 5803, url: 'https://cdn.test/a.mp4'}));
const streams = streamsOf([
  {url: 'https://cdn.test/480.mp4?sign=1&t=1', resolution: '480p', duration: 5803, codec: 'h264'},
  {url: 'https://cdn.test/2160.mp4?sign=2&t=1', resolution: '2160p', duration: 5803, codec: 'h264'},
  {url: 'https://cdn.test/480.mp4?sign=3&t=1', resolution: '1080p', duration: 5803, codec: 'h264'},
  {url: 'https://cdn.test/stub.mp4', resolution: '720p', duration: 23},
  {url: 'http://cdn.test/plain.mp4', resolution: '360p', duration: 5803},
]);
assert.deepEqual(streams.map(s => s.title), ['2160p · MP4 · H264', '480p · MP4 · H264'], 'best first; one file keeps its lowest label; no stand-in, no http');
assert.deepEqual(Object.keys(streams[0]).sort(), ['behaviorHints', 'description', 'name', 'title', 'url'], 'a plain link');
assert.equal(streams[0].behaviorHints.proxyHeaders, undefined, 'no headers');
const named = streamsOf([{url: 'https://cdn.test/a.mp4?sign=1&t=1', resolution: '1080p', duration: 5803, codec: 'h264'}], 'Elf (2003)');
assert.deepEqual(named[0].behaviorHints, {filename: 'Elf (2003) 1080p H264.mp4', duration: 5803, bingeGroup: 'pithos|1080p'}, 'the title as a file name, and its length');
assert.equal(streamsOf([{url: 'https://cdn.test/h.mp4?sign=1', resolution: '1080p', codec: 'h265'}])[0].behaviorHints.notWebReady, true, 'HEVC in MP4 is no web file');
const dubbed = streamsOf([{url: 'https://cdn.test/a.mp4?sign=1&t=1', resolution: '1080p', duration: 1556, codec: 'h264'}], 'Attack on Titan S01E01', languageOf('en'));
assert.deepEqual([dubbed[0].title, dubbed[0].behaviorHints.filename], ['1080p · MP4 · H264 · English', 'Attack on Titan S01E01 English 1080p H264.mp4'], 'a version says its language');
// A dub says "Dubbed" after its language; the original never does. Checked with AIOStreams v2.39.4's own language
// patterns (packages/core/src/parser/regex.ts: createRegex, createLanguageRegex), as its parser runs them on the file name
// as sent and with its spaces made dots.
const aioRegex = (pattern) => new RegExp(`(?<![^\\s\\[(_\\-.,])(${pattern})(?=[\\s\\[(\\)\\]_.\\-,]|$)`, 'i');
const aioLanguage = (pattern) => aioRegex(`${pattern}(?![ .\\-_]?sub(title)?s?)`);
const AIO = {Dubbed: aioLanguage('dub(s|bed|bing)?'), French: aioLanguage('french|fra|fr|vf|vff|vfi|vf2|vfq|truefrench'), English: aioLanguage('english|eng')};
const aioLanguages = (filename) => [filename, filename.replace(/\s+/g, '.')].map(name => Object.keys(AIO).filter(language => AIO[language].test(name)));
const jj2 = [{url: 'https://cdn.test/jj2.mp4?sign=1', resolution: '1080p', duration: 7200, codec: 'h264'}];
const [original] = streamsOf(jj2, 'Jagun Jagun 2 (2026)', languageOf('yo'), false), [french] = streamsOf(jj2, 'Jagun Jagun 2 (2026)', languageOf('fr'), true);
assert.equal(original.behaviorHints.filename, 'Jagun Jagun 2 (2026) 1080p H264.mp4', 'a Yoruba original: no language an aggregator knows, and no Dubbed');
assert.equal(french.behaviorHints.filename, 'Jagun Jagun 2 (2026) French Dubbed 1080p H264.mp4');
assert.deepEqual(aioLanguages(original.behaviorHints.filename), [[], []], 'the original parses as no dub');
assert.deepEqual(aioLanguages(french.behaviorHints.filename), [['Dubbed', 'French'], ['Dubbed', 'French']], 'the dub parses as French and Dubbed');
assert.match(original.description, /· Yoruba$/, 'people still see the original is in Yoruba');
const [english] = streamsOf(jj2, 'Elf (2003)', languageOf('en'), false);
assert.deepEqual(aioLanguages(english.behaviorHints.filename), [['English'], ['English']], 'an English original parses as English, never Dubbed');
assert.equal(streamsOf(jj2, 'Mock (2026)', ['', 'Swahili', ''], true)[0].behaviorHints.filename, 'Mock (2026) Dubbed 1080p H264.mp4', 'a dub into a language no aggregator knows still says Dubbed');
assert.deepEqual([dubOf('Elf'), dubOf('Jagun Jagun 2 (War of Warriors)'), dubOf('Squid Game [Hindi]'), dubOf('Lucifer [French dub]'), dubOf('Attack on Titan [English sub]'), dubOf('Kurumi-chan [Full episode]')], ['', '', 'Hindi', 'French', '', ''], 'only a dub into a language is a dub');
assert.deepEqual([yearList(2016), yearList(2026), yearList(1975), yearList(null)], ['2010s', '2026', 'Other', null]);
const asks = browseAsks({year: '2016', country: 'United States', genres: ['Crime', 'Drama', 'Fantasy', 'Mystery']}, false);
assert.equal(asks.length, 12, '3 genres, 4 pages each');
assert.deepEqual(asks[0], {channelId: 2, sort: 'Latest', perPage: 50, year: '2010s', country: 'United States', genre: 'Crime', page: 1});

// The website's slug for a title: its id in base 62, least significant digit first (31 Dec: the slugs of Snowpiercer's
// and Breaking Bad's pages on h5.aoneroom.com).
assert.deepEqual([webSlug('352635356375831584'), webSlug('6207982430134357800'), webSlug(0), webSlug(61), webSlug(62)], ['gmpNqcz43q', 'ej6Bp0MCAo7', '0', 'Z', '01']);
assert.deepEqual([webSlug('not an id'), webSlug(-1)], ['', '']);
// Matching a size to a file: the same resolution, and the same path on the CDN when both name one (hosts differ: the
// website lists bcdnxw, play-info bcdnt, 31 Dec).
const listedSizes = sizesFrom([
  {resolution: 1080, size: '691985996', url: 'https://bcdnxw.test/resource/ac17.mp4?sign=x'},
  {resolution: 720, size: '384137013', url: 'https://bcdnxw.test/resource/72f2.mp4?sign=y'},
  {resolution: 480, size: '0', url: 'https://bcdnxw.test/resource/7ad1.mp4'},
  {resolution: '', size: '5', url: 'https://bcdnxw.test/resource/none.mp4'},
]);
assert.deepEqual(listedSizes, [{p: 1080, path: '/resource/ac17.mp4', size: 691985996}, {p: 720, path: '/resource/72f2.mp4', size: 384137013}], 'no link kept, nothing without a size or a resolution');
assert.equal(sizeOf({resolution: '1080p', url: 'https://bcdnt.test/resource/ac17.mp4?sign=1&t=2'}, listedSizes), 691985996, 'same resolution, same path, another host');
assert.equal(sizeOf({resolution: '1080p', url: 'https://bcdnt.test/resource/new1.mp4?sign=1'}, listedSizes), 0, 'a replaced file gets no size, not the old one');
assert.equal(sizeOf({resolution: '480p', url: 'https://bcdnt.test/resource/7ad1.mp4'}, listedSizes), 0, 'a resolution the list has no size for');
assert.equal(sizeOf({resolution: '720p', url: 'https://bcdnt.test/resource/ac17.mp4'}, listedSizes), 0, 'a path under another resolution is no match');
assert.equal(sizeOf({resolution: '720p', url: 'https://bcdnt.test/x.mp4'}, [{p: 720, path: '', size: 9}]), 9, 'an entry with no path: its resolution alone');
assert.equal(sizeOf({resolution: '720p', url: 'https://bcdnt.test/x.mp4'}, [{p: 720, path: '', size: 9}, {p: 720, path: '', size: 8}]), 0, 'two of a resolution and no path: none');
assert.equal(sizeOf({resolution: '720p', url: 'https://bcdnt.test/x.mp4'}, null), 0);

// End to end against a mock MovieBox.
const realFetch = globalThis.fetch, calls = [];
let mode = 'ok';
const kept = new Map();
globalThis.caches = {default: {match: async (key) => kept.has(key) ? new Response(kept.get(key)) : undefined, put: async (key, res) => {kept.set(key, await res.text());}, delete: async (key) => kept.delete(key)}};
// A stub Proteus: it checks each link as Proteus does (signature, method, expiry, body hash), then answers as MovieBox's
// phone app would. proteus: found, none, slow (answers after the answer can wait), down (nothing listening).
// The Worker's CONFIG_KEY, and a person's link carrying their Proteus, sealed with it.
const ENV = {CONFIG_KEY: 'test-config-key'};
const SECRET = 'test-secret';
const PROTEUS = await sealProteus(ENV, {url: 'https://proteus.test/', secret: SECRET});
const WRONG = await sealProteus(ENV, {url: 'https://proteus.test', secret: 'wrong'});
let proteus = 'found';
// MovieBox's website, as it answers through Proteus: an episode's download list, its files at play-info's paths on another
// host, each title's size its own. Empty unless the Referer names the title's slug, as MovieBox does. website: ok, slow
// (after the answer's grace), region (403 "invalid region", as to Cloudflare).
let website = 'ok';
async function stubWebsite(target, claim, json) {
  const id = target.searchParams.get('subjectId'), se = target.searchParams.get('se'), ep = target.searchParams.get('ep');
  if (website === 'region') return json({code: 403, message: 'invalid region'}, 403);
  if (website === 'slow') await sleep(1000);
  const page = new URL(claim.h.referer);
  const named = page.pathname.endsWith(`-${webSlug(id)}`) && page.searchParams.get('id') === id && claim.h['user-agent'] && claim.h['x-client-info'];
  return json({code: 0, data: {downloads: named ? [{resolution: 1080, size: String(Number(id) * 1000 + Number(ep)), url: `https://cdnxw.test/${id}-${se}x${ep}.mp4?sign=w`}, {resolution: 720, size: '7', url: `https://cdnxw.test/${id}-720.mp4`}] : [], captions: []}});
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function stubProteus(u, init, json) {
  if (proteus === 'down') throw new TypeError('fetch failed');
  const [body, sig] = u.pathname.replace(/^\/s\//, '').split('.');
  if (createHmac('sha256', SECRET).update(body).digest('base64url') !== sig) return new Response('bad signature', {status: 403});
  const claim = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (claim.m !== (init.method ?? 'GET')) return new Response('bad method', {status: 405});
  if (!(claim.exp > Date.now() / 1000 && claim.exp <= Date.now() / 1000 + 300)) return new Response('expired', {status: 403});
  if (init.body !== undefined && createHash('sha256').update(init.body).digest('base64url') !== claim.b) return new Response('body mismatch', {status: 403});
  const target = new URL(claim.u);
  if (proteus === 'slow') await sleep(4300);
  if (target.host === 'h5.aoneroom.com') return stubWebsite(target, claim, json);
  if (target.pathname.endsWith('/tab-operating') || target.pathname.endsWith('/ranking-list')) return new Response(JSON.stringify({code: 0, data: {}}), {headers: {'content-type': 'application/json', 'x-user': JSON.stringify({token: 'tok1'})}});
  if (target.pathname.endsWith('/subject-api/search/v2')) {
    if (claim.h.authorization !== 'Bearer tok1') return json({code: 441, message: 'miss token'}, 441);
    const wanted = JSON.parse(init.body).keyword;
    return json({code: 0, data: {results: [{subjects: proteus === 'none' ? [{subjectType: 2, title: 'Another Show', releaseDate: '2026-01-01', subjectId: '13'}]
      : [{subjectType: 9, title: wanted, subjectId: '12'}, {subjectType: wanted === 'mock film' ? 1 : 2, title: wanted === 'mock film' ? 'Mock Film' : 'Mock Show S1', releaseDate: '2026-03-01', subjectId: '4242'}]}]}});
  }
  throw new Error('unexpected Proteus target ' + target.pathname);
}
globalThis.fetch = async (url, init = {}) => {
  const href = String(url), u = new URL(href);
  calls.push({u, headers: new Headers(init.headers), init});
  const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'content-type': 'application/json'}});
  if (u.host === 'proteus.test') return stubProteus(u, init, json);
  if (mode === 'gone' && (u.pathname.endsWith('/search/result') || u.pathname.endsWith('/filter/list'))) return json({code: 0, data: {items: []}});
  if (u.host === 'v3-cinemeta.strem.io') return json({meta: {name: u.pathname.includes('series') ? 'Mock Show' : 'Mock Film', releaseInfo: '2026', genres: ['Drama'], country: 'Nigeria', runtime: mode === 'far-short' ? '30 min' : '100 min'}});
  if (mode.startsWith('far') && u.pathname.endsWith('/search/result')) return json({code: 0, data: {items: [{subjectType: 1, title: 'Mock Film', releaseDate: '2019-05-01', subjectId: '55'}]}});
  if (mode.startsWith('far-') && u.pathname.endsWith('/filter/list')) return json({code: 0, data: {items: []}});
  if (mode === 'hidden' && u.pathname.endsWith('/search/result')) return json({code: 0, data: {items: []}});
  if (u.pathname.endsWith('/filter/list')) return json({code: 0, data: {items: u.searchParams.get('page') === '2' ? [{subjectType: 1, title: 'Mock Film', releaseDate: '2026-02-01', subjectId: '66'}] : []}});
  if (mode === 'dub' && u.pathname.endsWith('/search/result')) return json({code: 0, data: {items: [{subjectType: 2, title: 'Mock Show [English]', releaseDate: '2026-02-01', subjectId: '77'}]}});
  if (u.pathname.endsWith('/subject/resource')) return json({code: 0, data: {items: [{resourceId: 'r1', size: '1980007568', captions: [{captionId: 'c1', languageCode: 'en', url: 'https://sub.test/c1.srt'}]}, {resourceId: 'other', size: '5'}]}});
  if (u.pathname.endsWith('/stream-captions')) return json({code: 0, data: {captions: [{captionId: 'c2', languageCode: 'yo', url: 'https://sub.test/c2.srt'}]}});
  if (u.pathname.endsWith('/dub-info')) return json({code: 0, data: {items: mode === 'dub' ? [{subjectId: '88', lanName: 'Original Audio', lanCode: 'ja', original: true, type: 0}, {subjectId: '77', lanName: 'English dub', lanCode: 'en', original: false, type: 0}, {subjectId: '78', lanName: 'English sub', lanCode: 'en', original: false, type: 1}, {subjectId: '99', lanName: 'Hindi dub', lanCode: 'hi', original: false, type: 0}]
    : [{subjectId: u.searchParams.get('subjectId'), lanName: 'Original Audio', lanCode: 'en', original: true, type: 0}]}});
  if (mode === 'down') return json({code: 500, message: 'error'}, 500);
  if (u.pathname.endsWith('/search/result')) return json({code: 0, data: {items: [{subjectType: Number(u.searchParams.get('subjectType')), title: u.searchParams.get('subjectType') === '1' ? 'Mock Film' : 'Mock Show', releaseDate: '2026-02-01', subjectId: '77'}]}});
  if (u.pathname.endsWith('/subject/play-info')) {
    if (mode === 'standin') return json({code: 0, data: {resources: [{url: 'https://cdn.test/other/clip.mp4', resolution: '480p', duration: 23}]}});
    return json({code: 0, data: {resources: [{url: `https://cdn.test/${u.searchParams.get('subjectId')}-${u.searchParams.get('se')}x${u.searchParams.get('ep')}.mp4?sign=a&t=1`, resolution: '1080p', duration: 6000, codec: 'h264', resourceId: 'r1'}]}});
  }
  throw new Error('unexpected fetch ' + href);
};
// path through a person's link when there is one: /c/<token>/...
const get = async (path, link, waits = []) => (await worker.fetch(new Request(`https://pithos.test${link ? `/c/${link}` : ''}${path}`), ENV, {waitUntil: (p) => waits.push(p)})).json();
const logged = async (fn) => {const said = [], log = console.log; console.log = (line) => said.push(JSON.parse(line)); try {await fn();} finally {console.log = log;} return said.filter(line => line.pithos !== 'lookup');};
try {
  const manifest = await get('/manifest.json');
  assert.deepEqual([manifest.resources, manifest.types, manifest.idPrefixes], [['stream'], ['movie', 'series'], ['tt']]);
  assert.deepEqual(manifest.behaviorHints, {configurable: true, configurationRequired: false}, 'Configure opens the page; nothing is required');
  let got = await get('/stream/movie/tt1000001.json');
  assert.equal(got.streams.length, 1);
  assert.equal(got.streams[0].url, 'https://cdn.test/77-0x0.mp4?sign=a&t=1');
  assert.deepEqual(got.streams[0].behaviorHints, {filename: 'Mock Film (2026) English 1080p H264.mp4', videoSize: 1980007568, duration: 6000, bingeGroup: 'pithos|1080p|English'}, 'a film: its audio, size and length');
  assert.deepEqual(got.streams[0].subtitles, [{id: 'pithos-c1', url: 'https://sub.test/c1.srt', lang: 'eng'}], 'its own subtitles, from its download list');
  const search = calls.find(c => c.u.pathname.endsWith('/search/result'));
  assert.equal(search.u.searchParams.get('keyword'), 'mock film');
  assert.match(search.headers.get('x-tr-signature'), /^\d+\|2\|[A-Za-z0-9+/=]+$/);
  assert.equal(search.headers.get('authorization'), null, 'no login');
  const before0 = calls.length;
  got = await get('/stream/series/tt1000002:2:5.json');
  assert.equal(got.streams[0].url, 'https://cdn.test/77-2x5.mp4?sign=a&t=1', 'season and episode go to play-info');
  assert.deepEqual(got.streams[0].behaviorHints, {filename: 'Mock Show S02E05 English 1080p H264.mp4', duration: 6000, bingeGroup: 'pithos|1080p|English'}, 'an episode has no size to give');
  assert.deepEqual(got.streams[0].subtitles, [{id: 'pithos-c2', url: 'https://sub.test/c2.srt', lang: 'yor'}], 'an episode file has its own subtitles');
  assert.ok(!calls.some(c => c.u.pathname.endsWith('/subject/resource') && c.u.searchParams.get('subjectId') === '77' && calls.indexOf(c) > before0), 'no download list for an episode');
  const before = calls.length;
  await get('/stream/movie/tt1000001.json');
  assert.equal(calls.length, before, 'a real answer is kept 5 minutes');
  mode = 'down';
  got = await get('/stream/movie/tt1000003.json');
  assert.equal(got.streams.length, 1);
  assert.equal(got.streams[0].url, undefined);
  assert.match(got.streams[0].title, /isn’t answering/);
  assert.equal(got.streams[0].externalUrl, 'https://pithos.test');
  mode = 'ok';
  got = await get('/stream/movie/tt1000003.json');
  assert.equal(got.streams[0].url, 'https://cdn.test/77-0x0.mp4?sign=a&t=1', 'a failure is not kept');
  mode = 'standin';
  got = await get('/stream/movie/tt1000004.json');
  assert.match(got.streams[0].title, /stand-in/);
  mode = 'hidden';
  got = await get('/stream/movie/tt1000005.json');
  assert.equal(got.streams[0].url, 'https://cdn.test/66-0x0.mp4?sign=a&t=1', 'a title the search leaves out is found in the browse list');
  assert.equal(calls.filter(c => c.u.pathname.endsWith('/filter/list') && c.u.searchParams.get('genre') === 'Drama' && c.u.searchParams.get('country') === 'Nigeria').length, 4);
  mode = 'far';
  got = await get('/stream/movie/tt1000007.json');
  assert.equal(got.streams[0].url, 'https://cdn.test/66-0x0.mp4?sign=a&t=1', 'a title of the same name from 7 years before loses to the same year in the browse list');
  mode = 'far-long';
  got = await get('/stream/movie/tt1000008.json');
  assert.equal(got.streams[0].url, 'https://cdn.test/55-0x0.mp4?sign=a&t=1', 'with no other, a far year is kept when the length fits');
  mode = 'far-short';
  got = await get('/stream/movie/tt1000009.json');
  assert.deepEqual(got.streams, [], 'a far year whose length does not fit is another film');
  // A miss is said in one line of its own, with the IMDb id and kind only.
  const said = []; const log = console.log; console.log = (line) => said.push(line);
  try {await get('/stream/movie/tt1000009.json');} finally {console.log = log;}
  assert.deepEqual(said.map(line => JSON.parse(line)).filter(line => line.pithos === 'miss'), [{pithos: 'miss', imdb: 'tt1000009', type: 'movie'}]);
  mode = 'dub';
  got = await get('/stream/series/tt1000006:1:2.json');
  assert.deepEqual(got.streams.map(s => [s.url, s.behaviorHints.filename]), [['https://cdn.test/88-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 Japanese 1080p H264.mp4'], ['https://cdn.test/77-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 English Dubbed 1080p H264.mp4'], ['https://cdn.test/99-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 Hindi Dubbed 1080p H264.mp4']], 'every audio version, the original first; a subtitled one is not served twice');
  // The match is kept: another episode of the same show asks only for files (no Cinemeta, search or versions).
  await new Promise(r => setTimeout(r, 5));
  const asked = calls.length;
  got = await get('/stream/series/tt1000006:1:3.json');
  assert.equal(got.streams.length, 3);
  assert.deepEqual(calls.slice(asked).map(c => c.u.pathname.split('/').pop()).filter(p => !['play-info', 'stream-captions'].includes(p)), [], 'a kept match skips Cinemeta, the search and dub-info');
  // Nothing goes to the CDN with a Referer: the CDN answers 429 to one (30 Dec). Streams carry no headers for apps to send.
  assert.ok(got.streams.every(s => !s.behaviorHints.proxyHeaders && !s.behaviorHints.headers));
  assert.equal((await worker.fetch(new Request('https://pithos.test/stream/movie/x.json'))).status, 404);
  assert.equal(await (await worker.fetch(new Request('https://pithos.test/healthz'))).text(), 'ok');
  // A link's manifest is the plain one, so an app or hub that has Pithos keeps it when the link changes.
  assert.deepEqual(await get('/manifest.json', PROTEUS), manifest);
  assert.deepEqual(await get('/manifest.json', 'old-token_1'), manifest);

  // ---------- / : the landing page for a browser, the manifest for an app ----------
  const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  const root = (accept, link) => worker.fetch(new Request(`https://pithos.test${link ? `/c/${link}` : ''}/`, accept === undefined ? {} : {headers: {accept}}), ENV);
  const landing = await root(BROWSER);
  assert.match(landing.headers.get('content-type'), /^text\/html/);
  assert.equal(landing.headers.get('vary'), 'Accept');
  const landingHtml = await landing.text();
  assert.ok(landingHtml.includes('https://pithos.test/manifest.json'), 'the install link is this Pithos’s');
  assert.ok(landingHtml.includes('href="stremio://pithos.test/manifest.json"'), 'Open in Stremio');
  assert.ok(landingHtml.includes(`href="https://web.stremio.com/#/addons?addon=${encodeURIComponent('https://pithos.test/manifest.json')}"`), 'Stremio Web');
  assert.ok(landingHtml.includes('https://github.com/miraclx/pithos') && landingHtml.includes('https://github.com/miraclx/proteus'));
  // One link on the page: the Proteus form makes a person's own link in its place, through the page's own endpoints.
  assert.equal(landingHtml.match(/<code id="link">/g)?.length, 1, 'one link box');
  assert.ok(landingHtml.includes("'/configure/link'") && landingHtml.includes("'/configure/check'") && landingHtml.includes('id="proteus"'));
  assert.match(landingHtml, /If you run Proteus/, 'Proteus reads as an extra');
  // The preview: each title on this link and with Proteus, and a title only Proteus finds lists nothing on the plain link.
  for (const id of ['film', 'episode', 'missing']) assert.ok(landingHtml.includes(`data-for="${id}"`), id);
  assert.ok(landingHtml.includes('3.0 GB') && landingHtml.includes('no size') && landingHtml.includes('The Wedding Party (2016)'), 'what Proteus adds');
  assert.ok(!landingHtml.includes('data-mode'), 'no switch: the Proteus previews show only what changes');
  assert.ok(landingHtml.includes(`v${manifest.version}`), 'the page says the version it serves');
  const copy = landingHtml.replace(/<script>[\s\S]*?<\/script>/, '');
  assert.ok(!landingHtml.includes('\u2014') && !copy.includes("'s ") && !copy.includes("n't"), 'no em dashes, curly apostrophes in the copy');
  for (const accept of [undefined, '*/*', 'application/json', 'application/json, text/plain, */*']) {
    const res = await root(accept);
    assert.match(res.headers.get('content-type'), /^application\/json/, `an app (${accept ?? 'no Accept'}) gets the manifest at /`);
    assert.deepEqual(await res.json(), manifest);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  }
  const manifestRes = await worker.fetch(new Request('https://pithos.test/manifest.json', {headers: {accept: BROWSER}}), ENV);
  assert.match(manifestRes.headers.get('content-type'), /^application\/json/, '/manifest.json is the manifest, even to a browser');
  assert.deepEqual(await manifestRes.json(), manifest);
  assert.equal(manifestRes.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await (await root(BROWSER, PROTEUS)).json(), manifest, 'a person’s own link stays the manifest at its /');
  assert.equal(manifest.version, JSON.parse((await import('node:fs')).readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version, 'one version');

  // ---------- A person's link: their Proteus, sealed ----------
  assert.match(PROTEUS, /^[A-Za-z0-9_-]+$/);
  assert.ok(!Buffer.from(PROTEUS, 'base64url').toString('latin1').includes('proteus.test'), 'the link does not show the Proteus');
  assert.deepEqual(await openProteus(ENV, PROTEUS), {url: 'https://proteus.test', secret: SECRET});
  assert.notEqual(await sealProteus(ENV, {url: 'https://proteus.test', secret: SECRET}), PROTEUS, 'a fresh nonce each time');
  const flipped = PROTEUS.slice(0, 30) + (PROTEUS[30] === 'A' ? 'B' : 'A') + PROTEUS.slice(31);
  assert.equal(await openProteus(ENV, flipped), null, 'a changed token does not open');
  assert.equal(await openProteus({CONFIG_KEY: 'another key'}, PROTEUS), null, 'nor one sealed under another key');
  assert.equal(await openProteus({}, PROTEUS), null);
  for (const bad of ['http://proteus.test', 'https://localhost:8080', 'https://192.168.1.4', 'https://user:pw@proteus.test', 'https://proteus.test/?a=1', 'not a url'])
    assert.equal(await sealProteus(ENV, {url: bad, secret: SECRET}), null, bad);
  assert.equal(await sealProteus(ENV, {url: 'https://proteus.test', secret: ''}), null);
  assert.equal(await sealProteus({}, {url: 'https://proteus.test', secret: SECRET}), null, 'no CONFIG_KEY, no links');
  // Stremio's Configure, on the plain link or a person's own: the page at /, at its Proteus part, never carrying the token.
  for (const at of ['/configure', `/c/${PROTEUS}/configure`]) {
    const res = await worker.fetch(new Request(`https://pithos.test${at}`, {headers: {accept: BROWSER}}), ENV);
    assert.equal(res.status, 302, at);
    assert.equal(res.headers.get('location'), '/#proteus', `${at} goes to the page, without the link's token`);
  }
  assert.ok(!landingHtml.includes('proteus.test'), 'the page never shows a Proteus');
  const post = (path, body, env = ENV) => worker.fetch(new Request(`https://pithos.test${path}`, {method: 'POST', body: JSON.stringify(body)}), env);
  let made = await post('/configure/link', {url: 'https://proteus.test', secret: SECRET});
  let answer = await made.json();
  assert.equal(made.status, 200);
  assert.match(answer.link, /^https:\/\/pithos\.test\/c\/[A-Za-z0-9_-]{40,}\/manifest\.json$/, 'the link shape');
  assert.deepEqual(await openProteus(ENV, answer.link.split('/')[4]), {url: 'https://proteus.test', secret: SECRET});
  assert.equal(made.headers.get('access-control-allow-origin'), null, 'only the page itself uses these');
  assert.equal((await post('/configure/link', {url: 'http://proteus.test', secret: SECRET})).status, 400);
  assert.equal((await post('/configure/link', {url: 'https://proteus.test', secret: SECRET}, {})).status, 503);
  assert.equal((await post(`/c/${PROTEUS}/configure/link`, {url: 'https://proteus.test', secret: SECRET})).status, 405);

  // ---------- A title the TV app misses: the phone app through Proteus ----------
  const toProteus = (from) => calls.slice(from).filter(c => c.u.host === 'proteus.test');
  const claimOf = (c) => JSON.parse(Buffer.from(c.u.pathname.replace(/^\/s\//, '').split('.')[0], 'base64url').toString());
  // Absent: without both secrets, a miss is a miss, as in 2.0.0, and Proteus is never asked.
  mode = 'gone';
  let from = calls.length, lines = await logged(async () => {got = await get('/stream/series/tt2000001:1:1.json');});
  assert.deepEqual(got.streams, []);
  assert.deepEqual(lines, [{pithos: 'miss', imdb: 'tt2000001', type: 'series'}], 'no phone field without a Proteus');
  assert.equal(toProteus(from).length, 0);
  // A link whose token doesn't open (changed, or sealed under another key) plays as the plain link, and says so.
  lines = await logged(async () => {got = await get('/stream/series/tt2000001:1:3.json', flipped);});
  assert.deepEqual([got.streams, lines], [[], [{pithos: 'miss', imdb: 'tt2000001', type: 'series', link: 'unreadable'}]]);
  assert.equal(toProteus(from).length, 0, 'a changed token asks no Proteus');
  // Found: the phone app names the title's id; its files come from the TV app.
  from = calls.length;
  lines = await logged(async () => {got = await get('/stream/series/tt2000002:1:1.json', PROTEUS);});
  assert.deepEqual(got.streams.map(s => s.url), ['https://cdn.test/4242-1x1.mp4?sign=a&t=1'], 'played from the TV app by the id the phone app gave');
  assert.deepEqual(lines, [{pithos: 'phone', imdb: 'tt2000002', type: 'series'}], 'a find is said, and is no miss');
  const searched = toProteus(from).find(c => claimOf(c).u.endsWith('/wefeed-mobile-bff/subject-api/search/v2'));
  const claim = claimOf(searched);
  assert.equal(searched.init.method, 'POST');
  assert.deepEqual([claim.m, new URL(claim.u).host, claim.h.authorization, JSON.parse(searched.init.body)], ['POST', 'api3.aoneroom.com', 'Bearer tok1', {page: 1, perPage: 20, keyword: 'mock show', restrictKid: 1}]);
  assert.match(claim.h['x-tr-signature'], /^\d+\|2\|[A-Za-z0-9+/=]+$/);
  assert.ok(toProteus(from).every(c => !/play-info|dub-info|cdn\.test/.test(claimOf(c).u)), 'only the lookup goes through Proteus, never files');
  // The match is kept 7 days: the next episode asks neither Proteus nor the TV app's search.
  await new Promise(r => setTimeout(r, 5));
  from = calls.length;
  got = await get('/stream/series/tt2000002:1:2.json', PROTEUS);
  assert.equal(got.streams[0].url, 'https://cdn.test/4242-1x2.mp4?sign=a&t=1');
  assert.deepEqual(calls.slice(from).filter(c => c.u.host !== 'proteus.test').map(c => c.u.pathname.split('/').pop()), ['play-info', 'stream-captions'], 'a kept phone match asks the TV app for files only');
  assert.deepEqual(toProteus(from).map(c => new URL(claimOf(c).u).host), ['h5.aoneroom.com'], 'and Proteus for its sizes alone');
  // A title kept as not found before there was a Proteus is asked of it, without Cinemeta or the TV app's search again.
  from = calls.length;
  got = await get('/stream/series/tt2000001:1:2.json', PROTEUS);
  assert.equal(got.streams[0].url, 'https://cdn.test/4242-1x2.mp4?sign=a&t=1');
  assert.ok(!calls.slice(from).some(c => /cinemeta|search\/result|filter\/list|tab-operating|ranking-list/.test(c.u.href + (c.u.host === 'proteus.test' ? claimOf(c).u : ''))), 'the visitor token is kept too');
  // The TV app's far-year film whose length does not fit is another film: the phone app is asked, and its own wins.
  mode = 'far-short';
  got = await get('/stream/movie/tt2000008.json', PROTEUS);
  assert.equal(got.streams[0].url, 'https://cdn.test/4242-0x0.mp4?sign=a&t=1');
  // A title the TV app finds never goes to Proteus.
  mode = 'ok'; from = calls.length;
  got = await get('/stream/movie/tt2000006.json', PROTEUS);
  assert.equal(got.streams.length, 1);
  assert.equal(toProteus(from).length, 0);
  // Not found: a miss, kept 12 hours, and the phone app is not asked again.
  mode = 'gone'; proteus = 'none';
  lines = await logged(async () => {got = await get('/stream/series/tt2000003:1:1.json', PROTEUS);});
  assert.deepEqual([got.streams, lines], [[], [{pithos: 'miss', imdb: 'tt2000003', type: 'series', phone: 'none', link: 'proteus'}]]);
  await new Promise(r => setTimeout(r, 5));
  from = calls.length;
  lines = await logged(async () => {got = await get('/stream/series/tt2000003:1:2.json', PROTEUS);});
  assert.deepEqual([got.streams, lines, toProteus(from).length], [[], [{pithos: 'miss', imdb: 'tt2000003', type: 'series', phone: 'none', link: 'proteus'}], 0]);
  // Down (the computer is off) or refusing the secret: a miss, never an error to the app; asked again next time.
  proteus = 'down';
  lines = await logged(async () => {got = await get('/stream/series/tt2000004:1:1.json', PROTEUS);});
  assert.deepEqual([got.streams, lines], [[], [{pithos: 'miss', imdb: 'tt2000004', type: 'series', phone: 'failed', link: 'proteus'}]]);
  proteus = 'found';
  got = await get('/stream/series/tt2000004:1:2.json', PROTEUS);
  assert.equal(got.streams[0].url, 'https://cdn.test/4242-1x2.mp4?sign=a&t=1', 'a failed Proteus is asked again');
  lines = await logged(async () => {got = await get('/stream/series/tt2000007:1:1.json', WRONG);});
  assert.deepEqual([got.streams, lines], [[], [{pithos: 'miss', imdb: 'tt2000007', type: 'series', phone: 'failed', link: 'proteus'}]]);
  // Slow (asleep): the answer waits about 4 s, then goes out as a miss; the lookup goes on and keeps what it finds.
  proteus = 'slow';
  const waits = [], started = Date.now();
  lines = await logged(async () => {got = await get('/stream/movie/tt2000005.json', PROTEUS, waits);});
  assert.deepEqual([got.streams, lines], [[], [{pithos: 'miss', imdb: 'tt2000005', type: 'movie', phone: 'slow', link: 'proteus'}]]);
  assert.ok(Date.now() - started < 4500, 'the answer does not wait on Proteus past 4 s');
  await logged(() => Promise.all(waits));
  proteus = 'down'; from = calls.length;
  got = await get('/stream/movie/tt2000005.json', PROTEUS);
  assert.equal(got.streams[0].url, 'https://cdn.test/4242-0x0.mp4?sign=a&t=1', 'the late find is kept, and played next time without Proteus');
  assert.equal(toProteus(from).length, 0);
  // Nothing logged carries the Proteus URL, its secret, or a link.
  const all = [], realLog = console.log; console.log = (line) => all.push(line);
  try {proteus = 'found'; await get('/stream/series/tt2000009:1:1.json', PROTEUS);} finally {console.log = realLog;}
  assert.ok(all.length && all.every(line => !/proteus\.test|test-secret|\/s\/|https?:/.test(line) && !line.includes(PROTEUS)), 'no Proteus URL, secret, link or token in the log');
  // Check Proteus: the same id-only lookup, through the Proteus given; each failure said in plain words.
  const check = async (body) => (await post('/configure/check', body)).json();
  answer = await check({url: 'https://proteus.test', secret: SECRET});
  assert.deepEqual([answer.ok, /works/.test(answer.message)], [true, true]);
  assert.match((await check({url: 'https://proteus.test', secret: 'wrong'})).message, /turned this secret away/);
  proteus = 'down';
  assert.match((await check({url: 'https://proteus.test', secret: SECRET})).message, /didn’t answer at that URL/);
  assert.match((await check({url: 'ftp://proteus.test', secret: SECRET})).message, /https URL/);

  // ---------- An episode's sizes: MovieBox's website through Proteus, never waited on ----------
  const websiteAsks = (from) => toProteus(from).filter(c => new URL(claimOf(c).u).host === 'h5.aoneroom.com');
  const traced = async (path, link, waits) => {const lines = [], log = console.log; console.log = (line) => lines.push(JSON.parse(line)); let got; try {got = await get(path, link, waits);} finally {console.log = log;} return {got, said: lines.find(line => line.pithos === 'lookup').said};};
  mode = 'ok'; proteus = 'found'; website = 'ok';
  from = calls.length;
  let traced1 = await traced('/stream/series/tt3000001:1:4.json', PROTEUS);
  assert.equal(traced1.got.streams[0].behaviorHints.videoSize, 77004, 'an episode gets its size, so bitrate follows');
  assert.equal(websiteAsks(from).length, 1, 'one ask an episode');
  const sizeClaim = claimOf(websiteAsks(from)[0]);
  assert.deepEqual([sizeClaim.m, new URL(sizeClaim.u).pathname, Object.fromEntries(new URL(sizeClaim.u).searchParams)], ['GET', '/wefeed-h5-bff/web/subject/download', {subjectId: '77', se: '1', ep: '4'}]);
  assert.match(traced1.said.find(line => line.startsWith('sizes')), /^sizes 1 of 1 from proteus \d+ ms$/);
  assert.ok(calls.slice(from).some(c => c.u.pathname.endsWith('/play-info')) && !calls.slice(from).some(c => c.u.host === 'h5.aoneroom.com'), 'the website only ever through Proteus');
  // Kept, for everyone: the plain link has the size too, and asks no one for it.
  from = calls.length;
  traced1 = await traced('/stream/series/tt3000001:1:4.json');
  assert.equal(traced1.got.streams[0].behaviorHints.videoSize, 77004);
  assert.ok(traced1.said.some(line => /^sizes 1 of 1 from memory \d+ ms$/.test(line)));
  assert.equal(toProteus(from).length, 0);
  // A film already has its size from the TV app: the website isn't asked.
  from = calls.length;
  got = await get('/stream/movie/tt3000002.json', PROTEUS);
  assert.equal(got.streams[0].behaviorHints.videoSize, 1980007568);
  assert.equal(toProteus(from).length, 0);
  // Every version is its own title: each asked with its own slug, each file sized from its own title's list only.
  mode = 'dub'; from = calls.length;
  got = await get('/stream/series/tt3000003:1:1.json', PROTEUS);
  assert.deepEqual(got.streams.map(s => [s.url.split('/').pop().split('?')[0], s.behaviorHints.videoSize]), [['88-1x1.mp4', 88001], ['77-1x1.mp4', 77001], ['99-1x1.mp4', 99001]]);
  assert.deepEqual(websiteAsks(from).map(c => new URL(claimOf(c).h.referer).pathname).sort(), ['88', '77', '99'].map(id => `/movies/x-${webSlug(id)}`).sort());
  // Slow (the computer asleep): the answer goes out without sizes, a grace after the files; the ask carries on and is kept.
  mode = 'ok'; website = 'slow';
  const sizeWaits = [], sizeStarted = Date.now();
  traced1 = await traced('/stream/series/tt3000004:1:5.json', PROTEUS, sizeWaits);
  assert.equal(traced1.got.streams[0].behaviorHints.videoSize, undefined);
  assert.ok(Date.now() - sizeStarted < 700, 'the answer waits at most the grace for sizes');
  assert.ok(traced1.said.some(line => /^sizes late \d+ ms$/.test(line)));
  await Promise.all(sizeWaits);
  from = calls.length;
  got = await get('/stream/series/tt3000004:1:5.json');
  assert.equal(got.streams[0].behaviorHints.videoSize, 77005, 'the late sizes are kept for the next ask');
  assert.equal(toProteus(from).length, 0);
  // The website refusing (as it refuses Cloudflare): no size, and kept as none, so it isn't asked again for a while.
  website = 'region';
  traced1 = await traced('/stream/series/tt3000005:1:6.json', PROTEUS);
  assert.equal(traced1.got.streams[0].behaviorHints.videoSize, undefined);
  assert.ok(traced1.said.some(line => /^sizes 0 of 1 from proteus \d+ ms website 403 code 403$/.test(line)));
  traced1 = await traced('/stream/series/tt3000005:1:6.json');
  assert.ok(traced1.said.some(line => /^sizes 0 of 1 from memory/.test(line)));
  // Proteus down: no size, nothing kept, asked again next time; the answer is as without Proteus.
  website = 'ok'; proteus = 'down';
  traced1 = await traced('/stream/series/tt3000006:1:7.json', PROTEUS);
  assert.deepEqual([traced1.got.streams.length, traced1.got.streams[0].behaviorHints.videoSize], [1, undefined]);
  assert.ok(traced1.said.some(line => /^sizes failed Proteus did not answer \d+ ms$/.test(line)));
  traced1 = await traced('/stream/series/tt3000006:1:7.json');
  assert.ok(!traced1.said.some(line => line.startsWith('sizes')), 'nothing kept for a Proteus that did not answer');
  // Two asks of one episode at once share one ask of the website.
  proteus = 'found'; from = calls.length;
  await logged(() => Promise.all([get('/stream/series/tt3000007:1:8.json', PROTEUS), get('/stream/series/tt3000007:1:8.json', PROTEUS)]));
  assert.equal(websiteAsks(from).length, 1);
} finally {
  globalThis.fetch = realFetch;
}
console.log('ok');
