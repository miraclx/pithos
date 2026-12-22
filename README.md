# Pithos

A standalone Stremio stream addon for MovieBox. It searches MovieBox, resolves the title's play URL, and returns streams.

## Direct and relayed modes

- **Direct video** returns the MovieBox CDN link with `behaviorHints.proxyHeaders.request.Referer: https://moviebox01.com/`. This works in apps that honour `RequiredHttpHeaders` (AIOStreams app, Odin).
- **Relayed video** returns a Proteus relay URL signed for that CDN file and its headers. Range requests work and every app plays a plain HTTPS link.
- **Lookups** normally go directly from the host. On a Cloudflare Worker, MovieBox rejects the fetch, so configure a Proteus relay: all MovieBox API calls are signed capabilities sent to `RELAY_URL`, and Proteus fetches them from your machine's IP.

## Configure

On a deployment with `CONFIG_KEY` set, open `/configure`:

1. Enter the Proteus URL and shared secret, or leave both blank for a standalone Node host that can reach MovieBox directly.
2. Pick video mode: relay through Proteus (default; works in all apps) or direct CDN links.
3. Use **Test connection** to check `GET <relay>/healthz`.
4. **Make addon link** returns a private install URL: `https://<pithos-host>/c/<token>/manifest.json`.

The config is encrypted with AES-256-GCM (key derived from `CONFIG_KEY`) and carried in the path. No KV or database is used. The token is a bearer credential for those relay settings, so keep the install URL private. Changing `CONFIG_KEY` invalidates all existing links. To change settings, make a new link.

Plain `https://<pithos-host>/manifest.json` still works from environment variables:

| variable | meaning |
| --- | --- |
| `CONFIG_KEY` | secret used to encrypt `/c/<token>` config; enables `/configure` |
| `RELAY_URL` | Proteus base URL, e.g. `https://proteus.example` |
| `RELAY_SECRET` | shared secret matching the Proteus node's `RELAY_SECRET` |
| `PITHOS_VIDEO` | `relay` (default when relay is set) or `direct` |
| `PITHOS_ALLOW_LOCAL_RELAY` | `1` to allow `http://localhost` relays for local Node testing only |

## Hosting

MovieBox rejects Cloudflare Worker egress for direct API calls (`440 ServiceNotAvailable`). Use one of:

- **Cloudflare Worker + Proteus relay**: deploy the Worker, set `CONFIG_KEY` with `wrangler secret put CONFIG_KEY`, open `/configure`, and point it at a running Proteus node. Needs `RELAY_URL` and `RELAY_SECRET` on that node's origin only through the encrypted link.
- **Standalone Node host** with ordinary internet egress (home machine or non-Cloudflare host): `CONFIG_KEY=... node server.js` or `node server.js`. Listens on `PORT` (default 8788). Direct mode works with no Proteus.

Proteus must be built from this project's sibling repo with the `x-user` response header forwarded; MovieBox uses that header for API tokens.

## Run and test

    npm test
    node server.js            # standalone; plain /manifest.json and /configure when CONFIG_KEY is set
    npx wrangler deploy       # Worker; use /configure or RELAY_URL/RELAY_SECRET
