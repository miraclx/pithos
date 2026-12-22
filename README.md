# Pithos

A small Stremio stream addon for MovieBox. It searches MovieBox, resolves the title's web play URL, and returns the direct MovieBox CDN links.

Streams carry `behaviorHints.proxyHeaders.request.Referer: https://moviebox01.com/`, because MovieBox's CDN returns 429 without it. Pithos does not proxy video bytes.

## Use

Deploy the Worker and add its manifest URL to a hub under **Hub → Sources → Add another by its manifest link**:

    https://<worker-host>/manifest.json

Set `EnableRequiredHttpHeaders` in the hub's AIOMetadata playback path (AIOHub does this generically) so AIOMetadata passes `RequiredHttpHeaders` from `behaviorHints.proxyHeaders.request` through to apps. The AIOStreams app and Odin honour those headers; apps that ignore `RequiredHttpHeaders` will get 429 from the MovieBox CDN.

## Hosting

MovieBox's API rejects Cloudflare Worker egress with `440 ServiceNotAvailable` because Cloudflare adds a `Cf-Worker`
header. Run Pithos outside Cloudflare (home box, VPS, or another Node-capable host) and expose it through a tunnel or
reverse proxy. Video still goes direct from the CDN to the player with the Referer header.

    npm test
    node server.js        # listens on PORT, default 8788, bound to 127.0.0.1
    npx wrangler deploy   # Cloudflare Worker manifest only; API calls return empty there
