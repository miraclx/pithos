import assert from 'node:assert/strict';
import {createHash, createHmac} from 'node:crypto';
import worker, {md5Hex, hmacMd5B64, pickCandidate, streamsFromPlay} from './src/index.js';

assert.equal(md5Hex('abc'), createHash('md5').update('abc').digest('hex'));
assert.equal(md5Hex(''), 'd41d8cd98f00b204e9800998ecf8427e');
const key = Buffer.from('76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O', 'base64');
assert.equal(hmacMd5B64(key, 'hello'), createHmac('md5', key).update('hello').digest('base64'));

const items = [
  {subjectType: 1, title: 'Jagun Jagun', releaseDate: '2023-08-25', subjectId: '1', detailUrl: 'https://movie-box.co/detail/jagun-jagun-abc123'},
  {subjectType: 1, title: 'Jagun Jagun 2', releaseDate: '2026-12-04', subjectId: '2', detailUrl: 'https://movie-box.co/detail/jagun-jagun-2-def456'},
];
assert.equal(pickCandidate(items, 'Jagun Jagun 2 (War of Warriors)', '2026', true).subjectId, '2');
assert.equal(pickCandidate(items, 'Jagun Jagun', '2023', true).subjectId, '1');
assert.equal(pickCandidate(items, 'Elf', '2003', true), null);
assert.equal(pickCandidate([{subjectType: 1, title: 'Jagun Jagun 2', detailUrl: 'x'}], 'Jagun Jagun', '2023', true), null, 'a number conflict is another work');

const streams = streamsFromPlay({
  streams: [
    {url: 'https://cdn.test/a.mp4', resolutions: '1080', format: 'MP4', size: '2384185439', duration: 9716, codecName: 'h264'},
    {url: 'https://cdn.test/a.mp4?other', resolutions: '1080', format: 'MP4', size: '2384185439', duration: 9716},
    {url: 'https://cdn.test/b.mp4', resolutions: '720', format: 'MP4', size: '500000000', duration: 9716, signCookie: 'x=1'},
    {url: 'https://cdn.test/vip.mp4', resolutions: '2160', vipLocked: true},
    {url: 'https://cdn.test/stub.mp4', resolutions: '480', duration: 23},
  ],
});
assert.equal(streams.length, 2);
assert.equal(streams[0].title, '1080p · MP4 · H264 · 2.22 GB');
assert.equal(streams[0].url, 'https://cdn.test/a.mp4');
assert.deepEqual(streams[0].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/'});
assert.deepEqual(streams[1].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/', Cookie: 'x=1'});

// Mock MovieBox end to end: manifest, stream call, headers, and required Referer.
const realFetch = globalThis.fetch, calls = [];
globalThis.fetch = async (url, init = {}) => {
  const href = String(url), headers = new Headers(init.headers);
  calls.push({href, method: init.method ?? 'GET', headers, body: init.body});
  const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
  if (href.includes('/meta/movie/tt99999999.json')) return json({meta: {name: 'Mock Film', releaseInfo: '2026'}});
  if (href.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-1'})});
  if (href.includes('/subject-api/search/v2')) return json({data: {results: [{subjects: [{subjectType: 1, title: 'Mock Film', releaseDate: '2026-02-01', subjectId: '42', detailUrl: 'https://movie-box.co/detail/mock-film-abc123'}]}]}});
  if (href.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
  if (href.includes('/detail?detailPath=mock-film-abc123')) return json({data: {subject: {subjectId: '42', title: 'Mock Film'}}}, {'x-user': JSON.stringify({token: 'tok-2'})});
  if (href.includes('/subject/play')) return json({data: {streams: [{url: 'https://cdn.test/mock.mp4', resolutions: '1080', format: 'MP4', size: '1000000000', duration: 6000, codecName: 'h264'}]}});
  throw new Error('unexpected fetch ' + href);
};
try {
  let res = await worker.fetch(new Request('https://pithos.test/manifest.json'));
  assert.equal(res.status, 200);
  const manifest = await res.json();
  assert.equal(manifest.name, 'Pithos');
  assert.deepEqual(manifest.resources, ['stream']);
  res = await worker.fetch(new Request('https://pithos.test/stream/movie/tt99999999.json'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.streams.length, 1);
  assert.equal(body.streams[0].url, 'https://cdn.test/mock.mp4');
  assert.deepEqual(body.streams[0].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/'});
  const search = calls.find(call => call.href.includes('/subject-api/search/v2'));
  assert.equal(search.headers.get('authorization'), 'Bearer tok-1');
  assert.match(search.headers.get('x-tr-signature'), /^\d+\|2\|[A-Za-z0-9+/]+=*$/);
  assert.ok(search.body.toLowerCase().includes('mock film'));
  const play = calls.find(call => call.href.includes('/subject/play'));
  assert.equal(play.headers.get('authorization'), 'Bearer tok-2');
  assert.ok(play.headers.get('referer').startsWith('https://moviebox.ph/spa/videoPlayPage/movies/mock-film-abc123'));
  assert.ok(play.href.includes('se=0&ep=0'));
  res = await worker.fetch(new Request('https://pithos.test/stream/movie/not-an-id.json'));
  assert.deepEqual(await res.json(), {streams: []});
  res = await worker.fetch(new Request('https://pithos.test/healthz'));
  assert.equal(await res.text(), 'ok');
} finally {globalThis.fetch = realFetch;}
console.log('pithos tests passed');
