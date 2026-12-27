// Run Pithos on a machine outside Cloudflare: CONFIG_KEY=... node server.js. MovieBox answers lookups from here directly.
import http from 'node:http';
import {readFileSync} from 'node:fs';
import worker from './src/index.js';

// The landing page at /, as Cloudflare serves it from public/ (wrangler.jsonc, assets).
const landing = readFileSync(new URL('./public/index.html', import.meta.url));

const port = Number(process.env.PORT) || 8788, env = {...process.env};
const server = http.createServer(async (req, res) => {
  try {
    if ((req.method === 'GET' || req.method === 'HEAD') && new URL(req.url, 'http://x').pathname === '/') {
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      res.end(req.method === 'HEAD' ? undefined : landing);
      return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = Buffer.concat(chunks);
    }
    const response = await worker.fetch(new Request(`http://${req.headers.host || `127.0.0.1:${port}`}${req.url}`, {method: req.method, headers, body}), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    }
    res.end();
  } catch (error) {
    console.error('pithos request failed', error instanceof Error ? error.name : 'error');
    if (!res.headersSent) res.writeHead(500, {'content-type': 'text/plain'});
    res.end('Pithos hit an error. Try again.');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Pithos on http://127.0.0.1:${port}`));
