# promythium-archive

**A searchable archive for any collection of recordings**: a podcast, a lecture
series, a family's tapes. Find what was said, who said it and who was on screen,
and jump to the exact moment.

Nothing in it is tied to one subject. The name, the people and the pages come
from your [promythium](https://github.com/fuscoantonio/promythium) workspace,
which transcribes, recognizes and indexes the recordings; the colors and texts
are [settings](#make-it-yours).

![Search results, grouped by episode on a timeline, with who was seen and heard](docs/search.jpg)

| | |
|---|---|
| ![The home page with the latest episodes](docs/home.jpg) | ![An episode: who speaks and who is on camera, minute by minute](docs/episode.jpg) |
| ![The transcript, with who is speaking](docs/transcript.jpg) | ![One person: first and latest words, appearances by year](docs/person.jpg) |
| ![The recurring stories and how they connect](docs/lore.jpg) | ![A word over the years, and who says it](docs/thread.jpg) |
| ![Frames found by describing the picture](docs/scenes.jpg) | ![Statistics](docs/stats.jpg) |
| ![What happened in an episode, section by section](docs/sections.jpg) | ![Everyone the archive knows, with how long they were heard and seen](docs/people.jpg) |

The pictures are an example: the site pointed at the 1954 *Sherlock Holmes*
television series, which is in the public domain. They use the amber theme; there
are also green, the default, and violet, each in dark and light.

## What it does

| | |
|---|---|
| **Search** | by meaning, by words or by exact phrase, with results grouped by episode on a timeline; filtered by who is speaking and by year |
| **Episodes** | the transcript with its speakers, chapters, who is heard and seen when, and what is on screen |
| **People** | everyone named in the archive: hours spoken, appearances by year, who they appear with, what they say most |
| **On screen** | search by what a picture shows, or by a picture of your own, and by text that was on screen |
| **Statistics** | how often a word is said, over time and by whom |
| **Summaries, lore and recaps** | when promythium has a language model connected: what each part of an episode is about, the recurring stories and how they connect, and a recap of any period |
| **Sharing** | every moment has its own address, with a picture for chats and social sites |

A page with nothing to show is left out, so it works from the first episode.

## Run it

You need Node 24 and a running promythium service with a workspace that holds
something: its
[first video](https://github.com/fuscoantonio/promythium/blob/main/docs/first-video.md)
page gets you there on one machine. Only a public workspace is shown.

```bash
git clone https://github.com/fuscoantonio/promythium-archive.git && cd promythium-archive
cp .env.example .env        # name your workspace in it
npm install
npm run build && npm start  # http://localhost:3000
```

Or as a container, with the same `.env`:

```bash
docker build -t promythium-archive .
docker run -d -p 3000:3000 -e PROMYTHIUM_API=http://promythium:8000 promythium-archive
```

## Make it yours

The archive's name and the line beside it are the name and description of its
workspace, set in promythium. The rest is in [`.env.example`](.env.example): the
colors (green, violet or amber; your own palette goes in `app/globals.css`), the site's address, the About text, a contact, a support link, a credit on shared pictures. All of it is
optional, and read when the site is built. The icon is `app/icon.svg`, with `favicon.ico` and
`apple-touch-icon.png` in `public/`: put yours there.

Visitors get dark or light by their own choice, dark in the evening, or what
their system says.

Recordings play from where they were published: a YouTube video plays in the
page. An uploaded file shows its transcript and its pictures, and does not play
here, because promythium hands out recordings only from private workspaces.

## Tests

```bash
npm run build
npm test
```

- `npm run test:units`: the pure functions.
- `npm run test:render`: every page drawn from recorded answers of a real
  service (`test/fixtures`, an archive of the 1954 *Sherlock Holmes* series,
  in the public domain). To record them again, empty `test/fixtures`, then run
  `npm run test:render:record` and `node test/browser.mjs record`.
- `npm run test:browser`: the same pages driven in playwright's Chromium. It
  needs a browser, so CI does not run it.

## License

[Apache License 2.0](LICENSE). [Contributing](CONTRIBUTING.md) ·
[Security](SECURITY.md)
