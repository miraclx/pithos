# Pithos

[![MovieBox check](https://github.com/miraclx/pithos/actions/workflows/live.yml/badge.svg)](https://github.com/miraclx/pithos/actions/workflows/live.yml)

Watch MovieBox films and series in Stremio. Open a title and Pithos lists its MovieBox streams, one per quality,
beside the rest.

## How it works

Open a title and Pithos asks MovieBox what it has, then lists each quality as a stream beside the rest. When you set it
up, you choose how the video reaches you: through your Proteus, or straight from MovieBox.

MovieBox turns away requests from Cloudflare, so the Pithos running there asks through your Proteus. Run Pithos on a
computer of your own and it asks MovieBox itself ([Run your own Pithos](#run-your-own-pithos)).

**Through your Proteus** plays in every app, Stremio included:

```mermaid
flowchart LR
  app[Your app] --> proteus[Proteus] --> cdn[MovieBox CDN]
```

The video streams through the computer running Proteus as you watch: it passes each part on as it arrives and keeps
nothing. Away from that computer’s network, its upload speed sets the quality you can play.

**Straight from MovieBox** keeps that machine’s connection free. It plays in apps that send the Referer header
MovieBox asks for, such as Odin:

```mermaid
flowchart LR
  player[Odin] -- Referer --> cdn[MovieBox CDN]
```

## Install it

Pithos finds each title through [Proteus](https://github.com/miraclx/proteus), so start there. Put Proteus on any
machine MovieBox answers:

    cargo install --git https://github.com/miraclx/proteus
    proteus

It prints a URL and a secret. Open [pithos.miraclx.workers.dev/configure](https://pithos.miraclx.workers.dev/configure):

<img alt="The Pithos setup page: Proteus URL and secret, Check Proteus, how video plays, and Make my install link" src="docs/configure.png" width="420">

Paste both, and press **Check Proteus**. It answers `Proteus is ready: it took the secret and reached MovieBox.`
Pick how video plays, press **Make my install link**, then **Install in Stremio**.

The link carries your Proteus details, encrypted, and anyone holding it can play through your Proteus, so keep it to
yourself. To change something later, open **Configure** on Pithos in Stremio.

## Run your own Pithos

On Cloudflare Workers:

    git clone https://github.com/miraclx/pithos && cd pithos
    npx wrangler deploy
    openssl rand -base64 32 | npx wrangler secret put CONFIG_KEY

Then open `https://pithos.<your-subdomain>.workers.dev/configure`. `CONFIG_KEY` encrypts every install link, so
set it once: a new key turns every existing link off.

On a computer outside Cloudflare, Pithos reaches MovieBox itself, and **Straight from MovieBox** needs no Proteus:

    CONFIG_KEY='a long random string you keep' node server.js

```
Pithos on http://127.0.0.1:8788
```

It answers on that computer only; `PORT` changes the port.

## Reference

| Path | Serves |
| ---- | ------ |
| `/` | the landing page: what Pithos is, and Set it up (`public/index.html`, served without running the Worker) |
| `/configure` | the setup page |
| `/manifest.json` | a manifest that sends Stremio to setup |
| `/c/<link>/manifest.json` | your addon |
| `/c/<link>/configure` | setup, filled in from your link |
| `/healthz` | `ok` |

- **The link** is your Proteus URL, secret and video choice, sealed with AES-256-GCM under SHA-256 of `CONFIG_KEY`.
- **Each lookup** is a Proteus link signed for one MovieBox URL, its method and its headers, good for five minutes.
- **Each video link** is signed for one file, `GET` and `HEAD` only, good for a day. Stremio asks for fresh ones
  when you open a title. An HLS or DASH video is signed for the folder its manifest sits in, so the manifest and each
  segment beside it come through the same link, and Proteus rewrites any entry that points outside that folder. A
  Proteus before v0.3.0 gets the HLS playlist's own link with each entry signed by Proteus, and no DASH; Pithos asks
  each Proteus which it is once an hour.
- **Stream responses** carry a `Server-Timing` header with the time each lookup stage took.

## Know when MovieBox changes

MovieBox changes how its apps fetch video every so often, and Pithos finds nothing until it catches up. Every six hours,
GitHub plays a film and an episode for real, the way Pithos does, and the badge at the top turns red when a step breaks.
The same check runs from any computer:

    npm run live

It follows each title from Stremio's name for it to the first bytes of its video, and checks that the video is the
title itself, not the short stand-in clip MovieBox sometimes sends:

```
Elf (movie tt0319343), 3.4 s
  ok    lookup   Cinemeta names it Elf (2003)
  ok    token    visitor token from apig.inmoviebox.com
  ok    search   22 results
  ok    subject  "Elf", subject 5818215316253462312, page 4eQykofuNV6
  ok    play     website: 0 files, 1 stand-in; TV app: 5 files; Pithos lists 2
  ok    file     480p · MP4 · H264: 206 video/mp4, 436 MB, MP4, 1h36m, from bcdnt.hakunaymatata.com
```

When a step breaks, it names that step and what MovieBox answered. When MovieBox turns away the network the check runs
from, it says that instead, since MovieBox itself has not changed. MovieBox turns away some regions, GitHub's among
them, so to check from there it goes through your Proteus, the way Pithos does in relay mode:

    PROTEUS_URL=https://proteus.example.opentunnel.xyz PROTEUS_SECRET=... npm run live

GitHub's run reads those two from the repository's secrets.

## Contributing

Issues and PRs welcome. Before a change: `npm test` (no install needed, Node 20 or newer).

## License

MIT or Apache-2.0, at your option, unless a file says otherwise.
