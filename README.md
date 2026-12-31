# Pithos

Watch MovieBox films and series in Stremio, AIOStreams or AIOHub. Open a title, and Pithos lists MovieBox's copies of
it, one per quality, best first. Each is a plain link your app plays straight from MovieBox.

Add `https://pithos.miraclx.workers.dev/manifest.json` to Stremio, as a custom addon in AIOStreams, or under
**+ Add a source by link** in AIOHub. There is nothing to set up. Open
[pithos.miraclx.workers.dev](https://pithos.miraclx.workers.dev) in a browser for the link with a Copy button, Open in
Stremio and Stremio Web, and the steps for each app; apps asking the same address get the manifest. If you run Proteus, you can also make a link
of your own that finds a few more titles and sizes every episode (see below).

## How it works

For each title Pithos asks Cinemeta for the title's name, year, country and genres, then finds the title in MovieBox's
TV app, then asks the app for its files. Nothing passes through Pithos but those answers.

MovieBox's search leaves out many titles it still plays, Lucifer and Silo among them, and often lists another title of the
same name in place of the right one. When the search has no title of exactly that name from the same year or the next,
Pithos looks in the app's browse list, filtered by kind, year, country and genre, and takes the exact name there. A film
of that name from a year further off is served only when its length matches the film's running time, so a different film
of the same name is not.

Once found, a title's match is kept for 7 days in the Workers cache of each place Pithos runs, so asking for it again,
or for another episode of the show, asks MovieBox only for files. A title not found is kept as not found for 12 hours.

MovieBox keeps each audio language of a title as a title of its own. Pithos serves every one it lists, up to six, each
labelled with its language, the original first, so each person's audio setting picks.

Each file is named like a release, "Elf (2003) English 1080p H264.mp4", so an aggregator can rank it: the name carries
the file's audio language, its resolution and its codec. A dub also says so right after its language, "Jagun Jagun 2
(2026) French Dubbed 1080p H264.mp4", and the original never does, so an aggregator can rank dubs below the original
even when the original's language is one it doesn't know, like Yoruba. People still see that language in the stream's
description. Each file also carries its length, and the original's files
their subtitles in about 14 languages. A film's file carries its size in bytes too, so size limits and bitrate work on
it. An episode's file carries one when your link has a Proteus (see below), or when someone's has sized that episode
already; otherwise it goes out with no size. MovieBox's TV and phone apps give no episode's size, and its website,
which does, refuses Cloudflare's servers.

Pithos sends no headers for apps to add. The CDN answers 429 to a request with a Referer (30 Dec), so a player or proxy
that adds one will not play.

```mermaid
flowchart LR
  app[Your app] -- streams? --> pithos[Pithos]
  pithos --> cinemeta[Cinemeta]
  pithos --> tv[MovieBox TV app]
  pithos -. a title the TV app doesn't list, an episode's sizes .-> proteus[Your Proteus]
  proteus --> phone[MovieBox phone app]
  proteus --> web[MovieBox website]
  app -- plays --> cdn[MovieBox CDN]
```

## Titles the TV app doesn't list, and episode sizes

Some titles are in MovieBox's phone app and website search but in neither the TV app's search nor its browse list,
though the TV app plays them by their id (30 Dec: "The Wedding Party" (2016), "Friends Sex and Games", "October 1").
In a sample of 278 titles, 3 were found this way only. The phone app's API refuses Cloudflare (440) and US networks
(403), and the website's API refuses Cloudflare (429), so Pithos can't search them from where it runs.

[Proteus](https://github.com/miraclx/proteus) can. It is a small relay you run on a computer of yours, on a network
MovieBox answers. Open [pithos.miraclx.workers.dev](https://pithos.miraclx.workers.dev#proteus) (**Configure** on Pithos in Stremio
goes there too), enter the URL and secret Proteus printed under **Your Proteus**, press **Check Proteus first** to see
it find a title, then **Put it in my link**. The link at the top of the page becomes yours, and its Copy, Open in
Stremio and Stremio Web buttons act on it. It looks like `https://pithos.miraclx.workers.dev/c/<token>/manifest.json`;
add it in place of the plain one.
The token is your Proteus URL and secret, sealed so that no one holding the link can read them, and changed by even
one character it no longer opens. Keep the link to yourself all the same: anyone with it can make Pithos ask your
Proteus. Pithos keeps no one's Proteus anywhere else.

With your link, when the TV app has no title of that name (or only a different film of it), Pithos asks MovieBox's
phone app through your Proteus for the title's id. Then it plays the title from the TV app as usual. Only that
search and an episode's sizes (below) go through your computer: playing never does, and once a title is found it is
kept for 7 days like any other, for everyone, so your computer is asked about each title once.

Your link also gets episodes their sizes. MovieBox's website lists every file of an episode with its exact size, one
call for all of them (31 Dec: Snowpiercer S1E1's five sizes are the CDN's own byte counts), but answers Cloudflare
"invalid region". So Pithos asks it through your Proteus, at the same time as it asks the TV app for the files, and
matches each size to the file of the same resolution and path, in the same audio version. Once sized, an episode keeps
its sizes for 7 days, for everyone, so your computer is asked about each episode once (once for each audio version MovieBox has of it), and an episode it has sized shows
its sizes on the plain link too. The answer never waits for sizes: when they aren't in 0.3 s after the files are, the
episode goes out without them, and the sizes it gets later are kept for the next time.

Your computer may be asleep or off. Pithos waits for it about 4 seconds, then answers without the title, and the
search carries on: if it finds the title, the next time someone opens it, it plays. A Proteus that doesn't answer
at all is asked again next time. Everything else plays as usual either way. A link whose token doesn't open (if the
Worker's `CONFIG_KEY` changes) plays as the plain link.

The Workers log has one line for each title found this way (`"pithos":"phone"`) and one for each title found by
neither (`"pithos":"miss"`). With a Proteus, the miss line also says why: the phone app hasn't it either (`none`),
your computer took too long (`slow`), or it didn't answer or turned the secret away (`failed`). Lines from a
person's link say `"link":"proteus"`, or `"link":"unreadable"` when its token didn't open. Each episode's lookup line says
where its sizes came from: `sizes 5 of 5 from proteus 825 ms`, `from memory`, `sizes late` (not in time, kept for next
time) or `sizes failed` (Proteus didn't answer).

## Plan B, if the TV app closes

Not built. The phone app's and the website's play answers have been a short stand-in clip since 25 Dec 2026. Others
get past it in two ways: the real CDN address is in the stand-in's `signCookie` (its `urlprefix=`), and the phone
app's download list (`resource`, with `isVip=true`) lists real files. Both need the phone app's API, so both need a
network MovieBox answers, which Cloudflare isn't: a small relay that carries lookups only, never video.

## Know when MovieBox changes

Every six hours GitHub plays a film and an episode for real (`npm run live`) and the check turns red when a step
breaks, or when a title's best file falls below the best MovieBox has had for it. `PITHOS_URL=<a deployed Pithos> npm
run live` checks a deployed one.

## Run your own

A free Cloudflare account runs it:

    git clone https://github.com/miraclx/pithos && cd pithos
    npx wrangler secret put CONFIG_KEY
    npx wrangler deploy

`CONFIG_KEY` is any long random text. It seals the Proteus links people make on the page; without it Pithos works,
and the page can't make those links.

## Contributing

Run `npm test` before a change (no install needed, Node 20 or newer).

## License

MIT or Apache-2.0, at your option.
