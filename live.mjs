// Plays a film and an episode from MovieBox for real and names the step that broke. Prints no link.
//   npm run live                                   through this checkout's code
//   PITHOS_URL=https://pithos.example.dev npm run live   through a deployed Pithos
// Exit 0: every step worked. Exit 1: something broke, or a title's best file fell below the best MovieBox had.
import {appendFileSync} from 'node:fs';
import worker from './src/index.js';

const TITLES = [ // best: the height of the best real file MovieBox had for it (29 Dec 2026)
  {type: 'movie', id: 'tt0319343', label: 'Elf', best: 2160},
  {type: 'series', id: 'tt0903747:1:1', label: 'Breaking Bad S1E1', best: 1080},
];
const BASE = process.env.PITHOS_URL?.replace(/\/+$/, '');
const ask = (path) => BASE ? fetch(BASE + path, {signal: AbortSignal.timeout(15000)}) : worker.fetch(new Request('https://pithos.local' + path));
const lines = [], say = (line = '') => {lines.push(line); console.log(line);};

/* An MP4's length in seconds, from its movie header when it sits in the first bytes. */
function mp4Seconds(bytes) {
  for (let t = 4; t + 32 <= bytes.length; t++) {
    if (bytes[t] !== 0x6d || bytes[t + 1] !== 0x76 || bytes[t + 2] !== 0x68 || bytes[t + 3] !== 0x64) continue; // mvhd
    const view = new DataView(bytes.buffer, bytes.byteOffset), v1 = bytes[t + 4] === 1;
    const scale = view.getUint32(t + (v1 ? 24 : 16)), length = v1 ? Number(view.getBigUint64(t + 28)) : view.getUint32(t + 20);
    return scale ? length / scale : null;
  }
  return null;
}
async function check({type, id, best}) {
  const started = Date.now();
  const res = await ask(`/stream/${type}/${id}.json`).catch(error => ({error}));
  if (res.error || !res.ok) return `lookup: ${res.error ? res.error.message : res.status}`;
  const streams = (await res.json()).streams ?? [];
  const playable = streams.filter(s => s.url);
  if (!playable.length) return `lookup: ${streams[0]?.title ?? 'no streams'}`;
  say(`  ok    lookup   ${playable.length} files in ${Date.now() - started} ms: ${playable.map(s => s.title.split(' ')[0]).join(', ')}`);
  const top = playable[0];
  // As a player asks: its own user agent, no Referer.
  const file = await fetch(top.url, {headers: {'User-Agent': 'libmpv', Range: 'bytes=0-262143'}, signal: AbortSignal.timeout(15000)}).catch(error => ({error}));
  if (file.error || file.status !== 206) return `file: ${file.error ? file.error.message : file.status} from ${new URL(top.url).host}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isMp4 = String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp', seconds = isMp4 ? mp4Seconds(bytes) : null;
  if (!isMp4) return `file: not an MP4 from ${new URL(top.url).host}`;
  if (seconds !== null && seconds < 120) return `file: ${Math.round(seconds)} s long, a stand-in`;
  say(`  ok    file     ${top.title}: 206, ${Math.round(Number(file.headers.get('content-range')?.split('/')[1]) / 2 ** 20)} MB, ${seconds ? Math.round(seconds / 60) + ' min' : 'length not in the first bytes'}, from ${new URL(top.url).host}`);
  const height = Number(/(\d{3,4})p/.exec(top.title)?.[1] ?? 0);
  if (height < best) return `quality: best file ${height}p, MovieBox had ${best}p`;
  say(`  ok    quality  ${height}p, as before`);
  return null;
}
say(`Pithos live check, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, ${BASE ? 'through a deployed Pithos' : 'through this code'}`);
let failed = 0;
for (const title of TITLES) {
  say(`\n${title.label}`);
  const broke = await check(title);
  if (broke) {failed++; say(`  FAIL  ${broke}`);}
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`text\n${lines.join('\n')}\n\`\`\`\n`);
process.exitCode = failed ? 1 : 0;
