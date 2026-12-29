import assert from 'node:assert/strict';
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
import {createHash, createHmac} from 'node:crypto';
import worker, {cleanConfig, cleanRelayUrl, configContext, folderOf, hmacMd5B64, md5Hex, openConfig, pickCandidate, sealConfig, signCapability, streamsFor, streamsFromPlay} from './src/index.js';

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
assert.equal(pickCandidate([{subjectType: 1, title: 'Elf', releaseDate: '2003-11-07', subjectId: '5818215316253462312', detailUrl: ''}], 'Elf', '2003', true)?.subjectId, '5818215316253462312', 'a result without detailUrl still plays by its subjectId');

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
assert.deepEqual(streams[0].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/', 'User-Agent': BROWSER});
assert.equal(streams[0].behaviorHints.videoSize, 2384185439);
assert.deepEqual(streams[1].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/', 'User-Agent': BROWSER, Cookie: 'x=1'});
assert.equal(streams[0].behaviorHints.notWebReady, true, 'Stremio applies proxyHeaders only to notWebReady streams');

// Mock MovieBox end to end: manifest, stream call, headers, and required Referer.
const realFetch = globalThis.fetch, calls = [];
globalThis.fetch = async (url, init = {}) => {
  const href = String(url), headers = new Headers(init.headers);
  calls.push({href, method: init.method ?? 'GET', headers, body: init.body});
  const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
  if (href.includes('/meta/movie/tt99999999.json')) return json({meta: {name: 'Mock Film', releaseInfo: '2026'}});
  if (href.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-1'})});
  if (href.includes('/subject-api/search/v2')) return json({data: {results: [{subjects: [{subjectType: 1, title: 'Mock Film', releaseDate: '2026-02-01', subjectId: '5818215316253462312', detailUrl: '', playUrl: {playUrl: '', urlType: 'PLAY_URL_WEB'}}]}]}});
  if (href.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
  if (href.includes('/subject/play')) return json({data: {streams: [{url: 'https://cdn.test/mock.mp4', resolutions: '1080', format: 'MP4', size: '1000000000', duration: 6000, codecName: 'h264'}]}});
  throw new Error('unexpected fetch ' + href);
};
const testEnv = {CONFIG_KEY: 'test-key'}, directToken = await sealConfig(testEnv, {videoMode: 'direct'});
try {
  let res = await worker.fetch(new Request(`https://pithos.test/c/${directToken}/manifest.json`), testEnv);
  assert.equal(res.status, 200);
  const manifest = await res.json();
  assert.equal(manifest.name, 'Pithos');
  assert.deepEqual(manifest.behaviorHints, {configurable: true, configurationRequired: false});
  assert.deepEqual(manifest.resources, ['stream']);
  assert.deepEqual(manifest.types, ['movie', 'series']);
  assert.deepEqual(manifest.idPrefixes, ['tt']);
  assert.deepEqual(manifest.catalogs, []);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  res = await worker.fetch(new Request(`https://pithos.test/c/${directToken}/stream/movie/tt99999999.json`), testEnv);
  assert.equal(res.status, 200);
  const timing = res.headers.get('server-timing') ?? '';
  for (const stage of ['cache;', 'cinemeta;', 'token;', 'search;', 'domain;', 'play;', 'sign;', 'total;']) assert.ok(timing.includes(stage), `${stage} in ${timing}`);
  const body = await res.json();
  assert.equal(body.streams.length, 1);
  assert.equal(body.streams[0].url, 'https://cdn.test/mock.mp4');
  assert.deepEqual(body.streams[0].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/', 'User-Agent': BROWSER});
  const search = calls.find(call => call.href.includes('/subject-api/search/v2'));
  assert.equal(search.headers.get('authorization'), 'Bearer tok-1');
  assert.match(search.headers.get('x-tr-signature'), /^\d+\|2\|[A-Za-z0-9+/]+=*$/);
  assert.ok(search.body.toLowerCase().includes('mock film'));
  const play = calls.find(call => call.href.includes('/subject/play'));
  assert.equal(play.headers.get('authorization'), 'Bearer tok-1');
  // The search no longer names the page; its slug is the subjectId in base 62, lowest digit first (checked live: elf-4eQykofuNV6).
  assert.ok(play.headers.get('referer').startsWith('https://moviebox.ph/spa/videoPlayPage/movies/4eQykofuNV6?id=5818215316253462312'));
  assert.ok(play.href.includes('subjectId=5818215316253462312&se=0&ep=0&detailPath=4eQykofuNV6'));
  assert.equal(play.headers.get('x-fetc-url'), 'h5sec\u00a0', 'the header MovieBox’s site sends, ending in a no-break space');
  assert.ok(!calls.some(call => call.href.includes('/detail?')), 'no /detail call between search and play');
  res = await worker.fetch(new Request(`https://pithos.test/c/${directToken}/stream/movie/not-an-id.json`), testEnv);
  assert.deepEqual(await res.json(), {streams: []});
  res = await worker.fetch(new Request('https://pithos.test/healthz'));
  assert.equal(await res.text(), 'ok');
  res = await worker.fetch(new Request('https://pithos.test/manifest.json'), testEnv);
  assert.deepEqual((await res.json()).behaviorHints, {configurable: true, configurationRequired: true}, 'the shared manifest only asks for setup');
  res = await worker.fetch(new Request('https://pithos.test/'), testEnv);
  assert.deepEqual([res.status, res.headers.get('location')], [302, '/configure']);
  assert.equal((await worker.fetch(new Request('https://pithos.test/stream/movie/tt99999999.json'), testEnv)).status, 404, 'no shared env stream');
} finally {globalThis.fetch = realFetch;}

// A dead title with no matching search result is remembered too, so the next lookup answers from cache instead of searching again.
{
  let searches = 0;
  globalThis.fetch = async (url) => {
    const href = String(url);
    const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
    if (href.includes('/meta/movie/tt77777777.json')) return json({meta: {name: 'Missing Film', releaseInfo: '2026'}});
    if (href.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-empty'})});
    if (href.includes('/subject-api/search/v2')) {searches++; return json({data: {results: []}});}
    if (href.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
    throw new Error('unexpected fetch ' + href);
  };
  const env = {CONFIG_KEY: 'empty-key'}, tok = await sealConfig(env, {videoMode: 'direct'});
  try {
    let res = await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt77777777.json`), env);
    assert.deepEqual(await res.json(), {streams: []});
    assert.match(res.headers.get('server-timing') ?? '', /cache;dur=0;desc=miss/);
    res = await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt77777777.json`), env);
    assert.deepEqual(await res.json(), {streams: []});
    assert.match(res.headers.get('server-timing') ?? '', /cache;dur=0;desc=hit/);
    assert.equal(searches, 1);
  } finally {globalThis.fetch = realFetch;}
}

// Proteus's capability vectors (its vectors/capability.json), signed with a secret Proteus accepts (32 bytes or more),
// then encrypted stateless configuration.
const VECTORS = [
  {
    secret: 'example-secret-for-the-proteus-test-vectors',
    payload: '{"u":"https://example.com/clip.mp4","m":"GET","exp":4102444800}',
    capability: 'eyJ1IjoiaHR0cHM6Ly9leGFtcGxlLmNvbS9jbGlwLm1wNCIsIm0iOiJHRVQiLCJleHAiOjQxMDI0NDQ4MDB9.bwn2E4rex6j878V4IuLLDE4SP63fMBK7PJVM0USTA5Q',
  },
  {
    secret: 'example-secret-for-the-proteus-test-vectors',
    body: '{"query":"example"}',
    payload: '{"u":"https://example.com/search","m":"POST","b":"OOdiz61jGTMitUdLwsbt-4vrK6E5H3lpUfmiVbnRZZ0","exp":4102444800}',
    capability: 'eyJ1IjoiaHR0cHM6Ly9leGFtcGxlLmNvbS9zZWFyY2giLCJtIjoiUE9TVCIsImIiOiJPT2RpejYxakdUTWl0VWRMd3NidC00dnJLNkU1SDNscFVmbWlWYm5SWlowIiwiZXhwIjo0MTAyNDQ0ODAwfQ.fy_5mhijV3K7aVB2pw1Lf_k1FonMN-8dJFFOWK8NpiQ',
  },
  {
    secret: 'example-secret-for-the-proteus-test-vectors',
    payload: '{"u":"https://example.com/live/master.m3u8","r":"hls","exp":4102444800}',
    capability: 'eyJ1IjoiaHR0cHM6Ly9leGFtcGxlLmNvbS9saXZlL21hc3Rlci5tM3U4IiwiciI6ImhscyIsImV4cCI6NDEwMjQ0NDgwMH0.afAy2SCCuzXpmyCkTlu9akOF8odEFF_JDoY5djEQKO0',
  },
];
for (const vector of VECTORS) {
  assert.ok(Buffer.byteLength(vector.secret) >= 32, 'Proteus refuses a secret under 32 bytes');
  assert.equal(await signCapability(vector.secret, JSON.parse(vector.payload)), vector.capability);
  if (vector.body) assert.equal(JSON.parse(vector.payload).b, createHash('sha256').update(vector.body).digest('base64url'));
}
const configEnv = {CONFIG_KEY: 'test config key, long enough'}, config = {relayUrl: 'https://proteus.test', relaySecret: 'relay-secret', videoMode: 'relay'};
const token = await sealConfig(configEnv, config);
assert.match(token, /^[A-Za-z0-9_-]+$/); assert.ok(!token.includes('relay-secret'));
assert.deepEqual(await openConfig(configEnv, token), config);
assert.equal(await openConfig({CONFIG_KEY: 'another key'}, token), null);
assert.equal(await openConfig(configEnv, token.slice(0, -2) + 'AA'), null);
assert.equal(await openConfig(configEnv, 'bad'), null);
await assert.rejects(sealConfig(configEnv, {videoMode: 'relay'}));
assert.equal(cleanConfig({videoMode: 'direct'}, {requireRelay: true}), null, 'a Worker-made link needs a Proteus');
assert.equal(cleanRelayUrl('http://127.0.0.1:8787'), null);
assert.equal(cleanRelayUrl('https://192.168.1.5'), null);
assert.equal(cleanRelayUrl('https://localhost:8787'), null);
assert.equal(cleanRelayUrl('http://127.0.0.1:8787', {allowLocal: true}), 'http://127.0.0.1:8787');
assert.equal(cleanRelayUrl('https://relay.example/base/'), 'https://relay.example/base');
assert.deepEqual(cleanConfig({relayUrl: 'https://relay.example', relaySecret: 's', videoMode: 'direct'}), {videoMode: 'direct', relayUrl: 'https://relay.example', relaySecret: 's'});
assert.equal(cleanConfig({relayUrl: 'https://relay.example', videoMode: 'direct'}), null);

// Configure flow, encrypted path, relayed lookup, direct and relayed video, and env fallback.
{
  const mockCalls = [], relayed = [];
  let configuredToken = '';
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url), method = (init.method ?? 'GET').toUpperCase();
    mockCalls.push({href, method});
    const reply = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
    const target = (at, headers, body) => {
      if (at.includes('/meta/movie/tt99999999.json')) return reply({meta: {name: 'Mock Film', releaseInfo: '2026'}});
      if (at.includes('apig.inmoviebox.com')) return reply({}, {'x-user': JSON.stringify({token: 'tok-1'})});
      if (at.includes('/subject-api/search/v2')) return reply({data: {results: [{subjects: [{subjectType: 1, title: 'Mock Film', releaseDate: '2026-02-01', subjectId: '5818215316253462312', detailUrl: '', playUrl: {playUrl: '', urlType: 'PLAY_URL_WEB'}}]}]}});
      if (at.includes('/media-player/get-domain')) return reply({data: 'https://moviebox.ph'});
      if (at.includes('/subject/play')) return reply({data: {streams: [{url: 'https://cdn.test/mock.mp4', resolutions: '1080', format: 'MP4', size: '1000000000', duration: 6000, codecName: 'h264'}]}});
      throw new Error('unexpected target fetch ' + at);
    };
    if (href === 'https://proteus.test/healthz') return new Response('ok');
    if (href.startsWith('https://proteus.test/s/')) {
      const cap = href.slice('https://proteus.test/s/'.length), [body, signature] = cap.split('.');
      if (createHmac('sha256', 'relay-secret').update(body).digest('base64url') !== signature) return new Response('bad signature', {status: 403});
      const claim = JSON.parse(Buffer.from(body, 'base64url').toString());
      assert.equal(claim.m, method);
      // Proteus refuses a body whose SHA-256 differs from the signed b.
      if (claim.b !== undefined && claim.b !== createHash('sha256').update(init.body ?? '').digest('base64url')) return new Response('body mismatch', {status: 403});
      if (claim.h?.authorization) relayed.push({claim, headers: claim.h, body: init.body});
      return target(claim.u, claim.h ?? {}, init.body);
    }
    if (href.startsWith('https://pithos.test/')) throw new Error('local request went through fetch: ' + href);
    return target(href, init.headers, init.body);
  };
  try {
    let res = await worker.fetch(new Request('https://pithos.test/configure'), configEnv);
    assert.equal(res.status, 200); let html = await res.text();
    assert.ok(html.includes('Your Proteus') && html.includes('name="relayUrl"') && html.includes('id="test-relay"'));
    const check = async (body) => {const got = await worker.fetch(new Request('https://pithos.test/configure/test', {method: 'POST', body: JSON.stringify(body)}), configEnv); return [got.status, await got.json()];};
    let [status, said] = await check({relayUrl: 'https://proteus.test'});
    assert.equal(status, 200); assert.match(said.message, /Add its secret/);
    [status, said] = await check({relayUrl: 'https://proteus.test', relaySecret: 'relay-secret'});
    assert.equal(status, 200); assert.match(said.message, /reached MovieBox/);
    [status, said] = await check({relayUrl: 'https://proteus.test', relaySecret: 'wrong-secret'});
    assert.equal(status, 400); assert.match(said.error, /turned this secret away/);
    res = await worker.fetch(new Request('https://pithos.test/configure/test', {method: 'POST', body: JSON.stringify({relayUrl: 'https://127.0.0.1'})}), configEnv);
    assert.equal(res.status, 400);
    res = await worker.fetch(new Request('https://pithos.test/configure', {method: 'POST', body: new URLSearchParams({relayUrl: 'https://proteus.test', relaySecret: 'relay-secret', videoMode: 'relay'})}), configEnv);
    assert.equal(res.status, 200); html = await res.text();
    const found = /https:\/\/pithos\.test\/c\/([A-Za-z0-9_-]+)\/manifest\.json/.exec(html); assert.ok(found, 'install link shown');
    configuredToken = found[1];
    res = await worker.fetch(new Request(`https://pithos.test/c/${configuredToken}/manifest.json`), configEnv);
    assert.equal(res.status, 200); const manifest = await res.json(); assert.equal(manifest.name, 'Pithos'); assert.equal(manifest.behaviorHints.configurationRequired, false);
    res = await worker.fetch(new Request(`https://pithos.test/c/${configuredToken}/stream/movie/tt99999999.json`), configEnv);
    assert.equal(res.status, 200); let streams = (await res.json()).streams; assert.equal(streams.length, 1);
    assert.ok(streams[0].url.startsWith('https://proteus.test/s/'), 'video relayed when videoMode is relay');
    assert.deepEqual(streams[0].behaviorHints, {videoSize: 1000000000});
    const videoClaim = JSON.parse(Buffer.from(streams[0].url.split('/s/')[1].split('.')[0], 'base64url').toString());
    assert.equal(videoClaim.u, 'https://cdn.test/mock.mp4'); assert.deepEqual(videoClaim.m, ['GET', 'HEAD']); assert.equal(videoClaim.h.Referer, 'https://moviebox01.com/');
    assert.match(videoClaim.h['User-Agent'], /^Mozilla\/5\.0 /);
    assert.ok(streams[0].url.includes('.'));
    assert.ok(relayed.some(one => one.claim.u.includes('/subject-api/search/v2') && one.headers.authorization === 'Bearer tok-1'));
    const searchClaim = relayed.find(one => one.claim.m === 'POST');
    assert.equal(searchClaim.claim.b, createHash('sha256').update(searchClaim.body).digest('base64url'), 'a POST lookup signs its body');
    assert.ok(relayed.filter(one => one.claim.m === 'GET').every(one => one.claim.b === undefined), 'a GET lookup has no body to sign');
    assert.ok(relayed.some(one => one.claim.u.includes('/subject/play') && one.headers.authorization === 'Bearer tok-1' && one.headers.referer.startsWith('https://moviebox.ph/spa/videoPlayPage/') && one.headers['x-fetc-url'] === 'h5sec\u00a0'));
    assert.ok(!mockCalls.some(one => one.href.startsWith('https://apig.inmoviebox.com') || one.href.includes('/subject/play')), 'lookup never goes direct with a relay');
    // Direct video with relayed lookup: headers hint stays, lookup still uses the relay; the same token works after changing mode only through a new token.
    const directToken = await sealConfig(configEnv, {...config, videoMode: 'direct'});
    res = await worker.fetch(new Request(`https://pithos.test/c/${directToken}/stream/movie/tt99999999.json`), configEnv);
    streams = (await res.json()).streams;
    assert.equal(streams[0].url, 'https://cdn.test/mock.mp4');
    assert.deepEqual(streams[0].behaviorHints.proxyHeaders.request, {Referer: 'https://moviebox01.com/', 'User-Agent': BROWSER});
    assert.equal(relayed.filter(one => one.claim.u.includes('/subject/play')).length, 2, 'lookup still relayed in direct video mode');
    // Bad tokens and missing config key.
    assert.equal((await worker.fetch(new Request('https://pithos.test/c/not-a-token/manifest.json'), configEnv)).status, 404);
    assert.equal((await worker.fetch(new Request('https://pithos.test/c/not-a-token/stream/movie/tt99999999.json'), configEnv)).status, 404);
    assert.equal((await worker.fetch(new Request('https://pithos.test/configure', {method: 'POST', body: new URLSearchParams({videoMode: 'direct'})}), {})).status, 500);
    // The install page no longer has an Open manifest button or any plain-env wording, and its copy button finds itself.
    assert.ok(!html.includes('Open manifest') && !html.includes('Plain <a href="/manifest.json">'));
    assert.ok(html.includes("getElementById('copy-link')") && !html.includes('= this'));
    // Stremio's Configure button: the form comes back filled in, without the secret, and a blank secret keeps the old one.
    res = await worker.fetch(new Request(`https://pithos.test/c/${configuredToken}/configure`), configEnv);
    html = await res.text();
    assert.ok(html.includes('value="https://proteus.test"') && html.includes(`name="keep" value="${configuredToken}"`));
    assert.ok(!html.includes('value="relay-secret'), 'the secret never reaches the page');
    [status, said] = await check({relayUrl: 'https://proteus.test', keep: configuredToken});
    assert.match(said.message, /reached MovieBox/, 'the check uses the kept secret');
    res = await worker.fetch(new Request('https://pithos.test/configure', {method: 'POST', body: new URLSearchParams({relayUrl: 'https://proteus.test', relaySecret: '', videoMode: 'direct', keep: configuredToken})}), configEnv);
    const kept = /\/c\/([A-Za-z0-9_-]+)\/manifest\.json/.exec(await res.text());
    assert.deepEqual(await openConfig(configEnv, kept[1]), {...config, videoMode: 'direct'});
    res = await worker.fetch(new Request('https://pithos.test/configure', {method: 'POST', body: new URLSearchParams({relayUrl: 'https://other.test', relaySecret: '', videoMode: 'relay', keep: configuredToken})}), configEnv);
    assert.equal(res.status, 400, 'a kept secret never moves to another Proteus');
    // With no per-person token, deployment env relay values are ignored: there is no shared manifest or stream.
    const env = {CONFIG_KEY: 'key', RELAY_URL: 'https://proteus.test', RELAY_SECRET: 'relay-secret', PITHOS_VIDEO: 'direct'};
    res = await worker.fetch(new Request('https://pithos.test/manifest.json'), env);
    const shared = await res.text();
    assert.ok(!shared.includes('proteus.test') && JSON.parse(shared).behaviorHints.configurationRequired);
    assert.equal((await worker.fetch(new Request('https://pithos.test/stream/movie/tt99999999.json'), env)).status, 404);
  } finally {globalThis.fetch = realFetch;}
}

// A search that fails on every host is not remembered as an empty answer: the next request asks MovieBox again.
{
  let failing = true, searches = 0;
  globalThis.fetch = async (url) => {
    const href = String(url);
    const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
    if (href.includes('/meta/movie/tt66666666.json')) return json({meta: {name: 'Flaky Film', releaseInfo: '2026'}});
    if (href.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-flaky'})});
    if (href.includes('/subject-api/search/v2')) {searches++; return failing ? new Response('busy', {status: 503}) : json({data: {results: [{subjects: [{subjectType: 1, title: 'Flaky Film', releaseDate: '2026-01-01', subjectId: '7', detailUrl: ''}]}]}});}
    if (href.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
    if (href.includes('/subject/play')) return json({data: {streams: [{url: 'https://cdn.test/flaky.mp4', resolutions: '720', size: '1000', duration: 6000}]}});
    throw new Error('unexpected fetch ' + href);
  };
  const env = {CONFIG_KEY: 'flaky-key'}, tok = await sealConfig(env, {videoMode: 'direct'});
  try {
    let res = await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt66666666.json`), env);
    const [trouble, ...rest] = (await res.json()).streams;
    assert.equal(rest.length, 0); assert.match(trouble.title, /MovieBox isn’t answering/);
    assert.equal(trouble.url, undefined); assert.equal(trouble.externalUrl, `https://pithos.test/c/${tok}/configure`);
    assert.ok(searches > 1, 'every host was tried');
    failing = false;
    res = await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt66666666.json`), env);
    assert.match(res.headers.get('server-timing') ?? '', /desc=miss/);
    assert.equal((await res.json()).streams[0].url, 'https://cdn.test/flaky.mp4');
  } finally {globalThis.fetch = realFetch;}
}

// When the lookup fails, one stream says why and what to do: Proteus down, secret refused, MovieBox down, out of time.
{
  const realNow = Date.now, env = {CONFIG_KEY: 'trouble-key'};
  let mode = 'down', jump = 0, signed = 0, probeMs = 0;
  // Each AbortSignal.timeout's length, so a test can read the one the health probe got.
  const realTimeout = AbortSignal.timeout, lengths = [];
  AbortSignal.timeout = (ms) => {lengths.push(ms); return realTimeout.call(AbortSignal, ms);};
  const after = (ms, signal, value) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(value), ms);
    signal?.addEventListener('abort', () => {clearTimeout(timer); reject(signal.reason);});
  });
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href.includes('/meta/movie/tt55555555.json')) return new Response(JSON.stringify({meta: {name: 'Some Film', releaseInfo: '2026'}}));
    if (href.startsWith('https://home.test/')) {
      if (mode === 'down') throw new TypeError('fetch failed');
      if (href === 'https://home.test/healthz') {
        probeMs = lengths.at(-1);
        // A Proteus whose tunnel is slow (healthz took up to 4.1 s on 29 Dec 2026), or one that never answers.
        if (mode === 'tunnel') return after(3000, init.signal, new Response('ok'));
        if (mode === 'hung') return after(60000, init.signal, new Response('ok'));
        if (mode === 'refused' || mode === 'gateway') throw new TypeError('fetch failed');
        return new Response('ok');
      }
      // No call reaches Proteus: the tunnel drops it. 'hung' also spends the lookups' whole budget.
      if (mode === 'tunnel') throw new TypeError('fetch failed');
      if (mode === 'hung') {jump += 13000; throw new TypeError('fetch failed');}
      // A gateway in front of a stopped Proteus answers with its own error page.
      if (mode === 'gateway') return new Response('<html>Bad gateway</html>', {status: 502, headers: {'content-type': 'text/html'}});
      const [body, sig] = href.slice('https://home.test/s/'.length).split('.');
      // The TV app's visitor login goes out beside the search; count the MovieBox phone-app lookups the budget cuts.
      if (!JSON.parse(Buffer.from(body, 'base64url').toString()).u.startsWith('https://tv.aoneroom.com')) signed++;
      if (createHmac('sha256', 'home-secret').update(body).digest('base64url') !== sig) return new Response('bad signature', {status: 403});
      if (mode === 'moviebox') return new Response('target unreachable', {status: 502});
      // Proteus relays MovieBox's refusal.
      if (mode === 'refused') return new Response(JSON.stringify({code: 403, message: 'invalid request'}), {status: 403, headers: {'content-type': 'application/json'}});
      if (mode === 'old') {
        // Proteus 0.1.0 parses signed header values as visible ASCII only, so it refuses the gate header's no-break space.
        const claim = JSON.parse(Buffer.from(body, 'base64url').toString());
        if (Object.values(claim.h ?? {}).some(value => /[^\t\x20-\x7e]/.test(value))) return new Response('bad header', {status: 400});
        if (claim.u.includes('/subject-api/search/v2')) return new Response(JSON.stringify({data: {results: [{subjects: [{subjectType: 1, title: 'Some Film', releaseDate: '2026-01-01', subjectId: '9', detailUrl: ''}]}]}}));
        return new Response('{}', {headers: {'x-user': JSON.stringify({token: 'tok-old'})}});
      }
      if (mode === 'slow') {jump += 20000; return new Response('busy', {status: 503});}
    }
    throw new Error('unexpected fetch ' + href);
  };
  Date.now = () => realNow() + jump;
  const troubleFor = async (secret) => {
    const tok = await sealConfig(env, {relayUrl: 'https://home.test', relaySecret: secret, videoMode: 'relay'});
    const {streams} = await (await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt55555555.json`), env)).json();
    assert.equal(streams.length, 1); assert.equal(streams[0].url, undefined);
    assert.equal(streams[0].externalUrl, `https://pithos.test/c/${tok}/configure`, 'selecting it opens setup');
    return streams[0].title;
  };
  try {
    assert.match(await troubleFor('home-secret'), /can’t reach your Proteus/);
    mode = 'ok';
    assert.match(await troubleFor('wrong-secret'), /turned Pithos’s secret away/);
    mode = 'moviebox';
    assert.match(await troubleFor('home-secret'), /MovieBox isn’t answering/);
    mode = 'old';
    assert.match(await troubleFor('home-secret'), /Update Proteus/);
    const checked = await (await worker.fetch(new Request('https://pithos.test/configure/test', {method: 'POST', body: JSON.stringify({relayUrl: 'https://home.test', relaySecret: 'home-secret'})}), env)).json();
    assert.match(checked.error, /Update Proteus/, 'Check Proteus names an outdated Proteus');
    mode = 'slow'; signed = 0;
    assert.match(await troubleFor('home-secret'), /took too long/);
    assert.equal(signed, 1, 'the budget cuts the retries short');
    // Proteus answered a call, so it is up, even when its health probe then fails: what failed is MovieBox.
    mode = 'refused'; probeMs = 0;
    assert.match(await troubleFor('home-secret'), /MovieBox isn’t answering/);
    assert.equal(probeMs, 0, 'no probe once Proteus has answered');
    // A gateway's error page is not Proteus answering: the probe decides, and finds it down.
    mode = 'gateway';
    assert.match(await troubleFor('home-secret'), /can’t reach your Proteus/);
    // Nothing reached Proteus and its probe never answers.
    mode = 'hung';
    assert.match(await troubleFor('home-secret'), /can’t reach your Proteus/);
    assert.equal(probeMs, 2000, 'with the lookups’ budget spent, the probe still gets 2 s');
    // Nothing reached Proteus, but its healthz answers in 3 s: up, so MovieBox is named, not Proteus.
    mode = 'tunnel';
    assert.match(await troubleFor('home-secret'), /MovieBox isn’t answering/);
    assert.equal(probeMs, 5000, 'with time left, the probe gets up to 5 s, inside the 15 s answer');
  } finally {globalThis.fetch = realFetch; Date.now = realNow; AbortSignal.timeout = realTimeout;}
}

// Since 25 Dec 2026 the website's play answer holds only MovieBox's 23-second stand-in. Shapes recorded live that day
// (Elf on tv.aoneroom.com), with made-up URLs: several qualities name one file, and that CDN wants no Referer.
const STAND_IN_PLAY = {code: 0, message: 'ok', data: {hasResource: true, streams: [{format: 'MP4', id: '1', url: 'https://macdn.aoneroom.com/other/2026/10/10/80da52722ee7de7a4303290af6783424.mp4', resolutions: '1080,720,480', size: '824720', duration: 23, codecName: 'h264'}]}};
const TV_PLAY = {code: 0, message: 'ok', data: {title: 'Mock Film', streams: [], resources: [
  {url: 'https://tvcdn.test/convert-h264/low.mp4?sign=x&t=1', duration: 5803, resolution: '360p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '71'},
  {url: 'https://tvcdn.test/resource/main.mp4?sign=y&t=1', duration: 5803, resolution: '1080p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '73'},
  {url: 'https://tvcdn.test/resource/main.mp4?sign=y&t=1', duration: 5803, resolution: '480p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '72'},
]}};
// The TV app's first play-info, as it answered on 29 Dec 2026 (Elf; made-up URLs): each quality its own file.
const TV_PLAY_FIRST = {code: 0, message: 'ok', data: {title: 'Mock Film', streams: [], resources: [
  {url: 'https://tvcdn.test/bt/uhd.mp4?sign=d&t=1', duration: 5804, resolution: '2160p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '85'},
  {url: 'https://tvcdn.test/resource/fhd.mp4?sign=c&t=1', duration: 5803, resolution: '1080p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '84'},
  {url: 'https://tvcdn.test/resource/sd.mp4?sign=b&t=1', duration: 5803, resolution: '480p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '82'},
  {url: 'https://tvcdn.test/convert-h264/ld.mp4?sign=a&t=1', duration: 5803, resolution: '360p', codec: 'h264', linkType: 'OutsideUrl', se: 0, ep: 0, resourceId: '81'},
]}};
const TV_STAND_IN = {code: 0, message: 'ok', data: {resources: [{url: 'https://macdn.aoneroom.com/other/2026/10/10/80da52722ee7de7a4303290af6783424.mp4', duration: 23, resolution: '480p', codec: 'h264'}]}};
{
  let tvAnswer = TV_STAND_IN, tvFirst = 'fail', plays = 0;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url), headers = new Headers(init.headers);
    seen.push({href, method: init.method ?? 'GET', headers, body: init.body});
    const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
    if (href.includes('/meta/movie/tt44444444.json')) return json({meta: {name: 'Mock Film', releaseInfo: '2026'}});
    if (href.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-1'})});
    if (href.includes('/subject-api/search/v2')) return json({data: {results: [{subjects: [{subjectType: 1, title: 'Mock Film', releaseDate: '2026-02-01', subjectId: '5818215316253462312', detailUrl: ''}]}]}});
    if (href.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
    if (href.startsWith('https://tv.aoneroom.com/wefeed-tv-bff/user/visitor-login')) return json({code: 0, data: {token: 'tv-tok'}});
    if (href.startsWith('https://tv.aoneroom.com/wefeed-tv-bff/subject/play-info/v2')) return json(tvAnswer);
    if (href.startsWith('https://tv.aoneroom.com/wefeed-tv-bff/subject/play-info?')) {if (tvFirst === 'fail') throw new Error('no answer'); return json(tvFirst);}
    if (href.includes('/subject/play')) {plays++; return json(STAND_IN_PLAY);}
    throw new Error('unexpected fetch ' + href);
  };
  const env = {CONFIG_KEY: 'stand-in-key'}, tok = await sealConfig(env, {videoMode: 'direct'});
  const ask = async () => worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt44444444.json`), env);
  try {
    // Only stand-ins: one stream that says so and opens setup, and nothing remembered, so the next open asks again.
    let res = await ask(), streams = (await res.json()).streams;
    assert.equal(streams.length, 1); assert.equal(streams[0].url, undefined);
    assert.match(streams[0].title, /short stand-in clip instead of this title\. Try it again later/);
    assert.equal(streams[0].externalUrl, `https://pithos.test/c/${tok}/configure`);
    res = await ask(); await res.json();
    assert.match(res.headers.get('server-timing') ?? '', /desc=miss/, 'a stand-in answer is not cached');
    assert.equal(plays, 2);
    // The TV app's files play, one per file at its lowest label, without the Referer its CDN refuses.
    tvAnswer = TV_PLAY;
    res = await ask(); streams = (await res.json()).streams;
    assert.deepEqual(streams.map(stream => [stream.title, stream.url]), [['480p · MP4 · H264', 'https://tvcdn.test/resource/main.mp4?sign=y&t=1'], ['360p · MP4 · H264', 'https://tvcdn.test/convert-h264/low.mp4?sign=x&t=1']]);
    assert.deepEqual(streams[0].behaviorHints.proxyHeaders.request, {'User-Agent': BROWSER});
    assert.ok(!JSON.stringify(streams).includes('aoneroom.com/other/'), 'the stand-in never reaches the list');
    const tvCall = seen.find(call => call.href.includes('/wefeed-tv-bff/subject/play-info/v2'));
    assert.ok(tvCall.href.endsWith('?subjectId=5818215316253462312&se=0&ep=0'));
    assert.equal(tvCall.headers.get('authorization'), 'Bearer tv-tok');
    assert.equal(JSON.parse(tvCall.headers.get('x-client-info')).package_name, 'com.community.mbox.tv');
    assert.match(tvCall.headers.get('x-tr-signature'), /^\d+\|2\|[A-Za-z0-9+/]+=*$/);
    assert.equal(tvCall.headers.get('x-client-status'), null, 'the TV app sends no client status');
    const login = seen.find(call => call.href.includes('/visitor-login'));
    assert.deepEqual([login.method, login.body], ['POST', '{}']);
    // The TV app's first play-info (without /v2) comes first: a file of its own at each quality, up to 2160p.
    const clock = Date.now; let ahead = 0; Date.now = () => clock() + ahead;  // past the 5 minutes a title's list is kept
    tvFirst = TV_PLAY_FIRST; seen.length = 0; ahead += 6 * 60 * 1000;
    res = await ask(); streams = (await res.json()).streams;
    assert.deepEqual(streams.map(stream => stream.title), ['2160p · MP4 · H264', '1080p · MP4 · H264', '480p · MP4 · H264', '360p · MP4 · H264']);
    assert.ok(!seen.some(call => call.href.includes('/play-info/v2')), 'v2 is asked only when the first play-info has no real file');
    // A first play-info with stand-ins alone falls back to v2.
    tvFirst = TV_STAND_IN; ahead += 6 * 60 * 1000;
    res = await ask(); streams = (await res.json()).streams;
    assert.deepEqual(streams.map(stream => stream.title), ['480p · MP4 · H264', '360p · MP4 · H264']);
    tvFirst = 'fail'; Date.now = clock;
    // Through Proteus, the signed video link carries the browser User-Agent and no Referer.
    const relayEnv = {CONFIG_KEY: 'stand-in-key'}, relayTok = await sealConfig(relayEnv, {relayUrl: 'https://proteus.test', relaySecret: 'relay-secret', videoMode: 'relay'});
    const direct = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      if (!href.startsWith('https://proteus.test/s/')) return direct(url, init);
      const claim = JSON.parse(Buffer.from(href.slice('https://proteus.test/s/'.length).split('.')[0], 'base64url').toString());
      return direct(claim.u, {...init, headers: claim.h});
    };
    res = await worker.fetch(new Request(`https://pithos.test/c/${relayTok}/stream/movie/tt44444444.json`), relayEnv);
    streams = (await res.json()).streams;
    const videoClaim = JSON.parse(Buffer.from(streams[0].url.split('/s/')[1].split('.')[0], 'base64url').toString());
    assert.equal(videoClaim.u, 'https://tvcdn.test/resource/main.mp4?sign=y&t=1');
    assert.deepEqual(videoClaim.h, {'User-Agent': BROWSER});
  } finally {globalThis.fetch = realFetch;}
}

// MovieBox's anonymous tokens and player domain are shared by every install link: the isolate's Map, then Cloudflare's
// cache, keyed by name and never by link. A refused token is dropped for everyone and minted once more.
{
  const realNow = Date.now, store = new Map(), puts = [], dropped = [];
  let tokens = 0, domains = 0, logins = 0, refuse = true;
  const searches = [];
  Date.now = () => realNow() + 25 * 60 * 60 * 1000; // past every Map entry the tests above left (a token is kept a day)
  globalThis.caches = {default: {
    match: async (key) => store.has(key) ? new Response(store.get(key)) : undefined,
    put: async (key, res) => {puts.push(key); store.set(key, await res.text());},
    delete: async (key) => {dropped.push(key); return store.delete(key);},
  }};
  store.set('https://shared.pithos/moviebox/mobile-token', JSON.stringify({value: 'tok-cached', until: Date.now() + 60000}));
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url), headers = new Headers(init.headers);
    const json = (data, extra = {}, status = 200) => new Response(JSON.stringify(data), {status, headers: {'content-type': 'application/json', ...extra}});
    if (href.includes('/meta/movie/tt33333333.json')) return json({meta: {name: 'Shared Film', releaseInfo: '2026'}});
    if (href.includes('apig.inmoviebox.com')) {tokens++; return json({}, {'x-user': JSON.stringify({token: 'tok-fresh'})});}
    if (href.includes('/subject-api/search/v2')) {
      searches.push(headers.get('authorization'));
      if (refuse && headers.get('authorization') === 'Bearer tok-cached') {refuse = false; return json({code: 441, message: 'miss token'}, {}, 441);}
      return json({data: {results: [{subjects: [{subjectType: 1, title: 'Shared Film', releaseDate: '2026-02-01', subjectId: '42', detailUrl: ''}]}]}});
    }
    if (href.includes('/media-player/get-domain')) {domains++; return json({data: 'https://moviebox.ph'});}
    if (href.includes('/visitor-login')) {logins++; return json({code: 0, data: {token: 'tv-shared'}});}
    if (href.includes('/wefeed-tv-bff/subject/play-info/v2')) return json(TV_PLAY);
    if (href.includes('/subject/play')) return json(STAND_IN_PLAY);
    throw new Error('unexpected fetch ' + href);
  };
  const env = {CONFIG_KEY: 'shared-key'};
  const first = await sealConfig(env, {videoMode: 'direct'}), second = await sealConfig(env, {videoMode: 'direct'});
  try {
    for (const tok of [first, second]) {
      const {streams} = await (await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt33333333.json`), env)).json();
      assert.equal(streams[0].url, 'https://tvcdn.test/resource/main.mp4?sign=y&t=1');
    }
    assert.deepEqual(searches, ['Bearer tok-cached', 'Bearer tok-fresh', 'Bearer tok-fresh'], 'the cached token, refused once, then one fresh token for both links');
    assert.deepEqual([tokens, domains, logins], [1, 1, 1], 'one mint each across two install links');
    assert.deepEqual(dropped, ['https://shared.pithos/moviebox/mobile-token']);
    assert.deepEqual(puts.sort(), ['https://shared.pithos/moviebox/mobile-token', 'https://shared.pithos/moviebox/player-domain', 'https://shared.pithos/moviebox/tv-token']);
    for (const [key, body] of store) assert.ok(![first, second].some(tok => key.includes(tok) || body.includes(tok)), 'nothing per link in the shared cache');
  } finally {globalThis.fetch = realFetch; Date.now = realNow; delete globalThis.caches;}
}

// Through Proteus, each video gets the link shape its Proteus takes, found by one signed probe per Proteus an hour.
// v0.3.0 ("bad path"): HLS and DASH as folder links of their folder with r, files as file links. v0.2.0 ("unknown
// field") and v0.1.x ("bad payload"): HLS as a file link with r: 'hls' named /stream.m3u8, and no DASH. A build before
// v0.1.0 (404): the same, with no name. Straight from MovieBox, DASH stays.
{
  const PLAY = {code: 0, message: 'ok', data: {
    streams: [{url: 'https://cdn.test/film.mp4', resolutions: '720', duration: 6000}],
    hls: [{url: 'https://cdn.test/hls/master.m3u8?t=1', resolutions: '1080', duration: 6000}],
    dash: [{url: 'https://cdn.test/dash/abc/film.mpd', resolutions: '2160', duration: 6000}, {url: 'https://cdn.test/root.mpd', resolutions: '480', duration: 6000}],
  }};
  const answers = {v3: [400, 'bad path'], v2: [400, 'unknown field'], v1: [400, 'bad payload'], v0: [404, ''], down: [502, 'target unreachable']};
  const probes = [];
  const claimOf = (link) => JSON.parse(Buffer.from(link.split('/s/')[1].split('.')[0], 'base64url').toString());
  globalThis.fetch = async (url) => {
    const href = String(url);
    const json = (data, extra = {}) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json', ...extra}});
    if (href.includes('/meta/movie/tt22222222.json')) return json({meta: {name: 'Format Film', releaseInfo: '2026'}});
    const relayed = /^https:\/\/(v3|v2|v1|v0|down)\.proteus\.test\/s\/(.+)$/.exec(href);
    if (!relayed) throw new Error('unexpected fetch ' + href);
    if (relayed[2].endsWith('/probe;1')) {
      assert.deepEqual(claimOf(href), {p: 'https://pithos-probe.invalid/folder/'}, 'the probe is a folder link no one can fetch');
      probes.push(relayed[1]);
      const [status, said] = answers[relayed[1]];
      return new Response(said, {status});
    }
    const target = claimOf(href).u;
    if (target.includes('apig.inmoviebox.com')) return json({}, {'x-user': JSON.stringify({token: 'tok-format'})});
    if (target.includes('/subject-api/search/v2')) return json({data: {results: [{subjects: [{subjectType: 1, title: 'Format Film', releaseDate: '2026-03-01', subjectId: '77', detailUrl: ''}]}]}});
    if (target.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
    if (target.includes('/visitor-login')) return json({code: 0, data: {token: 'tv-format'}});
    if (target.includes('/wefeed-tv-bff/subject/play-info/v2')) return json({code: 0, data: {resources: []}});
    if (target.includes('/subject/play')) return json(PLAY);
    throw new Error('unexpected target ' + target);
  };
  const env = {CONFIG_KEY: 'format-key'};
  const streamsThrough = async (relay) => {
    const tok = await sealConfig(env, {relayUrl: `https://${relay}.proteus.test`, relaySecret: 'example-secret-for-the-proteus-test-vectors', videoMode: 'relay'});
    return (await (await worker.fetch(new Request(`https://pithos.test/c/${tok}/stream/movie/tt22222222.json`), env)).json()).streams;
  };
  const after = (stream) => stream.url.split('/s/')[1].split('.').slice(1).join('.').replace(/^[^/]*/, '');
  try {
    // v0.3.0: folder links for the manifests, DASH included; a file link for the file.
    let streams = await streamsThrough('v3');
    assert.deepEqual(streams.map(stream => stream.title), ['2160p · DASH', '1080p · HLS', '720p · MP4', '480p · DASH']);
    const [dash, hls, file, rootDash] = streams.map(stream => ({claim: claimOf(stream.url), path: after(stream)}));
    assert.deepEqual(dash.claim.p, 'https://cdn.test/dash/abc/');
    assert.equal(dash.claim.r, 'dash');
    assert.equal(dash.path, '/film.mpd', 'the folder link opens the manifest by its own name');
    assert.equal(hls.claim.p, 'https://cdn.test/hls/');
    assert.equal(hls.claim.r, 'hls');
    assert.equal(hls.path, '/master.m3u8?t=1', 'the manifest keeps its query');
    for (const {claim} of [dash, hls]) {
      assert.ok(!('u' in claim) && !('m' in claim), 'a folder link names no file and reads only');
      assert.equal(claim.h['User-Agent'], BROWSER);
      assert.equal(claim.h.Referer, 'https://moviebox01.com/');
      assert.ok(claim.exp > Date.now() / 1000 + 86000);
    }
    assert.deepEqual([file.claim.u, file.claim.r, file.path], ['https://cdn.test/film.mp4', undefined, ''], 'a file keeps its plain file link');
    // A manifest at a host's root has no folder a link can name: a file link with r, which v0.3.0 also takes for DASH.
    assert.deepEqual([rootDash.claim.u, rootDash.claim.r, rootDash.path], ['https://cdn.test/root.mpd', 'dash', '/stream.mpd']);
    assert.ok(streams.every(stream => !('kind' in stream)));

    // v0.2.0 and v0.1.x: the HLS playlist as a file link with r and a name, and no DASH.
    for (const relay of ['v2', 'v1']) {
      streams = await streamsThrough(relay);
      assert.deepEqual(streams.map(stream => stream.title), ['1080p · HLS', '720p · MP4'], `no DASH through ${relay}`);
      assert.deepEqual(claimOf(streams[0].url), {u: 'https://cdn.test/hls/master.m3u8?t=1', m: ['GET', 'HEAD'], h: claimOf(streams[0].url).h, exp: claimOf(streams[0].url).exp, r: 'hls'});
      assert.equal(after(streams[0]), '/stream.m3u8');
      assert.equal(after(streams[1]), '');
    }
    // Before v0.1.0: no name either.
    streams = await streamsThrough('v0');
    assert.deepEqual(streams.map(stream => stream.title), ['1080p · HLS', '720p · MP4']);
    assert.equal(after(streams[0]), '', 'an earlier Proteus gets the plain link');
    assert.equal(claimOf(streams[0].url).r, 'hls');
    // A Proteus that answers the probe some other way gets the plainest links, and is asked again next time.
    streams = await streamsThrough('down');
    assert.deepEqual(streams.map(stream => [stream.title, after(stream), 'p' in claimOf(stream.url)]), [['1080p · HLS', '', false], ['720p · MP4', '', false]]);
    for (const relay of ['v3', 'v2', 'down']) await streamsThrough(relay);
    assert.deepEqual(probes, ['v3', 'v2', 'v1', 'v0', 'down', 'down'], 'each Proteus is asked once an hour; one that gave no answer, again');
    const direct = streamsFromPlay(PLAY.data);
    assert.deepEqual(direct.map(stream => stream.url), ['https://cdn.test/dash/abc/film.mpd', 'https://cdn.test/hls/master.m3u8?t=1', 'https://cdn.test/film.mp4', 'https://cdn.test/root.mpd']);
    assert.ok(direct.every(stream => !('kind' in stream)));
  } finally {globalThis.fetch = realFetch;}
}

// A manifest's folder for a folder link: one folder deep at least, and a path Proteus takes as it stands.
assert.deepEqual(folderOf('https://sbcdnw.test/dash/abc123/index_web.mpd'), {prefix: 'https://sbcdnw.test/dash/abc123/', rest: 'index_web.mpd'});
assert.deepEqual(folderOf('https://cdn.test/hls/v/master.m3u8?t=1&s=a'), {prefix: 'https://cdn.test/hls/v/', rest: 'master.m3u8?t=1&s=a'});
for (const href of ['https://cdn.test/index.m3u8', 'https://cdn.test/a/', 'https://cdn.test/a%2Fb/x.m3u8', 'https://cdn.test/a/x;y.m3u8', 'http://cdn.test/a/x.m3u8', 'https://u:p@cdn.test/a/x.m3u8', 'not a url']) {
  assert.equal(folderOf(href), null, href);
}

// The live check (npm run live) sees a copy of every answer the flow gets, and each failed call, while the flow reads its own.
{
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes('/meta/movie/tt11111111.json')) return new Response(JSON.stringify({meta: {name: 'Watched Film', releaseInfo: '2026'}}));
    if (href.includes('apig.inmoviebox.com')) return new Response('{}', {headers: {'x-user': JSON.stringify({token: 'tok-watched'})}});
    throw new TypeError('fetch failed');
  };
  const seen = [], ctx = configContext({videoMode: 'direct'}, 'watched', 'https://pithos.test/configure');
  ctx.watch = (url, res, error) => seen.push([new URL(url).host, res ? res.status : String(error.message)]);
  try {
    const streams = await streamsFor(ctx, 'movie', 'tt11111111');
    assert.match(streams[0].title, /MovieBox isn’t answering/);
    assert.deepEqual(seen.find(([host]) => host === 'v3-cinemeta.strem.io'), ['v3-cinemeta.strem.io', 200]);
    assert.ok(seen.some(([host, said]) => host === 'api3.aoneroom.com' && said === 'fetch failed'), 'a failed call is seen too');
  } finally {globalThis.fetch = realFetch;}
}

// A token mint asks every way at once and takes the first token: a host that never answers costs nothing. The token is
// then kept for hours, so a lookup after a quiet spell skips the mint. Video links go to the video tunnel Proteus names
// on its answers, and to the main URL when it names none or names something that is no URL to send players to.
{
  const realNow = Date.now;
  let ahead = 50 * 60 * 60 * 1000, video = 'https://video.test', mints = [];
  const SLOW = 4000; // a host that answers with no token, slowly
  Date.now = () => realNow() + ahead; // past every token the tests above kept
  const after = (ms, signal, value) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(value), ms);
    signal?.addEventListener('abort', () => {clearTimeout(timer); reject(signal.reason);});
  });
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href.includes('/meta/movie/tt22222222.json')) return new Response(JSON.stringify({meta: {name: 'Race Film', releaseInfo: '2026'}}));
    if (!href.startsWith('https://main.test/s/')) throw new Error('unexpected fetch ' + href);
    const at = JSON.parse(Buffer.from(href.slice('https://main.test/s/'.length).split('.')[0], 'base64url').toString()).u;
    const named = video ? {'proteus-video': video} : {};
    const json = (data, extra = {}) => new Response(JSON.stringify(data), {headers: {'content-type': 'application/json', ...named, ...extra}});
    if (at.startsWith('https://apig.inmoviebox.com')) {mints.push('apig'); return after(SLOW, init.signal, json({}));}
    if (at.includes('/tab-operating')) {
      mints.push(new URL(at).host);
      return at.startsWith('https://api4.') ? json({}, {'x-user': JSON.stringify({token: 'tok-api4'})}) : after(SLOW, init.signal, json({}));
    }
    if (at.includes('/subject-api/search/v2')) return json({data: {results: [{subjects: [{subjectType: 1, title: 'Race Film', releaseDate: '2026-02-01', subjectId: '77', detailUrl: ''}]}]}});
    if (at.includes('/media-player/get-domain')) return json({data: 'https://moviebox.ph'});
    if (at.includes('/visitor-login')) return json({code: 0, data: {token: 'tv-race'}});
    if (at.includes('/wefeed-tv-bff/subject/play-info')) return json(TV_PLAY_FIRST);
    if (at.includes('/subject/play')) return json(STAND_IN_PLAY);
    throw new Error('unexpected target ' + at);
  };
  const open = (n) => {
    const ctx = configContext({videoMode: 'relay', relayUrl: 'https://main.test', relaySecret: 'race-secret'}, `race:${n}`, 'https://pithos.test/c/x/configure');
    return streamsFor(ctx, 'movie', 'tt22222222');
  };
  try {
    const started = performance.now();
    let streams = await open(1);
    assert.ok(performance.now() - started < 2000, 'the hanging hosts held nothing up');
    assert.deepEqual(mints.sort(), ['api3.aoneroom.com', 'api4.aoneroom.com', 'api5.aoneroom.com', 'api6.aoneroom.com', 'apig'], 'every way asked at once');
    assert.equal(streams[0].title, '2160p · MP4 · H264');
    assert.ok(streams.every(stream => stream.url.startsWith('https://video.test/s/')), 'video goes to the video tunnel');
    // Six hours on, a lookup finds the token kept: no mint.
    mints = []; ahead += 6 * 60 * 60 * 1000;
    video = '';
    streams = await open(2);
    assert.deepEqual(mints, [], 'the token is kept past a quiet spell');
    assert.ok(streams.every(stream => stream.url.startsWith('https://main.test/s/')), 'no video tunnel named: the main URL');
    for (const named of ['http://video.test', 'https://192.168.1.2', 'not a url']) {
      video = named;
      streams = await open(named);
      assert.ok(streams.every(stream => stream.url.startsWith('https://main.test/s/')), `${named} is not taken`);
    }
  } finally {globalThis.fetch = realFetch; Date.now = realNow;}
}

// The landing page: a static file at / that runs no Worker, says where to set up, and links both repositories. No file under
// public/ may stand in front of a Worker route, and every page the Worker draws links Pithos's own repository.
{
  const {readFileSync, readdirSync} = await import('node:fs');
  const landing = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
  for (const link of ['href="/configure"', 'href="https://github.com/miraclx/pithos"', 'href="https://github.com/miraclx/proteus"']) assert.ok(landing.includes(link), `the landing links ${link}`);
  const config = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.assets?.directory, './public');
  assert.ok(!config.assets.run_worker_first, 'the landing is served before the Worker would run');
  const files = readdirSync(new URL('./public/', import.meta.url), {recursive: true}).map(String);
  assert.deepEqual(files.filter(file => /^(configure|manifest|c|healthz|stream)(\b|\/|\.)/.test(file)), [], 'no file shadows a Worker route');
  const page = await (await worker.fetch(new Request('https://pithos.test/configure'), {})).text();
  assert.ok(page.includes('href="https://github.com/miraclx/pithos"') && page.includes('href="/"'), 'setup links the repository and the landing');
}

console.log('pithos tests passed');
