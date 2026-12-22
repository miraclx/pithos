# Pithos

A small Stremio stream addon for MovieBox. It searches MovieBox, resolves the title's web play URL, and returns the direct MovieBox CDN links.

Streams carry `behaviorHints.proxyHeaders.request.Referer: https://moviebox01.com/`, because MovieBox's CDN returns 429 without it. Pithos does not proxy video bytes.

## Use

Deploy the Worker and add its manifest URL to a hub under **Hub → Sources → Add another by its manifest link**:

    https://<worker-host>/manifest.json

Set `EnableRequiredHttpHeaders` in the hub's AIOMetadata playback path (AIOHub does this generically) so AIOMetadata passes `RequiredHttpHeaders` from `behaviorHints.proxyHeaders.request` through to apps. The AIOStreams app and Odin honour those headers; apps that ignore `RequiredHttpHeaders` will get 429 from the MovieBox CDN.

## Run

    npm test
    npx wrangler deploy
