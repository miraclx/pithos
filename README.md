# Pithos

A standalone Stremio stream addon for MovieBox. It searches MovieBox, resolves the title's play URL, and returns streams.

## Direct and relayed modes

- **Direct video** returns the MovieBox CDN link with `behaviorHints.proxyHeaders.request.Referer: https://moviebox01.com/`. This works in apps that honour `RequiredHttpHeaders` (AIOStreams app, Odin).
- **Relayed video** returns a Proteus relay URL signed for that CDN file, its `Referer` and a browser `User-Agent`. Range requests work and every app plays a plain HTTPS link.
- **Lookups** normally go directly from the host. On a Cloudflare Worker, MovieBox rejects the fetch, so configure a Proteus relay: all MovieBox API calls are signed capabilities sent to the relay URL, and Proteus fetches them from your machine's IP.
- **Per-person links.** Every install URL carries its own encrypted relay configuration. There is no shared deployment-level relay and no public plain manifest route.

## Configure

On a deployment with `CONFIG_KEY` set, open `/configure`:

1. Enter the Proteus URL and shared secret, or leave both blank for a standalone Node host that can reach MovieBox directly.
2. Pick video mode: relay through Proteus (default; works in all apps) or direct CDN links.
3. Use **Test connection** to check `GET <relay>/healthz`.
4. **Make addon link** returns a private install URL: `https://<pithos-host>/c/<token>/manifest.json`.

The config is encrypted with AES-256-GCM (key derived from `CONFIG_KEY`, the Worker secret) and carried in the path. No KV or database is used. The token is a bearer credential for those relay settings, so keep the install URL private. Changing `CONFIG_KEY` invalidates all existing links. To change settings, make a new link.

`RELAY_URL`, `RELAY_SECRET`, `PITHOS_VIDEO` and `PITHOS_ALLOW_LOCAL_RELAY` are not read. Each person brings their own relay through `/configure`; only `CONFIG_KEY` is required on the deployment.

## Hosting

MovieBox rejects Cloudflare Worker egress for direct API calls (`440 ServiceNotAvailable`). Use one of:

- **Cloudflare Worker + Proteus relay**: deploy the Worker, set `CONFIG_KEY` with `wrangler secret put CONFIG_KEY`, open `/configure`, and point it at a running Proteus node.
- **Standalone Node host** with ordinary internet egress (home machine or non-Cloudflare host): `CONFIG_KEY=... node server.js`. Listens on `PORT` (default 8788). Direct mode works with no Proteus.

Proteus is a separate project: https://github.com/miraclx/proteus. Install it with
`cargo install --git https://github.com/miraclx/proteus`. It passes the target’s response headers back, which is how MovieBox’s API token reaches Pithos.

## Run and test

    npm test
    CONFIG_KEY=... node server.js     # standalone; make a link at /configure
    npx wrangler deploy               # Worker; use /configure

## License

MIT or Apache-2.0, at your option, unless a file says otherwise.
