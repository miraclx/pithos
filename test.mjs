// Offline tests: no network. npm test
import assert from 'node:assert/strict';
import {createHash, createHmac} from 'node:crypto';
import worker, {browseAsks, dubOf, languageOf, hmacMd5B64, yearList, isStandIn, md5Hex, pickCandidate, streamsFor, streamsOf, tvSignature} from './src/index.js';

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
assert.deepEqual([dubbed[0].title, dubbed[0].behaviorHints.filename], ['1080p · MP4 · H264 · English', 'Attack on Titan S01E01 English 1080p H264.mp4'], 'a dub says its language');
assert.deepEqual([dubOf('Elf'), dubOf('Jagun Jagun 2 (War of Warriors)'), dubOf('Squid Game [Hindi]'), dubOf('Lucifer [French dub]'), dubOf('Attack on Titan [English sub]'), dubOf('Kurumi-chan [Full episode]')], ['', '', 'Hindi', 'French', '', ''], 'only a dub into a language is a dub');
assert.deepEqual([yearList(2016), yearList(2026), yearList(1975), yearList(null)], ['2010s', '2026', 'Other', null]);
const asks = browseAsks({year: '2016', country: 'United States', genres: ['Crime', 'Drama', 'Fantasy', 'Mystery']}, false);
assert.equal(asks.length, 12, '3 genres, 4 pages each');
assert.deepEqual(asks[0], {channelId: 2, sort: 'Latest', perPage: 50, year: '2010s', country: 'United States', genre: 'Crime', page: 1});

// End to end against a mock MovieBox.
const realFetch = globalThis.fetch, calls = [];
let mode = 'ok';
const kept = new Map();
globalThis.caches = {default: {match: async (key) => kept.has(key) ? new Response(kept.get(key)) : undefined, put: async (key, res) => {kept.set(key, await res.text());}}};
globalThis.fetch = async (url, init = {}) => {
  const href = String(url), u = new URL(href);
  calls.push({u, headers: new Headers(init.headers)});
  const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'content-type': 'application/json'}});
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
const get = async (path) => (await worker.fetch(new Request(`https://pithos.test${path}`))).json();
try {
  const manifest = await get('/manifest.json');
  assert.deepEqual([manifest.resources, manifest.types, manifest.idPrefixes], [['stream'], ['movie', 'series'], ['tt']]);
  assert.equal(manifest.behaviorHints, undefined, 'nothing to configure');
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
  assert.deepEqual(got.streams.map(s => [s.url, s.behaviorHints.filename]), [['https://cdn.test/88-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 Japanese 1080p H264.mp4'], ['https://cdn.test/77-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 English 1080p H264.mp4'], ['https://cdn.test/99-1x2.mp4?sign=a&t=1', 'Mock Show S01E02 Hindi 1080p H264.mp4']], 'every audio version, the original first; a subtitled one is not served twice');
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
  // A 1.x install link (/c/<token>/...) is not answered: a setup moves to the plain link.
  assert.equal((await worker.fetch(new Request('https://pithos.test/c/old-token_1/manifest.json'))).status, 404);
} finally {
  globalThis.fetch = realFetch;
}
console.log('ok');
