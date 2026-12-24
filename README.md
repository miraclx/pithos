# Pithos

Watch MovieBox films and series in Stremio. Open a title and Pithos lists its MovieBox streams beside the rest:

```
Pithos   MovieBox · 1080p · MP4 · H264 · 2.22 GB
Pithos   MovieBox · 720p · MP4 · 477 MB
```

MovieBox turns away requests from Cloudflare, where Pithos runs, so Pithos looks titles up through
[Proteus](https://github.com/miraclx/proteus) on a computer at your home. MovieBox sees your own connection.

## Install it in Stremio

Start Proteus at home:

    cargo install --git https://github.com/miraclx/proteus
    proteus

It prints a URL and a secret:

```
your secret   Xq3vN8kTz0bW5mJr2Lc7Hy9Pd4Fs6Ag1Ue_Ko-iRwM8   (saved to ~/.config/proteus/secret)
your url      https://proteus.k3v9q2m7xh4d.opentunnel.xyz
```

Then make your install link:

1. Open [pithos.miraclx.workers.dev/configure](https://pithos.miraclx.workers.dev/configure).
2. Paste the URL and the secret, and press **Check Proteus**. It answers
   `Proteus is ready: it took the secret and reached MovieBox.`
3. Pick how video plays (next section) and press **Make my install link**.
4. Press **Install in Stremio**.

Keep the link to yourself. It carries your Proteus details, encrypted, and anyone holding it can play MovieBox
through your Proteus. To change something later, open **Configure** on Pithos in Stremio.

## Pick how video plays

- **Through your Proteus.** Plays in every app, Stremio included. The video comes from your home connection, so a
  2 GB film sends 2 GB up your line.
- **Straight from MovieBox.** Your app fetches the video from MovieBox itself and your upload stays free. It plays
  in apps that send the Referer header MovieBox asks for, such as Odin.

Lookups go through your Proteus either way.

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
| `/configure` | the setup page |
| `/manifest.json` | a manifest that sends Stremio to setup |
| `/c/<link>/manifest.json` | your addon |
| `/c/<link>/configure` | setup, filled in from your link |
| `/healthz` | `ok` |

- **The link** is your Proteus URL, secret and video choice, sealed with AES-256-GCM under SHA-256 of `CONFIG_KEY`.
- **Each lookup** is a Proteus link signed for one MovieBox URL, its method and its headers, good for five minutes.
- **Each video link** is signed for one file, `GET` and `HEAD` only, good for a day. Stremio asks for fresh ones
  when you open a title.
- **Stream responses** carry a `Server-Timing` header with the time each lookup stage took.

## Contributing

Issues and PRs welcome. Before a change: `npm test` (no install needed, Node 20 or newer).

## License

MIT or Apache-2.0, at your option, unless a file says otherwise.
