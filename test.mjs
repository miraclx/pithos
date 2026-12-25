import assert from 'node:assert/strict';
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
import {createHash, createHmac} from 'node:crypto';
import worker, {cleanConfig, cleanRelayUrl, hmacMd5B64, md5Hex, openConfig, pickCandidate, sealConfig, signCapability, streamsFromPlay} from './src/index.js';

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

// Proteus capability vector and encrypted stateless configuration.
assert.equal(await signCapability('proteus-example-secret', {u: 'https://example.com/clip.mp4', m: 'GET', exp: 4102444800}),
  'eyJ1IjoiaHR0cHM6Ly9leGFtcGxlLmNvbS9jbGlwLm1wNCIsIm0iOiJHRVQiLCJleHAiOjQxMDI0NDQ4MDB9.ZYM0OcTJh9uMD33qB_HqlHD3q0_QYNHjcsp8-Dn4Rl8');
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
  let mode = 'down', jump = 0, signed = 0;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes('/meta/movie/tt55555555.json')) return new Response(JSON.stringify({meta: {name: 'Some Film', releaseInfo: '2026'}}));
    if (href.startsWith('https://home.test/')) {
      if (mode === 'down') throw new TypeError('fetch failed');
      if (href === 'https://home.test/healthz') return new Response('ok');
      signed++;
      const [body, sig] = href.slice('https://home.test/s/'.length).split('.');
      if (createHmac('sha256', 'home-secret').update(body).digest('base64url') !== sig) return new Response('bad signature', {status: 403});
      if (mode === 'moviebox') return new Response('target unreachable', {status: 502});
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
  } finally {globalThis.fetch = realFetch; Date.now = realNow;}
}

console.log('pithos tests passed');
