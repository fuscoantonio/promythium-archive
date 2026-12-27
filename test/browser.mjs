/* Usage: `node test/browser.mjs` replays the recorded answers; with `record` it also asks
   RENDER_LIVE_API for what is missing and keeps it under test/fixtures/. Run render.mjs's first. */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { CHAPTER, CHAPTER_ABSENT, COMMON, DAYS, EPISODE, MANY_DAYS, OTHER_QUERY, QUERY, WS } from "./library.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIX = join(HERE, "fixtures");
const PORT_API = 8821, PORT_SITE = 3121;
/* The default Recap week holds one episode; the deck's checks need several slides. */
const RECAP = `/recap?from=${DAYS.from}&to=${DAYS.to}`;
const plus = (q) => encodeURIComponent(q).replace(/%20/g, "+");
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || undefined;

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const index = JSON.parse(readFileSync(join(FIX, "index.json"), "utf8"));
const LIVE = process.argv[2] === "record" ? process.env.RENDER_LIVE_API ?? "http://127.0.0.1:8000" : null;
const ABSENT = `/transcript?start=${Math.floor(CHAPTER_ABSENT / 600) * 600}&`;
const api = createServer(async (req, res) => {
  if (LIVE && !index[req.url] && !req.url.includes(ABSENT)) {
    const r = await fetch(LIVE + req.url).catch(() => null);
    const ct = r?.headers.get("content-type") ?? "";
    if (r?.status === 200 && ct.includes("json")) {
      const file = `${createHash("sha256").update(req.url).digest("hex").slice(0, 24)}.json.gz`;
      writeFileSync(join(FIX, file), gzipSync(Buffer.from(await r.arrayBuffer())));
      index[req.url] = { file, status: 200, "content-type": ct };
      writeFileSync(join(FIX, "index.json"), JSON.stringify(index, null, 1));
    }
  }
  const hit = index[req.url];
  if (!hit) { res.writeHead(404, { "content-type": "application/json" }); res.end(`{"detail":"no fixture for ${req.url}"}`); return; }
  const raw = readFileSync(join(FIX, hit.file));
  res.writeHead(hit.status, { "content-type": hit["content-type"] });
  res.end(hit.file.endsWith(".gz") ? gunzipSync(raw) : raw);
});
await new Promise((ok) => api.listen(PORT_API, "127.0.0.1", ok));

/* a site left on the port by a crashed run would be tested in place of this build */
try {
  await fetch(`http://localhost:${PORT_SITE}/robots.txt`, { signal: AbortSignal.timeout(1000) });
  api.close();
  console.log(`  FAIL port ${PORT_SITE} is taken: a site from an earlier run is still up; stop it first`);
  process.exit(1);
} catch { /* free, as it should be */ }
// `next start` caches every api answer
rmSync(join(ROOT, ".next", "cache", "fetch-cache"), { recursive: true, force: true });
const site = spawn(process.execPath,
  [join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT_SITE)],
  { cwd: ROOT, env: { ...process.env, PROMYTHIUM_API: `http://127.0.0.1:${PORT_API}`, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "ignore", detached: true });
const t0 = Date.now();
let up = false;
while (Date.now() - t0 < 60000) {
  try { const r = await fetch(`http://localhost:${PORT_SITE}/robots.txt`); if (r.ok) { up = true; break; } } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
async function readdirSources(...roots) {
  const out = [];
  for (const root of roots) {
    for (const e of await readdir(root, { withFileTypes: true, recursive: true })) {
      if (!e.isFile() || !/\.tsx?$/.test(e.name)) continue;
      out.push(await readFile(join(e.parentPath ?? e.path, e.name), "utf8"));
    }
  }
  return out;
}

const stop = () => { api.close(); try { process.kill(-site.pid, "SIGTERM"); } catch { site.kill("SIGTERM"); } };
if (!up) { stop(); console.log("  FAIL the site did not come up"); process.exit(1); }

/* this workstation has no system NSS or ALSA; the libraries Chromium needs
   were unpacked under ~/.cache/pwlibs, and are used when they are there */
const LIBS = `${process.env.HOME}/.cache/pwlibs/root/usr/lib/x86_64-linux-gnu`;
const b = await chromium.launch({
  executablePath: CHROME,
  env: existsSync(LIBS) ? { ...process.env, LD_LIBRARY_PATH: [LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") } : process.env,
}).catch((e) => { stop(); throw e; });
/* Each part opens its own pages, so a few run side by side. */
const PARTS = [
async () => {
  /* Now and then hydration fails and React draws the whole document again: here every time, by changing a tag. */
  const p = await b.newPage({ colorScheme: "light" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => localStorage.setItem("theme", "dark"));
  await p.route(`http://localhost:${PORT_SITE}/`, async (route) => {
    const res = await route.fetch();
    const html = await res.text();
    await route.fulfill({ response: res, body: html.replace('<header class="site">', '<section class="site">') });
  });
  await p.goto(`http://localhost:${PORT_SITE}/`, { waitUntil: "networkidle" });
  check("the reader's dark theme survives React drawing the page again",
    [errors.some((e) => /#418/.test(e)), await p.evaluate(() => document.documentElement.dataset.theme ?? null)], [true, "dark"]);
  await p.close();
},
async () => {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await p.goto(`http://localhost:${PORT_SITE}/w/${EPISODE}?q=${plus(COMMON)}`, { waitUntil: "networkidle", timeout: 60000 });
  const box = p.locator(".ep-nav input").first();
  await box.click();
  const look = () => p.evaluate(() => {
    const filled = [...document.querySelectorAll("mark[data-occ]")];
    const r = filled[0]?.getBoundingClientRect();
    const said = document.querySelector(".ep-nav-count")?.textContent ?? "";
    return {
      n: Number((said.match(/(\d+) of \d+/) ?? [, 0])[1]),
      filled: filled.length,
      marks: document.querySelectorAll(".ep-words mark").length,
      onScreen: r ? r.top > 0 && r.bottom < window.innerHeight : false,
      mid: r ? Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2) < 220 : false,
    };
  });

  const walk = [];
  for (let i = 0; i < 8; i += 1) {
    await box.press("Enter");
    await p.waitForTimeout(700);
    walk.push(await look());
  }
  check("pressing Enter walks the occurrences one at a time",
    walk.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8]);
  check("exactly one match is filled, whichever turn it is in",
    walk.map((s) => s.filled), [1, 1, 1, 1, 1, 1, 1, 1]);
  check("and there are other matches on screen to be told apart from",
    walk.every((s) => s.marks > 1), true);
  check("the filled match is on screen every time", walk.map((s) => s.onScreen),
    [true, true, true, true, true, true, true, true]);
  check("and roughly centred", walk.every((s) => s.mid), true);

  const back = [];
  for (let i = 0; i < 3; i += 1) {
    await box.press("Shift+Enter");
    await p.waitForTimeout(700);
    back.push((await look()).n);
  }
  check("shift+Enter walks back down", back, [7, 6, 5]);

  /* Asserted on what is on screen, never on the clock: a jump sets the clock to its target the moment it
     starts, and the window near the target loads either way, so only the viewport tells the two apart. */
  const seenAt = (t) => p.evaluate((want) => {
    const near = [...document.querySelectorAll("[data-t]")]
      .filter((e) => Math.abs(Number(e.dataset.t) - want) < 120);
    return {
      rendered: near.length > 0,
      onScreen: near.some((e) => {
        const r = e.getBoundingClientRect();
        return r.bottom > 0 && r.top < window.innerHeight;
      }),
      y: Math.round(window.scrollY),
    };
  }, t);

  const ok = CHAPTER;
  const was = (await seenAt(ok)).y;
  await p.selectOption(".ep-nav-ch", String(ok));
  await p.waitForTimeout(2500);
  const got = await seenAt(ok);
  check("a chapter jump puts ITS OWN chapter on screen, with a phrase still typed",
    [got.rendered, got.onScreen, got.y !== was], [true, true, true]);
  /* A chapter jump lands on the scene card carrying the title, and the sticky bar is 82 px tall, so
     a card at top 0 is underneath it. */
  const title = await p.evaluate(() => {
    const nav = document.querySelector(".ep-nav").getBoundingClientRect();
    const card = [...document.querySelectorAll(".ep-scene")]
      // any heading level: the tag is a semantic choice
      .map((e) => ({ text: e.querySelector("h1,h2,h3,h4")?.textContent ?? "", r: e.getBoundingClientRect() }))
      .find((c) => c.r.bottom > nav.bottom && c.r.top < window.innerHeight);
    return card ? { shown: card.text, top: Math.round(card.r.top - nav.bottom) } : null;
  });
  check("a chapter jump shows the chapter's own title, clear of the bar",
    title !== null && title.shown.length > 0 && title.top >= 0 && title.top < 120, true);

  /* This chapter's window is deliberately absent from the fixtures. */
  const absent = CHAPTER_ABSENT;
  const parked = (await seenAt(absent)).y;
  await p.selectOption(".ep-nav-ch", String(absent));
  await p.waitForTimeout(2500);
  const stayed = await seenAt(absent);
  check("a jump whose window cannot load waits rather than landing somewhere else",
    [stayed.rendered, stayed.y === parked], [false, true]);

  /* Measured as height, not as distinct tops: the row aligns on the baseline, so children of different
     heights sit at slightly different tops on the same visual row. */
  const wrapped = await p.evaluate(() => {
    const row = document.querySelector(".ep-nav-row");
    const kids = [...row.children].filter((e) => getComputedStyle(e).display !== "none");
    const tallest = Math.max(...kids.map((e) => e.getBoundingClientRect().height));
    return { row: Math.round(row.getBoundingClientRect().height), tallest: Math.round(tallest) };
  });
  check("the navigator bar stays on one row",
    wrapped.row <= wrapped.tallest + 4, true);
},
async () => {
  /* On its own page: the checks above leave window 0 unloaded, so the first rendered turn would not be
     0:00. The threshold is measured against 0:00's own position, not a fixed pixel count. */
  const top = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await top.goto(`http://localhost:${PORT_SITE}/w/${EPISODE}`, { waitUntil: "networkidle", timeout: 60000 });
  await top.waitForTimeout(800);

  const start = await top.evaluate(() => {
    const f = document.querySelector("[data-t]");
    return f ? { t: Number(f.dataset.t), y: Math.round(f.getBoundingClientRect().top + window.scrollY) } : null;
  });
  check("the page opens with 0:00 itself loaded, below the head -- so the rule has the right thing to measure",
    start !== null && start.t < 600 && start.y > 0, true);

  const opacity = () => top.evaluate(() => {
    const el = document.querySelector(".ep-top");
    return el ? getComputedStyle(el).opacity !== "0" : null;
  });
  const shownAt = async (y) => {
    await top.evaluate((to) => window.scrollTo(0, to), y);
    await top.waitForTimeout(500);
    return opacity();
  };

  const atTop = await top.evaluate(() => {
    const el = document.querySelector(".ep-top");
    return el ? { there: true, shown: getComputedStyle(el).opacity !== "0", tab: el.tabIndex } : null;
  });
  check("at the top there is nothing to go back from, so the button is not offered",
    atTop && [atTop.there, atTop.shown, atTop.tab], [true, false, -1]);

  check("0:00 just above the fold is close enough to scroll back to, so it is still not offered",
    await shownAt(start.y + 80), false);

  const vh = await top.evaluate(() => window.innerHeight);
  check("a full screen past 0:00, it is offered", await shownAt(start.y + vh + 300), true);

  const offered = await top.evaluate(() => {
    const el = document.querySelector(".ep-top");
    const r = el.getBoundingClientRect();
    return { tab: el.tabIndex, label: el.getAttribute("aria-label") ?? "", text: el.textContent,
             right: Math.round(window.innerWidth - r.right),
             bottom: Math.round(window.innerHeight - r.bottom) };
  });
  check("...reachable, labelled, and in the bottom right",
    [offered.tab, offered.label.length > 0, offered.text.includes("0:00"),
     offered.right >= 8 && offered.right < 60, offered.bottom >= 8 && offered.bottom < 60],
    [0, true, true, true, true]);

  /* The landing is the whole point: the transcript loads in windows, so a
     button wired to `scrollTo(0, 0)` sits at the top of whatever is LOADED
     and looks right while showing the wrong minute. */
  const before = await top.evaluate(() => Math.round(window.scrollY));
  await top.click(".ep-top");
  await top.waitForTimeout(2500);
  const landed = await top.evaluate(() => {
    const near = [...document.querySelectorAll("[data-t]")].slice(0, 1).filter((e) => Number(e.dataset.t) < 600);
    return { rendered: near.length > 0,
             onScreen: near.some((e) => { const r = e.getBoundingClientRect();
                                          return r.bottom > 0 && r.top < window.innerHeight; }),
             y: Math.round(window.scrollY) };
  });
  check("pressing it lands on 0:00 itself, not merely at the top of what is loaded",
    [landed.rendered, landed.onScreen, landed.y < before], [true, true, true]);
  check("...and once you are back at the start it stops offering itself", await opacity(), false);
  await top.close();
},
async () => {
  const nav = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await nav.goto(`http://localhost:${PORT_SITE}/people`, { waitUntil: "networkidle", timeout: 60000 });
  const current = nav.locator('nav[aria-label="Sections"] a[aria-current="page"]');
  check("the tab you are standing on is marked, and marked disabled",
    await current.getAttribute("aria-disabled"), "true");
  /* Not checked: that a same-tab click "does not reload". In Next a same-route click already does
     nothing expensive, so every attempt to assert it passed against the bug it named. */
  const other = nav.locator('nav[aria-label="Sections"] a', { hasText: "Stats" }).first();
  await other.click();
  await nav.waitForURL(/\/stats/, { timeout: 30000 }).catch(() => {});
  check("a different tab still navigates", /\/stats/.test(nav.url()), true);
  await nav.close();

  const cast = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await cast.goto(`http://localhost:${PORT_SITE}/w/${EPISODE}`,
                  { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  const avatars = await cast.evaluate(() => {
    const tiles = [...document.querySelectorAll(".ep-castling")];
    return tiles.map((t) => ({
      name: (t.querySelector(".nm")?.textContent || "").trim(),
      img: !!t.querySelector("img"),
    }));
  });
  // Exact, and it moves with the data: some people legitimately have no portrait.
  const folk = await (await fetch(`http://localhost:${PORT_API}/api/${WS}/people`)).json();
  const hasPortrait = new Set(folk.filter((p) => p.face).map((p) => p.name));
  const missing = avatars.filter((a) => hasPortrait.has(a.name) && !a.img).map((a) => a.name);
  check("the cast row exists and has people in it", avatars.length > 0, true);
  check("everyone in the cast the archive has a portrait for is drawn with it",
    missing, []);
  check("...and the cast really does include people with portraits",
    avatars.some((a) => hasPortrait.has(a.name)), true);
  const ring = () => cast.evaluate(() => getComputedStyle(document.querySelector(".ep-castling:not(:disabled) .rs-face")).boxShadow);
  await cast.mouse.move(0, 0);
  const restRing = await ring();
  await cast.locator(".ep-castling:not(:disabled)").first().hover();
  await cast.waitForTimeout(250);
  const hoverRing = await ring();
  await cast.mouse.move(0, 0);
  await cast.waitForTimeout(250);
  // at rest the face keeps its thin grey rim; the BLUE is what hover adds
  const blue = (s) => /rgb\(95, 217, 242\)|rgb\(34, 184, 220\)/.test(s);
  check("hovering a cast card rings its face blue, and leaving takes the blue away",
    [blue(restRing), blue(hoverRing) && /2px/.test(hoverRing), blue(await ring())],
    [false, true, false]);
  await cast.close();
},
async () => {
  const srcs = await readdirSources(join(ROOT, "components"), join(ROOT, "app"));
  const embedded = new Set();
  for (const text of srcs) {
    if (!/<iframe/.test(text)) continue;
    for (const m of text.matchAll(/https:\/\/([a-z0-9.-]+)/g)) embedded.add(m[1]);
  }
  const csp = (await fetch(`http://localhost:${PORT_SITE}/`)).headers.get("content-security-policy") ?? "";
  const frameSrc = (csp.split(";").find((d) => d.trim().startsWith("frame-src")) ?? "");
  check("the CSP frame-src names every host the code puts in an iframe",
    [...embedded].filter((h) => !frameSrc.includes(h)), []);
  // It sees only LITERAL urls in a file that renders an iframe: the Ko-fi panel builds its src from
  // a constant and is invisible here.
  check("...and the embed scan actually found a host to check",
    embedded.size >= 1, true);

  const dr = await b.newPage();
  await dr.addInitScript(() => {
    window.__shared = [];
    Object.defineProperty(navigator, "share", { configurable: true,
      value: (d) => { window.__shared.push(d); return Promise.resolve(); } });
  });
  await dr.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  await dr.locator(".rs-thumb").first().click();
  await dr.locator(".rs-drawer").waitFor({ timeout: 15000 });
  const fromSearch = await dr.locator(".rs-drawer a.rs-btn", { hasText: "Open the episode" }).count();
  const ep = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await ep.goto(`http://localhost:${PORT_SITE}/w/${EPISODE}`, { waitUntil: "networkidle", timeout: 60000 });
  await ep.locator(".ep-outline button", { hasText: "Full summary" }).first().click();
  const onEp = await ep.locator(".rs-drawer").waitFor({ timeout: 15000 }).then(
    () => ep.locator(".rs-drawer a.rs-btn", { hasText: "Open the episode" }).count(), () => -1);
  check("the drawer offers 'Open the episode' from search, and not on that episode's own page", [fromSearch, onEp], [1, 0]);
  await ep.close();
  check("the drawer offers the share sheet, and prints no raw address or row-id talk",
    await dr.evaluate(() => {
      const d = document.querySelector(".rs-drawer");
      return [!!d.querySelector(".rs-share"), d.querySelector(".rs-permalink code") === null, d.textContent.includes("unlike a row id")];
    }), [true, true, false]);
  check("...the share button sits in the action row, styled as a button, with no separate copy link",
    await dr.evaluate(() => {
      const d = document.querySelector(".rs-drawer"), sh = d.querySelector(".rs-share");
      return [!!sh?.closest(".rs-actions"), sh?.classList.contains("rs-btn") ?? false, d.querySelectorAll(".rs-copy").length];
    }), [true, true, 0]);
  // no button is a failure to REPORT, not a timeout that ends the suite
  if (await dr.locator(".rs-drawer .rs-share").count()) await dr.locator(".rs-drawer .rs-share").click();
  check("...and what it shares is the moment's address, with no workspace in it",
    await dr.evaluate((ws) => { const u = window.__shared[0]?.url ?? ""; return [/\/m\/[^/]+@/.test(decodeURIComponent(u)), u.includes(`/${ws}/m/`)]; }, WS),
    [true, false]);
  await dr.close();
},
async () => {
  const sp = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await sp.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  check("on a phone the search icon and the input share one row", await sp.evaluate(() => {
    const bar = document.querySelector(".searchbar"), r = (el) => el?.getBoundingClientRect();
    const icon = r(bar.querySelector(".field svg")), box = r(bar.querySelector(".field input[name=q]"));
    return Math.abs((icon.top + icon.bottom) / 2 - (box.top + box.bottom) / 2) < 8;
  }), true);
  const barAt = (pg, y) => pg.evaluate(async (y) => {
    window.scrollTo(0, y);
    await new Promise((ok) => setTimeout(ok, 450));
    const r = document.querySelector(".searchbar").getBoundingClientRect();
    return r.bottom <= 0 ? "gone" : Math.abs(r.top) < 2 ? "top" : `at ${Math.round(r.top)}`;
  }, y);
  const phone = [await barAt(sp, 1200), await barAt(sp, 1100), await barAt(sp, 1500)];
  await sp.close();
  check("on a phone the bar goes while scrolling down, is back at the top on any scroll up, and goes again",
    phone, ["gone", "top", "gone"]);
  const sd = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await sd.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  check("on a desktop the bar stays at the top while scrolling down and up", [await barAt(sd, 1200), await barAt(sd, 1100)], ["top", "top"]);
  await sd.close();
  const sm = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await sm.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  await sm.locator(".searchbar .sb-btn").first().tap();
  await sm.waitForTimeout(300);
  check("on a phone an open filter dropdown hangs past the bar, over the results, not clipped", await sm.evaluate(() => {
    const menu = document.querySelector(".searchbar .sb-menu");
    if (!menu) return "no menu";
    const r = menu.getBoundingClientRect(), row = document.querySelector(".searchbar").getBoundingClientRect();
    const probe = document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom - 10, row.bottom + 40));
    return [r.bottom > row.bottom, !!probe && menu.contains(probe)];
  }), [true, true]);
  await sm.close();
},
async () => {
  /* Whether a toggle then LANDS is not asserted: in this fixture replay a soft navigation of the
     search page often stalls, and never against the live site. The lock's release is asserted instead. */
  const fp = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await fp.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  const asked = [];
  await fp.route((u) => u.searchParams.has("src"), async (route) => {
    const h = route.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) { asked.push(new URL(route.request().url()).searchParams.get("src")); await new Promise((ok) => setTimeout(ok, 3000)); }
    await route.continue().catch(() => {});
  });
  await fp.locator('a.rs-src[data-src="speech"]').click();
  await fp.waitForTimeout(450);
  const during = await fp.evaluate(() => ({
    spin: !!document.querySelector('a.rs-src[data-src="speech"] .link-busy[data-busy]'),
    flag: document.documentElement.hasAttribute("data-filtering"),
    dim: Number(getComputedStyle(document.querySelector(".rs-group")).opacity) < 0.6,
  }));
  check("clicking a result filter shows it working: a spinner on it and the results dimmed",
    [during.spin, during.flag, during.dim], [true, true, true]);
  await fp.locator('a.rs-src[data-src="screen"]').click();
  await fp.locator('.rs-sortrow a').nth(1).click();
  await fp.waitForTimeout(600);
  check("...and other filters clicked meanwhile are ignored: only the first change was asked for",
    asked, ["happened,screen"]);
  await fp.close();
},
async () => {
  { const nq = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await nq.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
    await nq.evaluate(() => { window.__samePage = true; });
    await nq.route((u) => u.searchParams.get("q") === OTHER_QUERY, async (route) => {
      const h = route.request().headers();
      if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 3000));
      await route.continue().catch(() => {});
    });
    await nq.fill(".searchbar input[name=q]", OTHER_QUERY);
    await nq.press(".searchbar input[name=q]", "Enter");
    await nq.waitForTimeout(2500);
    const mid = await nq.evaluate(() => ({ same: window.__samePage === true, spin: !!document.querySelector(".searchbar .spinner"),
      old: document.querySelectorAll(".rs-group").length > 0 })).catch(() => ({ same: false }));
    check("a new query slower than a beat is not thrown away for a reload: same page, bar spinning, old results still up",
      [mid.same, mid.spin, mid.old], [true, true, true]);
    await nq.close(); }
},
async () => {
  { const RESCUE = Number(readFileSync(join(HERE, "..", "components", "Search.tsx"), "utf8").match(/RESCUE_MS = (\d+)/)[1]);
    const lv = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await lv.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
    await lv.fill(".searchbar input[name=q]", OTHER_QUERY);
    await lv.press(".searchbar input[name=q]", "Enter");
    const landed = await lv.waitForURL((u) => u.searchParams.get("q") === OTHER_QUERY, { timeout: 20000 }).then(() => true, () => false);
    await lv.locator("header.site a.logo").click();
    await lv.waitForURL((u) => !u.searchParams.has("q"), { timeout: 20000 }).catch(() => {});
    await lv.waitForTimeout(RESCUE + 2000);
    const u = new URL(lv.url());
    check("a search that landed and was left is not loaded again by the rescue",
      [landed, u.pathname, u.searchParams.get("q")], [true, "/", null]);
    await lv.close(); }
},
async () => {
  /* reduced motion too: the global "reduce" rule stops every animation, and a stopped spinner reads
     as broken */
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const sp2 = await b.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion });
    await sp2.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
    await sp2.route((u) => u.searchParams.has("src"), async (route) => {
      const h = route.request().headers();
      if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 3000));
      await route.continue().catch(() => {});
    });
    await sp2.locator('a.rs-src[data-src="speech"]').click();
    await sp2.waitForTimeout(500);
    const turns = await sp2.evaluate(async () => {
      const el = document.querySelector(".link-busy[data-busy]");
      if (!el) return "no spinner";
      const a = getComputedStyle(el).transform;
      await new Promise((ok) => setTimeout(ok, 180));
      return [getComputedStyle(el).animationName.split(",")[0].trim(), a !== getComputedStyle(el).transform];
    });
    check(`the working spinner turns (${reducedMotion})`, turns, ["spin", true]);
    await sp2.close();
  }
},
async () => {
  const fr = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await fr.goto(`http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`, { waitUntil: "networkidle", timeout: 60000 });
  const hung = [];
  await fr.route((u) => u.searchParams.has("src"), async (route) => {
    const h = route.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) { hung.push(new URL(route.request().url()).searchParams.get("src")); return; }   // never answered
    await route.continue().catch(() => {});
  });
  await fr.locator('a.rs-src[data-src="speech"]').click();
  await fr.waitForTimeout(8600);
  const after = await fr.evaluate(() => ({
    flag: document.documentElement.hasAttribute("data-filtering"),
    spin: !!document.querySelector(".link-busy[data-busy]"),
  }));
  await fr.locator('a.rs-src[data-src="screen"]').click();
  await fr.waitForTimeout(400);
  check("...and if a change never lands, the lock lets go after 8 s: the spinner clears and the next click goes through",
    [after.flag, after.spin, hung], [false, false, ["happened,screen", "happened,speech"]]);
  await fr.close();
},
async () => {
  /* Measured on the element's box, not on a class, so a sheet that never moves fails. */
  const ph = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const phoneUrl = `http://localhost:${PORT_SITE}/?q=${plus(QUERY)}&mode=words`;
  await ph.goto(phoneUrl, { waitUntil: "networkidle", timeout: 60000 });
  const sheet = ph.locator(".rs-drawer");
  const sheetH = async () => Math.round((await sheet.boundingBox())?.height ?? 0);
  const openSheet = async () => {
    await ph.locator(".rs-thumb").first().click();
    await sheet.waitFor({ timeout: 15000 });
    await ph.waitForTimeout(450);                        // the rise and the height transition
  };
  // no visible grab strip is a failure the checks REPORT, not a timeout
  const grab = async () => ((await ph.locator(".rs-sheet-grab").isVisible().catch(() => false))
    ? ph.locator(".rs-sheet-grab").boundingBox() : null);
  const drag = async (dy) => {
    const g = await grab();
    if (!g) return;
    const x = g.x + g.width / 2, y = g.y + g.height / 2;
    await ph.mouse.move(x, y); await ph.mouse.down();
    await ph.mouse.move(x, y + dy, { steps: 12 }); await ph.mouse.up();
    await ph.waitForTimeout(450);
  };
  await openSheet();
  const halfH = await sheetH();
  check("on a phone the drawer rises from the bottom to about 62% of the screen",
    [await ph.evaluate(() => Math.round(document.querySelector(".rs-drawer").getBoundingClientRect().bottom)),
     halfH > 844 * 0.55 && halfH < 844 * 0.7, await ph.locator(".rs-drawer-handle").isVisible()],
    [844, true, false]);
  await drag(-400);
  check("...a drag up on its grab strip takes it to the full screen", [await sheetH(), await sheet.getAttribute("data-snap")], [844, "full"]);
  if (await grab()) await ph.locator(".rs-sheet-grab").click();
  await ph.waitForTimeout(450);
  check("...a tap on the strip brings it back to half", await sheet.getAttribute("data-snap"), "half");
  await drag(420);
  check("...and a swipe down closes it", await sheet.count(), 0);
  // closed by Escape if the swipe did not, so the Back check starts from a closed sheet
  if (await sheet.count()) { await ph.keyboard.press("Escape"); await ph.waitForTimeout(300); }
  await openSheet();
  await ph.goBack();
  await ph.waitForTimeout(500);
  check("the phone's Back closes the sheet and stays on the page",
    [await sheet.count(), new URL(ph.url()).search], [0, `?q=${plus(QUERY)}&mode=words`]);
  check("without a share sheet the drawer offers one Copy link button in the action row",
    await ph.evaluate(async () => {
      document.querySelector(".rs-thumb").click();
      await new Promise((r) => setTimeout(r, 600));
      const d = document.querySelector(".rs-drawer"), c = d?.querySelector(".rs-copy");
      return [!!c?.closest(".rs-actions"), c?.classList.contains("rs-btn") ?? false, c?.textContent.trim(), d?.querySelectorAll(".rs-share").length];
    }), [true, true, "Copy link", 0]);
  await ph.close();
},
async () => {
  /* Checked AFTER the image settles: the first candidate may 404 and hand over to the next, so
     asserting the `src` in the server HTML would pass against a broken image. */
  const br = await b.newPage();
  // the covers live on YouTube: any picture will do, and the suite needs no network
  await br.route(/i\.ytimg\.com/, (r) => r.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>' }));
  await br.goto(`http://localhost:${PORT_SITE}/${WS}/browse`, { waitUntil: "networkidle" });
  /* Only the tiles on screen: the rest are `loading="lazy"`, so `naturalWidth` is legitimately 0. */
  const tiles = await br.$$eval(".br-grid .ld-thumb img",
    (els) => els.map((e) => ({ src: e.currentSrc || e.src, ok: e.naturalWidth > 0,
                               onscreen: e.getBoundingClientRect().top < window.innerHeight }))
                .filter((t) => t.onscreen));
  check("a browse card shows a picture the show chose, not an arbitrary frame",
    tiles.length > 0 && tiles.every((t) => /i\.ytimg\.com/.test(t.src)), true);
  check("...and those pictures actually loaded",
    tiles.length > 0 && tiles.every((t) => t.ok), true);

  await br.locator(".br-grid li").first().scrollIntoViewIfNeeded();
  const drawn = await br.waitForFunction(() =>
    document.querySelectorAll(".br-grid li:first-child .rs-epbar rect.ch").length || null, null, { timeout: 15000 })
    .then((h) => h.jsonValue(), () => 0);
  check("an episode card's bar draws the chapters it counts", [drawn > 1,
    (await br.locator(".br-grid li:first-child .rs-epbar .lab").innerText().catch(() => "")).includes(`${drawn} chapters`)], [true, true]);

  check("the masthead carries no counts",
    await br.$$eval(".masthead .stats", (e) => e.length), 0);
  const pinned = await br.evaluate(() => {
    const m = document.querySelector(".masthead"), t = document.querySelector(".masthead .theme-btn");
    if (!m || !t) return null;
    return m.getBoundingClientRect().right - t.getBoundingClientRect().right < 40;
  });
  check("the theme switch is still at the right-hand end", pinned, true);
  check("the footer links carry no arrow glyphs",
    await br.$$eval(".foot-links a", (els) => els.filter((e) => /[\u2197\u2192]/.test(e.textContent)).length), 0);
  check("...but still say they leave the site",
    await br.$$eval(".foot-links a[target=_blank]",
      (els) => els.length > 0 && els.every((e) => /new tab/i.test(e.getAttribute("aria-label") || ""))), true);
  await br.close();
},
async () => {
  /* A canvas has no DOM to inspect, so the frame it shows is published on the element as `data-view`. */
  const map = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  await map.goto(`http://localhost:${PORT_SITE}/brain`, { waitUntil: "networkidle", timeout: 60000 });
  check("an old /brain link lands on /lore", new URL(map.url()).pathname, "/lore");
  const cv = map.locator("canvas.br-cv");
  await cv.waitFor({ state: "visible", timeout: 20000 });
  const view = async () => {
    const raw = await cv.getAttribute("data-view");
    const [k, tx, ty, rot] = (raw ?? "").split(",").map(Number);
    return { k, tx, ty, rot };
  };
  const labels = async () => Number(await cv.getAttribute("data-labels"));
  await map.locator("svg.br-svg.off").waitFor({ state: "attached", timeout: 20000 }).catch(() => {});
  await map.waitForTimeout(1200);

  check("the map's canvas stays inside its grid, off the footer",
    await map.evaluate(() => {
      const c = document.querySelector(".br-canvas").getBoundingClientRect();
      const g = document.querySelector(".bm-grid").getBoundingClientRect();
      return Math.abs(c.top - g.top) < 0.5 && c.bottom <= g.bottom + 0.5;
    }), true);

  check("the canvas takes over from the server's svg",
    await map.evaluate(() => {
      const c = document.querySelector("canvas.br-cv"), s = document.querySelector("svg.br-svg");
      return [getComputedStyle(c).display !== "none", getComputedStyle(s).display === "none"];
    }), [true, true]);

  // the map is below the first screen, and a mouse at coordinates off the viewport lands on nothing
  await cv.scrollIntoViewIfNeeded();
  const frame = (await cv.boundingBox());
  const mid = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };

  const v0 = await view();
  await map.mouse.move(mid.x, mid.y);
  await map.mouse.wheel(0, -600);
  await map.waitForTimeout(400);
  const v1 = await view();
  check("the wheel zooms in", v1.k > v0.k * 1.1, true);
  await map.mouse.wheel(0, 900);
  await map.waitForTimeout(400);
  check("...and back out", (await view()).k < v1.k, true);

  const v2 = await view();
  await map.mouse.move(frame.x + 40, frame.y + 40);
  await map.mouse.down();
  await map.mouse.move(frame.x + 240, frame.y + 160, { steps: 12 });
  await map.mouse.up();
  await map.waitForTimeout(300);
  const v3 = await view();
  check("dragging the background moves the frame",
    Math.abs(v3.tx - v2.tx) > 40 && Math.abs(v3.ty - v2.ty) > 20, true);

  await map.locator('.br-ctl button[aria-label="Rotate right"]').click();
  await map.waitForTimeout(300);
  check("the rotate button turns the map", Math.abs((await view()).rot - v3.rot) > 0.1, true);

  await map.locator('.br-ctl button[aria-label="Fit everything"]').click();
  await map.waitForTimeout(400);
  const v4 = await view();
  check("fit un-rotates and reframes", [Math.abs(v4.rot) < 1e-9, v4.k > 0], [true, true]);

  const first = map.locator(".br-panel .bd-rowbtn").first();
  const name = (await first.locator("b").textContent())?.trim();
  await first.click();
  await map.waitForTimeout(500);
  check("picking a node from the list opens it",
    (await map.locator(".br-panel .bd-h").textContent())?.includes(name ?? "@@"), true);
  check("...and brings it into the frame", (await view()).k >= 1.5, true);

  // Zoomed out first, so a corner is empty by construction, and measured again after scrolling,
  // because the canvas's bottom edge can sit outside this 1000px window.
  for (let i = 0; i < 6; i += 1) await map.locator('.br-ctl button[aria-label="Zoom out"]').click();
  await map.waitForTimeout(300);
  await cv.scrollIntoViewIfNeeded();
  const seen = await cv.boundingBox();
  await map.mouse.click(seen.x + 14, seen.y + 14);
  await map.waitForTimeout(500);
  check("clicking empty canvas clears the selection",
    await map.locator(".br-panel .br-lede").count(), 1);

  const onscreen = async () => [Number(await cv.getAttribute("data-onscreen")), Number(await cv.getAttribute("data-total"))];
  for (let i = 0; i < 20; i += 1) await map.locator('.br-ctl button[aria-label="Zoom out"]').click();
  await map.waitForTimeout(300);
  const [on, total] = await onscreen();
  check("zoomed all the way out, every node is on screen", [total > 0, on], [true, total]);
  for (let i = 0; i < 3; i += 1) {
    await map.mouse.move(seen.x + 20, seen.y + 20);
    await map.mouse.down();
    await map.mouse.move(seen.x + seen.width - 20, seen.y + seen.height - 20, { steps: 10 });
    await map.mouse.up();
  }
  await map.waitForTimeout(300);
  check("...and dragging hard does not lose any of it", (await onscreen())[0], total);

  const shown = await labels();
  check("some labels are drawn", shown > 0, true);
  check("...but not one per node", shown < total, true);
  await map.close();
},
async () => {
  {
  const rc = await b.newPage();
  await rc.goto(`http://localhost:${PORT_SITE}/recap?from=${MANY_DAYS.from}&to=${MANY_DAYS.to}`, { waitUntil: "networkidle" });
  const chipNames = async () => rc.$$eval('.rc-criteria [aria-label="With"] a.chip',
    (els) => els.map((e) => [e.textContent.replace(/\s*\d+$/, "").trim(), e.getAttribute("aria-current") === "true"]));
  const chipsFirst = (await chipNames()).map(([n]) => n);
  check("on a plain /recap the extra filters start folded", await rc.locator("details.rc-more").evaluate((d) => d.open), false);
  await rc.locator("details.rc-more > summary").click();
  await rc.locator(".rc-criteria .sb-btn").click();
  const offered = await rc.$$eval(".sb-list .sb-row .name", (els) => els.map((e) => e.textContent));
  const via = await rc.locator(".sb-menu .sb-via").count();
  const pick = offered.find((n) => !chipsFirst.includes(n)) ?? null;
  if (pick) await rc.locator(".sb-list .sb-row", { hasText: pick }).first().click();
  await rc.waitForURL((u) => new URL(u).searchParams.get("who") === pick, { timeout: 15000 }).catch(() => {});
  await rc.waitForLoadState("networkidle");
  const lit = (await chipNames()).filter(([, on]) => on).map(([n]) => n);
  check("the Recap picks someone outside the chips into the URL, and their chip is then on the row and lit",
    [pick !== null, new URL(rc.url()).searchParams.get("who"), lit], [true, pick, [pick]]);
  check("...from a menu with no heard-or-on-camera choice", via, 0);
  await rc.close();
  }
},
async () => {
  /* Each is checked by where the TRACK ends up, not by what the script believes. */
  {
    const dk = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await dk.goto(`http://localhost:${PORT_SITE}${RECAP}`, { waitUntil: "networkidle" });
    const where = () => dk.evaluate(() => {
      const t = document.querySelector(".dk-track"), s = [...t.children];
      const near = s.findIndex((x) => Math.abs((x.offsetLeft - s[0].offsetLeft) - t.scrollLeft) < 2);
      return { slide: near + 1, count: document.querySelector(".dk-count .pos")?.textContent ?? null, hash: location.hash };
    });
    const settle = async (want) => {
      await dk.waitForFunction((n) => {
        const t = document.querySelector(".dk-track"), s = [...t.children];
        return Math.abs((s[n - 1].offsetLeft - s[0].offsetLeft) - t.scrollLeft) < 2
          && document.querySelector(".dk-count .pos")?.textContent?.startsWith(`${n} /`);
      }, want, { timeout: 8000 }).catch(() => {});
      return where();
    };
    const n = await dk.locator(".dk-slide").count();
    const start = await where();
    await dk.locator(".dk-nav.next").click();
    const afterNext = await settle(2);
    await dk.locator("body").click({ position: { x: 5, y: 5 } });
    await dk.keyboard.press("ArrowRight");
    const afterKey = await settle(3);
    check("the Recap deck opens on its first slide with a bare URL, and the next button and the → key each move one slide, the counter and the URL following",
      [start, afterNext, afterKey],
      [{ slide: 1, count: `1 / ${n}`, hash: "" }, { slide: 2, count: `2 / ${n}`, hash: "#s2" }, { slide: 3, count: `3 / ${n}`, hash: "#s3" }]);
    const heights = await dk.$$eval(".dk-slide", (els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
    check("...every slide the same height, within the deck's bounds", [heights.length, heights[0] >= 560 && heights[0] <= 680], [1, true]);
    await dk.close();
    // a FRESH page: from /recap#s3, going to #s4 is the same document and only
    // a hash change, which is not what opening a shared link is
    const dk4 = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await dk4.goto(`http://localhost:${PORT_SITE}${RECAP}#s4`, { waitUntil: "networkidle" });
    const opened = await dk4.waitForFunction(() => {
      const t = document.querySelector(".dk-track"), s = [...t.children];
      return Math.abs((s[3].offsetLeft - s[0].offsetLeft) - t.scrollLeft) < 2 && document.querySelector(".dk-count .pos")?.textContent?.startsWith("4 /");
    }, null, { timeout: 8000 }).then(() => true, () => false);
    check("...and a link with a slide opens on that slide", [opened, await dk4.evaluate(() => location.hash)], [true, "#s4"]);
    await dk4.close();

    /* the drawer carries the point's WHOLE text, which a row clamps to three lines */
    const dw = await b.newPage({ viewport: { width: 1360, height: 900 } });
    await dw.goto(`http://localhost:${PORT_SITE}${RECAP}#s2`, { waitUntil: "networkidle" });
    const row = dw.locator("#s2 .dk-moments a").first();
    const full = (await row.locator(".tx").textContent())?.trim() ?? "";
    await row.scrollIntoViewIfNeeded();
    await row.click();
    const drawer = await dw.waitForSelector(".rs-drawer", { timeout: 8000 }).then(() => true, () => false);
    const shown = drawer ? await dw.locator(".rs-drawer").innerText() : "";
    check("a moment on a slide opens the drawer and stays on the recap, with the point's whole text",
      [drawer, new URL(dw.url()).pathname, full.length > 20 && shown.replace(/\s+/g, " ").includes(full.replace(/\s+/g, " "))],
      [true, "/recap", true]);
    await dw.close();

    const cv = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await cv.goto(`http://localhost:${PORT_SITE}${RECAP}`, { waitUntil: "networkidle" });
    const lay = await cv.evaluate(() => {
      const s = document.querySelector("#s1"), m = s?.querySelector(".dk-mosaic"), t = s?.querySelectorAll(".rc-threads > li");
      if (!s || !m || !t?.length) return null;
      const sc = [s, ...s.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) ?? s;
      sc.scrollTop = sc.scrollHeight;
      const last = t[t.length - 1].getBoundingClientRect(), box = sc.getBoundingClientRect();
      const col = s.querySelector(".dk-cover-l").getBoundingClientRect();
      return { overlap: m.getBoundingClientRect().bottom > col.bottom + 0.5 || m.getBoundingClientRect().bottom > t[0].getBoundingClientRect().top + 0.5,
               gap: Math.round(box.bottom - last.bottom) };
    });
    check("on a phone the opening slide's thumbnails do not run over the threads, and the last thread is not against the bottom",
      [lay?.overlap, (lay?.gap ?? 0) >= 12], [false, true]);
    await cv.close();

    const sbd = await b.newPage({ viewport: { width: 1360, height: 900 }, colorScheme: "dark" });
    await sbd.goto(`http://localhost:${PORT_SITE}${RECAP}#s2`, { waitUntil: "networkidle" });
    const deskBar = await sbd.evaluate(() => { const m = document.querySelector("#s2 .dk-moments"); if (!m) return null; const cs = getComputedStyle(m); return `${cs.scrollbarWidth}/${cs.scrollbarColor === "auto" ? "browser colours" : "palette"}`; });
    await sbd.close();
    const sbp = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await sbp.goto(`http://localhost:${PORT_SITE}${RECAP}#s2`, { waitUntil: "networkidle" });
    const phoneBar = await sbp.evaluate(() => { const sl = document.querySelector("#s2"); return sl ? getComputedStyle(sl).scrollbarWidth : null; });
    await sbp.close();
    check("the deck's scrollbars are thin and in the palette with a mouse, and hidden on a touch screen", [deskBar, phoneBar], ["thin/palette", "none"]);

    const ph = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await ph.goto(`http://localhost:${PORT_SITE}${RECAP}`, { waitUntil: "networkidle" });
    const snapped = await ph.evaluate(async () => {
      const t = document.querySelector(".dk-track"), s = [...t.children];
      const step = s[1].offsetLeft - s[0].offsetLeft;
      t.scrollTo({ left: Math.round(step * 0.6), behavior: "instant" });
      await new Promise((r) => setTimeout(r, 900));
      const landedNext = Math.round(t.scrollLeft) === Math.round(step);
      t.scrollTo({ left: 0, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 300));
      return { landed: landedNext, peeks: s[1].getBoundingClientRect().left < t.getBoundingClientRect().right - 8 };
    });
    check("on a phone the Recap track snaps: scrolled part of a slide, it lands exactly on the next, and the next one's edge shows",
      snapped, { landed: true, peeks: true });
    await ph.close();
  }
},
];
try {
  const queue = [...PARTS];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await queue.shift()(); }));
} finally {
  await b.close();
  stop();
}
for (const f of FAILED) console.log(f);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
