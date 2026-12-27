/* Usage: `node test/render.mjs record` records the live api's answers under test/fixtures/;
   `node test/render.mjs` replays them, renders the key pages and exits 1 on a regression. */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setDefaultResultOrder } from "node:dns";
import { gzipSync, gunzipSync } from "node:zlib";
import { COMMON, DAYS, EPISODE, EPISODE_AT, QUERY, QUERY_LORE, SPEAKER, WS } from "./library.mjs";

setDefaultResultOrder("ipv4first");   // the recorder's host has no IPv6 route

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "fixtures");
const LIVE = process.env.RENDER_LIVE_API ?? "http://127.0.0.1:8000";
const PORT_API = 8811, PORT_SITE = 3111;

const plus = (s) => encodeURIComponent(s).replace(/%20/g, "+");
const recapOf = (extra = "") => `/recap?from=${DAYS.from}&to=${DAYS.to}${extra}`;
const FIRST = "aRy9CKjbMXg", SECOND = "-UoRIMMVnTk", THIRD = "AmWE9-s3g4A", NEWEST = "jBURVJcu7tk";

const PAGES = [
  // the newest episode is Mon 17 Oct, so the week is that Monday alone
  { path: "/", must: ["Latest <!-- -->videos", 'class="ld-teaser ld-line"', 'class="rc-teaser"', "1 episode", "27 minutes",
                      "17 Oct to 17 Oct", 'href="/recap">Open the recap', 'href="/recap#s2"'],
    // a thread runs through two episodes at least, so a week of one has no chips
    mustNot: ['class="dk-moments"', 'class="dk"', 'class="rc-teaser-threads"'], mustNotSee: [" 0 hours"] },
  { path: "/recap", recap: true, slides: 3,
    must: [">The week</p>", "Mon 17 Oct to Mon 17 Oct.", ">Week of 17 Oct</a>", 'id="rc-threads-h"',
           "27 minutes of show", `href="/w/${NEWEST}"`, "That&#x27;s the week"],
    mustNot: ['href="/w/a0JXDrSnztw"', ">Last 7 days<"] },
  { path: recapOf(), recap: true, slides: 5,
    must: ['<details class="rc-more"><summary>More filters', 'aria-current="page" href="/recap">Recap</a>',
           'class="dk"', 'aria-roledescription="carousel"', 'class="dk-track"',
           'id="s1"', ">These days</p>", 'class="dk-mosaic"', 'href="#s2"', "Start the recap",
           "Running through these days", 'class="rc-thread cover"', 'href="/lore/',
           'class="rs-gcast"', 'class="rs-face',
           'id="s5"', "That&#x27;s these days", 'href="#s1">Back to the start', ">All episodes</a>", ">Search the archive</a>"],
    mustNotSee: ["(October 1954)"],
    before: [['id="s1"', `href="/w/${FIRST}"`], [`href="/w/${FIRST}"`, `href="/w/${SECOND}"`],
             [`href="/w/${SECOND}"`, `href="/w/${THIRD}"`], [`href="/w/${THIRD}"`, 'id="s5"'],
             ['href="/people">People</a>', 'href="/recap">Recap</a>']] },
  { path: "/recap?period=month", recap: true, slides: 3,
    must: [">The month</p>", "Running this month", "That&#x27;s the month", 'class="rc-strip dense"'] },
  { path: recapOf("&who=Lady+Beryl"), recap: true,
    must: ['<details class="rc-more" open=""><summary>More filters<span class="on">1 on</span>', "Nothing in this episode matches",
           `class="chip" aria-current="true" href="/recap?period=dates&amp;from=${DAYS.from}&amp;to=${DAYS.to}">Lady Beryl`] },
  { path: `/api/proxy/${WS}/search?q=${QUERY}&mode=words&limit=30`, json: true, must: ['"results"', '"lines"'] },
  { path: `/api/proxy/${WS}/admin/lore/import`, status: 404 },
  { path: "/?q=a+man+is+wrongly+accused+and+Holmes+proves+he+is+innocent&mode=words",
    must: ['class="rs-fallback"', "Nothing has all these words", "Closest in meaning to"],
    mustNot: ["Nothing matched.", "said out loud", 'class="rs-suggest"'] },
  /* a one-word miss is a typo or an invented name: no fallback */
  { path: "/?q=xyzzyville&mode=words", must: ["Nothing matched."], mustNot: ['class="rs-fallback"'] },
  { path: `/?q=${QUERY}&mode=words`,
    must: [">words</button>", ">description</button>", "Seen and heard", "over the years", 'name="robots" content="noindex, follow"',
           'class="rs-lore"', `href="/lore/${QUERY_LORE.slug}"`, "Comes up in <b>8 episodes</b>", "Everything about it", "Searching the archive"],
    mustNot: ['class="rs-suggest"'],
    before: [['class="searchbar', "Searching the archive"], ["Searching the archive", 'class="rs-range"'], ['class="rs-lore"', 'class="rs-range"']] },
  { path: "/?q=murder&mode=words", must: ['class="rs-showmore"', "Show more", 'href="/?q=murder&amp;mode=words&amp;more=1"'] },
  { path: "/?q=murder&mode=words&more=1", must: ["That is everything"], mustNot: ['class="rs-showmore"', "fits on one page"] },
  { path: "/favicon.ico", type: "image/" },
  { path: "/apple-touch-icon.png", type: "image/png" },
  { path: "/apple-touch-icon-152x152-precomposed.png", type: "image/png" },
  { path: "/not-a-workspace.png", status: 404, quiet: "not-a-workspace" },
  { path: "/sitemap.xml", must: ["<urlset", "/w/", "/p/", "/lore/"] },
  { path: "/robots.txt", must: ["Disallow: /?q=", "Allow: /api/proxy/*/frame/", "Disallow: /api/",
                                 "Disallow: /browse?", "User-Agent: MJ12bot", "User-Agent: AhrefsBot"] },
  { path: "/people", must: ["pl-tile", "<title>People - Sherlock Holmes</title>"], people: true },
  { path: `/p/${encodeURIComponent(SPEAKER)}`, must: ["hours spoken", "Talked about", "Says most", "First words", "Latest words"] },
  { path: "/stats", must: ["stat", "What the archive knows", "Most often in an episode together"] },
  { path: "/thread", must: ["One thing, over the years", 'class="searchbar'] },
  { path: `/thread?q=${QUERY}`, must: ["First said", "Who says it", "th-reading", "rs-time"], mustNotSee: ["(t="], thread: true },
  { path: "/about", must: ["How it is made", ">promythium</a>"], mustNot: ["Contact", "Support"] },
  { path: "/lore", must: ["What this archive is made of", "br-canvas", "br-svg", "br-n", "Carrying the most", 'rel="canonical"',
                           ">Person<", "generated by an AI model"],
    // no reading pass is recorded for this library, so nothing claims one is under way
    mustNot: ['class="searchbar', "Work in progress"],
    before: [["What this archive is made of", "lore-loading"], ["lore-loading", "br-svg"]] },
  { path: `/lore/${QUERY_LORE.slug}`, must: ["Lore", "Where it happens", "br-mom", "br-chip", 'rel="canonical"', 'property="og:image"', "/frame/"],
    mustNot: ["No moment written down yet"], mustNotSee: ["(t="] },
  { path: `/w/${EPISODE}`, must: ["Episode map", "Every word, in order", "ep-turn", "ep-scene-shot", "ep-when", "ep-strip"],
    mustNot: ['class="ep-actbar"', 'class="act '] },
  { path: "/browse", must: ["The Red Headed League", "The Case of Lady Beryl"] },
  { path: `/m/${EPISODE}@${EPISODE_AT}.00`, must: ["One moment, in context", 'class="turn"', "Share this moment",
                                        "Download image", '/card?v=2" download=', "/card?v=2"],
    before: [['<section class="mo-share"', 'class="turn"']] },
  { path: `/w/${EPISODE}?q=${plus(COMMON)}`, must: ["ep-nav", "ep-strip-hit", "found"] },
  { path: `/w/${EPISODE}?q=${plus(COMMON)}&t=${EPISODE_AT}`, must: ["ep-nav", "ep-turn", " found", "data-occ"] },
  { path: `/w/${EPISODE}?t=${EPISODE_AT}`, must: ["ep-nav", "ep-turn"] },
  { path: `/w/${EPISODE}?who=${plus(SPEAKER)}`, must: ["ep-nav", "ep-turn", "following", "ep-cast"] },
];

const key = (url) => createHash("sha256").update(url).digest("hex").slice(0, 24);
const visible = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&[a-z]+;|&#\d+;/gi, " ");

function fixtureServer(record) {
  const index = existsSync(join(FIXTURES, "index.json")) ? JSON.parse(readFileSync(join(FIXTURES, "index.json"), "utf8")) : {};
  const server = createServer(async (req, res) => {
    const url = req.url;
    const k = key(url);
    const file = join(FIXTURES, `${k}.json`);
    if (record && index[url]) {
      // already recorded: serve it, so a second pass only fills the gaps a refused fetch left
      const raw = readFileSync(join(FIXTURES, index[url].file));
      res.writeHead(index[url].status, { "content-type": index[url]["content-type"] }); res.end(index[url].file.endsWith(".gz") ? gunzipSync(raw) : raw); return;
    }
    if (record) {
      let upstream;
      try {
        upstream = await fetch(`${LIVE}${url}`, { headers: { "user-agent": "promythium-eval/1" } });
      } catch (err) {
        console.error(`record: ${url}: ${err.message}`);
        res.writeHead(502, { "content-type": "application/json" }); res.end("{}"); return;
      }
      const status = upstream.status;
      const body = Buffer.from(await upstream.arrayBuffer());
      const ct = upstream.headers.get("content-type") ?? "application/json";
      if (status === 200 && ct.includes("json")) {
        writeFileSync(`${file}.gz`, gzipSync(body));
        index[url] = { file: `${k}.json.gz`, status, "content-type": ct };
        writeFileSync(join(FIXTURES, "index.json"), JSON.stringify(index, null, 1));
      }
      res.writeHead(status, { "content-type": ct }); res.end(body); return;
    }
    const hit = index[url];
    if (!hit) { res.writeHead(404, { "content-type": "application/json" }); res.end(JSON.stringify({ detail: `no fixture for ${url}` })); return; }
    const raw = readFileSync(join(FIXTURES, hit.file));
    res.writeHead(hit.status, { "content-type": hit["content-type"] }); res.end(hit.file.endsWith(".gz") ? gunzipSync(raw) : raw);
  });
  return new Promise((ok) => server.listen(PORT_API, "127.0.0.1", () => ok(server)));
}

let siteLog = () => "";

async function withSite(fn) {
  // `next start` caches every api answer under .next/cache between runs, so a changed fixture would never be read
  rmSync(join(HERE, "..", ".next", "cache", "fetch-cache"), { recursive: true, force: true });
  // a stale server from an earlier run on this port would answer the probe below and every read would time out
  try { await fetch(`http://localhost:${PORT_SITE}/robots.txt`); throw new Error(`port ${PORT_SITE} is already taken; kill the stale next-server first`); }
  catch (err) { if (!(err instanceof TypeError)) throw err; }
  // the binary itself, in its own process group: through `npx` SIGTERM stopped only the wrapper and the server lived on
  const site = spawn(process.execPath, [join(HERE, "..", "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT_SITE)], {
    cwd: join(HERE, ".."), env: { ...process.env, PROMYTHIUM_API: `http://127.0.0.1:${PORT_API}`, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "pipe", "pipe"], detached: true,
  });
  let log = ""; site.stdout.on("data", (d) => { log += d; }); site.stderr.on("data", (d) => { log += d; });
  siteLog = () => log;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    try { const r = await fetch(`http://localhost:${PORT_SITE}/robots.txt`); if (r.ok) break; } catch { }
    await new Promise((r) => setTimeout(r, 500));
  }
  try { return await fn(); } finally {
    try { process.kill(-site.pid, "SIGTERM"); } catch { site.kill("SIGTERM"); }
    if (process.env.RENDER_DEBUG) console.error(log.slice(-2000));
  }
}

async function render(path) {
  const r = await fetch(`http://localhost:${PORT_SITE}${path}`, { redirect: "follow" });
  return { status: r.status, type: r.headers.get("content-type") ?? "", html: await r.text() };
}

/* A streamed page as the browser assembles it, so a check reads the page a reader sees, not its arrival order. */
function streamed(html) {
  // the ids are base 36 ("S:9", then "S:a"), not digits only
  const seg = new Map([...html.matchAll(/<div hidden id="S:([0-9a-z]+)">([\s\S]*?)<\/div><script>/g)].map((m) => [m[1], m[2]]));
  let out = html;
  for (let i = 0; i < 8 && /<template id="P:[0-9a-z]+"><\/template>/.test(out); i++) {
    out = out.replace(/<template id="P:([0-9a-z]+)"><\/template>/g, (t, n) => seg.get(n) ?? t);
  }
  return out;
}

function check(page, html) {
  const problems = [];
  const text = visible(html);
  for (const bad of ["NaN", "undefined", "null", "[object Object]", "Infinity"]) {
    const m = text.match(new RegExp(`(^|[\\s(>·])${bad.replace(/[[\]]/g, "\\$&")}([\\s)<·,.]|$)`));
    if (m) problems.push(`visible text carries "${bad}"`);
  }
  const rows = page.people
    ? [...html.matchAll(/href="[^"]*\/p\/([^"?#]+)"[^>]*class="pl-tile"/g)].map((m) => decodeURIComponent(m[1]))
    : [...html.matchAll(/class="rs-person[^"]*"[^>]*href="[^"]*\/p\/([^"?#]+)"/g)].map((m) => decodeURIComponent(m[1]));
  const dupes = rows.filter((n, i) => rows.indexOf(n) !== i);
  if (dupes.length) problems.push(`people listed twice: ${[...new Set(dupes)].slice(0, 5).join(", ")}`);
  const raw = text.match(/\b\d+\.\d{3,}\b/g);
  if (raw) problems.push(`unformatted numbers: ${raw.slice(0, 3).join(", ")}`);
  /* scoped to `th-mo-text`: the page carries marks elsewhere, so a bare `<mark>` check passes with the excerpts unmarked */
  if (page.thread) {
    const spans = [...html.matchAll(/class="th-mo-text"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]);
    if (!spans.length) problems.push("no timeline excerpts rendered");
    else if (!spans.some((t) => t.includes("<mark>"))) {
      problems.push("timeline excerpts do not mark the phrase");
    }
  }

  if (page.path.startsWith("/m/")) {
    const who = [...html.matchAll(/class="who([^"]*)"[^>]*>(?:<!--[^>]*-->)?([^<]{0,40})/g)]
      .map((m) => (m[1].includes("unknown") ? "(nobody)" : m[2].trim()));
    const twice = who.findIndex((w, i) => i > 0 && w === who[i - 1]);
    if (twice > 0) problems.push(`"${who[twice]}" is listed on two rows in a row`);
  }
  // the EPISODE page: `/?q=` is the site's own search and has no navigator
  if (page.path.startsWith("/w/") && page.path.includes("?q=")) {
    const said = text.match(/(?:(\d+) of )?(\d+) found/);
    if (!said) problems.push("the navigator does not count what it found");
    else if (Number(said[2]) === 0) problems.push("the query found nothing in the words");
    const marks = (html.match(/class="ep-strip-hit/g) ?? []).length;
    if (said && Number(said[2]) > 0 && marks < 1) problems.push("occurrences are counted but not marked on the strip");
  }
  /* what is marked is the letters TYPED, contiguous, not each word of the query on its own */
  if (page.path.startsWith("/w/") && page.path.includes("?q=")) {
    const want = decodeURIComponent((page.path.match(/[?&]q=([^&]*)/) ?? [, ""])[1]).replace(/\+/g, " ");
    const bad = [...html.matchAll(/<mark>([^<]*)<\/mark>/g)]
      .map((m) => m[1]).filter((m) => m.toLowerCase() !== want.toLowerCase());
    if (bad.length) problems.push(`marked "${bad[0]}" for a query of "${want}"`);
  }
  const asked = Number((page.path.match(/[?&]t=(\d+)/) ?? [, 0])[1]);
  if (asked > 0) {
    const first = Number((html.match(/data-t="([\d.]+)"/) ?? [, -1])[1]);
    if (first < 0) problems.push("no turns rendered for a link with a time");
    else if (first < asked - 600 || first > asked + 600) {
      problems.push(`a link asking for ${asked}s rendered from ${first}s`);
    }
  }
  const only = decodeURIComponent((page.path.match(/[?&]who=([^&]*)/) ?? [, ""])[1])
    .split(",").filter(Boolean).map((s) => s.replace(/\+/g, " "));
  // the EPISODE page's filter: `/recap?who=` narrows points, not turns
  if (only.length && page.path.startsWith("/w/")) {
    const voices = [...html.matchAll(/class="ep-turn([^"]*)"([\s\S]*?)(?=class="ep-turn|<\/section>)/g)]
      .map(([, cls, body]) => (cls.includes("nameless") ? "(nameless)"
        : (body.match(/<b[^>]*>([^<]{1,40})/) ?? [, ""])[1].trim()));
    const strays = [...new Set(voices.filter((v) => v && !only.includes(v)))];
    if (voices.length === 0) problems.push(`no turns shown for who=${only.join(",")}`);
    if (strays.length) problems.push(`who=${only.join(",")} still shows ${strays.slice(0, 3).join(", ")}`);
  }
  /* nothing is "current" until the reader steps, and a link carrying a time has stepped */
  if (page.path.startsWith("/w/") && page.path.includes("?q=")) {
    const here = (html.match(/class="ep-turn[^"]*\bhere\b/g) ?? []).length;
    const wants = /[?&]t=\d+/.test(page.path);
    if (wants && here !== 1) problems.push(`${here} turns marked as current for a link with a time`);
    if (!wants && here !== 0) problems.push(`${here} turns marked as current before the reader stepped`);
    if (!wants && !/\d+ found/.test(text)) problems.push("the count does not say what it found");
    if (wants && !/\d+ of \d+ found/.test(text)) problems.push("a link with a time shows no position");
  }
  if (page.path.includes(`q=${plus(COMMON)}`)) {
    const said = Number((text.match(/(?:\d+ of )?(\d+) found/) ?? [, 0])[1]);
    const lines = (html.match(/class="ep-strip-hit/g) ?? []).length;
    if (!said) problems.push("no occurrences counted");
    else if (lines && said <= lines) {
      problems.push(`${said} counted for ${lines} marked lines -- lines, not occurrences`);
    }
  }
  /* filtering by voice is about who SAID it, so the unnamed runs folded in for readability come out again */
  if (page.path.includes("who=")) {
    const left = (html.match(/class="ep-unnamed"/g) ?? []).length;
    if (left) problems.push(`${left} unnamed runs still shown under a voice filter`);
  }
  /* on the episode page a fragment nobody named leads the FOLLOWING voice's paragraph as a dimmed run */
  if (page.path.startsWith("/w/") && !page.path.includes("who=")) {
    const all = (html.match(/class="ep-turn/g) ?? []).length;
    const alone = (html.match(/class="ep-turn[^"]*nameless"/g) ?? []).length;
    const folded = (html.match(/class="ep-unnamed"/g) ?? []).length;
    if (all > 10 && folded < 5) problems.push(`no unnamed runs are folded into a voice (${folded})`);
    if (all > 10 && alone > all * 0.2) {
      problems.push(`${alone} of ${all} turns stand alone as nameless -- the fold is not happening`);
    }
  }
  const items = !page.recap ? [] : [...streamed(html).matchAll(/<ol class="dk-moments">([\s\S]*?)<\/ol>/g)].flatMap((m) => m[1].split("<li").slice(1))
      .filter((li) => !li.includes('<template id="P:'));
  if (page.recap) {
    if (!items.length) problems.push("no points rendered");
    const at = items.map((li) => /<a href="\/m\/([^"%]+)%40(\d+)\.\d\d"/.exec(li));
    const unlinked = at.filter((m) => !m).length;
    if (unlinked) problems.push(`${unlinked} points without a moment link`);
    const framed = items.filter((li, i) => at[i] && li.includes(`src="/api/proxy/${WS}/frame/${at[i][1]}/${at[i][2]}"`)).length;
    if (framed !== items.length) problems.push(`${items.length - framed} of ${items.length} points without the frame at their second`);
  }
  if (page.slides) {
    const slides = (html.match(/<article class="dk-slide" id="s\d+" aria-roledescription="slide"/g) ?? []).length;
    if (slides !== page.slides) problems.push(`${slides} slides, not ${page.slides}`);
    const lines = (html.match(/<p class="rc-line">/g) ?? []).length;
    if (lines !== page.slides - 2) problems.push(`${lines} episode lines for ${page.slides - 2} episode slides`);
  }
  for (const must of page.must) if (!html.includes(must)) problems.push(`missing: "${must}"`);
  for (const bad of page.mustNot ?? []) if (html.includes(bad)) problems.push(`present but must not be: "${bad}"`);
  for (const [first, then] of page.before ?? []) {
    const a = html.indexOf(first), b = html.indexOf(then);
    if (a < 0 || b < 0 || a > b) problems.push(`"${first}" must stream before "${then}" (at ${a} and ${b})`);
  }
  /* against the visible text: a client component's props travel in the script payload, so the raw
     quote is in the HTML however well it renders */
  for (const bad of page.mustNotSee ?? []) if (text.includes(bad)) problems.push(`visible but must not be: "${bad}"`);
  return problems;
}

const mode = process.argv[2] ?? "test";
const server = await fixtureServer(mode === "record");
let failed = 0;
await withSite(async () => {
  /* RENDER_ONLY=<path> renders one page, so a new page's fixtures are recorded without changing every other page's */
  const only = process.env.RENDER_ONLY;
  for (const page of only ? PAGES.filter((p) => p.path === only) : PAGES) {
    const before = siteLog().length;
    const { status, type, html } = await render(page.path);
    const want = page.status ?? 200;
    const own = (p) => (p.must ?? []).filter((m) => !html.includes(m)).map((m) => `missing: "${m}"`);
    const problems = status !== want ? [`HTTP ${status}, want ${want}`]
      : want !== 200 || page.type ? [] : page.json ? own(page) : check(page, html);
    if (page.type && !type.startsWith(page.type)) problems.push(`content-type ${type}, want ${page.type}`);
    // an error is printed as the render ends, so give it a moment to arrive
    if (page.quiet) {
      await new Promise((ok) => setTimeout(ok, 400));
      if (siteLog().slice(before).includes(page.quiet)) problems.push(`the server logged "${page.quiet}"`);
    }
    if (mode === "record") { console.log(`${status} ${page.path}  (${(html.length / 1024).toFixed(0)} KB)`); continue; }
    if (problems.length) { failed++; console.log(`FAIL ${page.path}\n  - ${problems.join("\n  - ")}`); }
    else console.log(`ok   ${page.path}`);
  }
});
server.close();
if (mode === "record") console.log(`recorded ${readdirSync(FIXTURES).length - 1} fixtures`);
export {};
process.exit(failed ? 1 : 0);
