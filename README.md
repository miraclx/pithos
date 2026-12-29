# Pithos

[![MovieBox check](https://github.com/miraclx/pithos/actions/workflows/live.yml/badge.svg)](https://github.com/miraclx/pithos/actions/workflows/live.yml)

Watch MovieBox films and series in Stremio. Open a title, and Pithos lists MovieBox’s copies of it, one per quality,
beside your other streams. It works anywhere that takes an addon link: Stremio, [AIOStreams](https://github.com/Viren070/AIOStreams),
or a hub on [AIOHub](https://github.com/miraclx/aiohub).

## Set it up

The Pithos at [pithos.miraclx.workers.dev](https://pithos.miraclx.workers.dev) runs on Cloudflare, and MovieBox turns
Cloudflare away. So it asks MovieBox through [Proteus](https://github.com/miraclx/proteus), on a computer of yours that
MovieBox answers. Start Proteus there:

    cargo install --git https://github.com/miraclx/proteus
    proteus

```
your secret   <a new random secret>   (saved to ~/.config/proteus/secret)
your url      https://proteus.k3v9q2m7xh4d.opentunnel.xyz
```

Open [pithos.miraclx.workers.dev/configure](https://pithos.miraclx.workers.dev/configure), paste both, and press
**Check Proteus**:

<img alt="The Pithos setup page: Proteus URL and secret, Check Proteus, how video plays, and Make my install link" src="docs/configure.png" width="420">

```
Proteus is ready: it took the secret and reached MovieBox.
```

Choose how video plays, press **Make my install link**, then **Install in Stremio**. For AIOStreams, add the link as a
custom addon; for AIOHub, paste it under **+ Add a source by link**.

The link carries your Proteus details, encrypted, and anyone holding it can play through your Proteus, so keep it to
yourself. To change something later, open **Configure** on Pithos in Stremio.

## How video plays

**Through your Proteus** plays in every app, Stremio included. The video streams through the computer running Proteus
as you watch: each part passes on as it arrives, and none of it is kept. Away from that computer’s network, its upload
speed sets the quality you can play. Proteus 0.4.0 and later plays video by a tunnel of its own, so someone watching
never holds up the next person opening a title.

```mermaid
flowchart LR
  app[Your app] --> proteus[Proteus] --> cdn[MovieBox]
```

**Straight from MovieBox** leaves that computer’s connection free. It plays in apps that send the Referer header
MovieBox asks for, such as Odin.

```mermaid
flowchart LR
  app[Odin] -- Referer --> cdn[MovieBox]
```

## Run Pithos on your own computer

There, Pithos asks MovieBox itself, so you need no Proteus to play **Straight from MovieBox**:

    git clone https://github.com/miraclx/pithos && cd pithos
    CONFIG_KEY='a long random string you keep' node server.js

```
Pithos on http://127.0.0.1:8788
```

Open `http://127.0.0.1:8788/configure`, leave the Proteus fields blank, and make your link. Add a Proteus only to play
through it. Pithos answers on that computer only; `PORT` changes the port.

## Run your own Pithos on Cloudflare

    git clone https://github.com/miraclx/pithos && cd pithos
    npx wrangler deploy
    openssl rand -base64 32 | npx wrangler secret put CONFIG_KEY

Then open `https://pithos.<your-subdomain>.workers.dev/configure`. `CONFIG_KEY` encrypts every install link, so set it
once: a new key turns every existing link off.

## Know when MovieBox changes

MovieBox changes how its apps fetch video every so often, and Pithos finds nothing until it catches up. Every six hours,
GitHub plays a film and an episode for real, the way Pithos does, and the badge at the top turns red when a step breaks.
The same check runs from any computer:

    npm run live

It follows each title from Stremio’s name for it to the first bytes of its video, and checks that the video is the
title itself, and not the short stand-in clip MovieBox sometimes sends. It also fails when a title’s best file falls
below the best MovieBox has had for it:

```
Elf (movie tt0319343), 3.4 s
  ok    lookup   Cinemeta names it Elf (2003)
  ok    token    visitor token from apig.inmoviebox.com
  ok    search   22 results
  ok    subject  "Elf", subject 5818215316253462312, page 4eQykofuNV6
  ok    play     website: 0 files, 1 stand-in; TV app: 5 files; Pithos lists 5
  ok    file     2160p · MP4 · H264: 206 video/mp4, 4348 MB, MP4, 1h36m, from bcdnt.hakunaymatata.com
  ok    quality  2160p, as before
```

When a step breaks, it names that step and what MovieBox answered. When MovieBox turns away the network the check runs
from, it says so, since MovieBox itself has not changed. MovieBox turns away some regions, GitHub’s among them, so the
check can ask through your Proteus, the way Pithos on Cloudflare does:

    PROTEUS_URL=https://proteus.example.opentunnel.xyz PROTEUS_SECRET=... npm run live

GitHub’s run reads those two from the repository’s secrets.

## Reference

| Path | Serves |
| ---- | ------ |
| `/` | the landing page (`public/index.html`, served without running the Worker) |
| `/configure` | the setup page |
| `/manifest.json` | a manifest that sends Stremio to setup |
| `/c/<link>/manifest.json` | your addon |
| `/c/<link>/configure` | setup, filled in from your link |
| `/healthz` | `ok` |

- **The link** is your Proteus URL, secret and video choice, sealed with AES-256-GCM under SHA-256 of `CONFIG_KEY`.
- **Each lookup** through Proteus is a link signed for one MovieBox URL, its method and its headers, good for five
  minutes.
- **Each video link** through Proteus is signed for one file, `GET` and `HEAD` only, good for a day. Stremio asks for
  fresh ones when you open a title. An HLS or DASH video is signed for the folder its manifest sits in, so the manifest
  and each segment beside it come through the same link, and Proteus rewrites any entry that points outside that
  folder. A Proteus before v0.3.0 gets the HLS playlist’s own link with each entry signed by Proteus, and no DASH;
  Pithos asks each Proteus which it is once an hour. Video links go to the video tunnel a Proteus names on its answers
  (`Proteus-Video`, from v0.4.0), else to its URL.
- **Stream responses** carry a `Server-Timing` header with the time each lookup stage took.

## Contributing

Issues and pull requests welcome. Before a change, run `npm test` (no install needed, Node 20 or newer).

## License

MIT or Apache-2.0, at your option, unless a file says otherwise.
