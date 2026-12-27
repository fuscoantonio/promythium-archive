/* Loads the real pages in a real browser and fails on what a visitor would
   notice. One JSON line per page goes to stdout; the exit code is the verdict.

     node test/synthetic.mjs https://archive.example.org
     SYNTHETIC_BASE=http://host:3000 node test/synthetic.mjs
     SYNTHETIC_QUERY="something said in it" node test/synthetic.mjs https://archive.example.org
     SYNTHETIC_BUDGET_MS=5000 node test/synthetic.mjs https://archive.example.org
   The site to check is always given: it has no default deployment. */
import { chromium } from "playwright";

const BASE = (process.argv[2] || process.env.SYNTHETIC_BASE || "").replace(/\/$/, "");
if (!BASE) {
  console.error("synthetic: name the site to check, as the first argument or SYNTHETIC_BASE");
  process.exit(2);
}
const BUDGET = Number(process.env.SYNTHETIC_BUDGET_MS || 3000);
const HARD = 30000;
const results = [];

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });

/* A skeleton below the first screen is a lazy thumbnail, not a wait. */
async function settled(page) {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    const onScreen = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < vh && r.width > 0 && r.height > 0; };
    const skel = [...document.querySelectorAll(".skeleton")].filter(onScreen).length;
    const text = document.body.innerText;
    return { skel, failing: /not answering/i.test(text) || document.querySelector(".err") !== null };
  });
}

async function visit(name, path, extra) {
  const page = await ctx.newPage();
  const t0 = Date.now();
  const r = { page: name, path, ok: false, ms: null, problems: [] };
  try {
    const resp = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: HARD });
    r.status = resp?.status();
    if (r.status !== 200) r.problems.push(`status ${r.status}`);
    let s = await settled(page);
    while ((s.skel > 0 && !s.failing) && Date.now() - t0 < HARD) {
      await page.waitForTimeout(100);
      s = await settled(page);
    }
    r.ms = Date.now() - t0;
    if (s.skel > 0) r.problems.push(`still loading after ${HARD / 1000}s (${s.skel} skeletons on screen)`);
    if (s.failing) r.problems.push("says it is not answering");
    if (r.ms > BUDGET) r.problems.push(`slow: ${r.ms}ms against ${BUDGET}ms`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 1) r.problems.push(`scrolls sideways by ${wide}px`);
    if (extra) for (const p of await extra(page)) r.problems.push(p);
  } catch (e) {
    r.ms = Date.now() - t0;
    r.problems.push(`failed: ${String(e.message || e).split("\n")[0]}`);
  }
  r.ok = r.problems.length === 0;
  console.log(JSON.stringify({ ts: new Date().toISOString(), component: "synthetic", base: BASE, ...r }));
  results.push(r);
  await page.close();
  return page;
}

/* Ids are found, not written down, since a fixed id goes stale. A probe that
   cannot load is a missing id, so the page fails by name rather than the run
   crashing. */
const probe = await ctx.newPage();
const firstLink = async (path, sel) => {
  try {
    await probe.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: HARD });
    return await probe.locator(sel).first().getAttribute("href", { timeout: 5000 });
  } catch { return null; }
};
const episode = await firstLink("/browse", 'a[href*="/w/"]');
const person = await firstLink("/people", 'a[href*="/p/"]');
const hasLore = await firstLink("/", 'nav a[href$="/lore"]') !== null;
await probe.close();

await visit("home", "/");
await visit("browse", "/browse", async (page) => {
  const widths = await page.$$eval(".br-grid > li", (li) => li.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().width)));
  if (widths.length < 3) return [`browse grid has ${widths.length} tiles in its first row`];
  return Math.max(...widths) - Math.min(...widths) > 2 ? [`browse grid columns are uneven: ${widths.join(", ")}px`] : [];
});
if (episode) await visit("episode", episode.replace(/^https?:\/\/[^/]+/, ""));
else results.push({ page: "episode", ok: false, problems: ["no episode link on /browse"] });
if (person) await visit("person", person.replace(/^https?:\/\/[^/]+/, ""));
else results.push({ page: "person", ok: false, problems: ["no person link on /people"] });
await visit("people", "/people");
const words = encodeURIComponent(process.env.SYNTHETIC_QUERY || "what happened");
await visit("search", `/?q=${words}`);
await visit("search-words", `/?q=${words}&mode=words`);
await visit("stats", "/stats", async (page) => {
  const cards = await page.$$eval(".st-card", (c) => c.map((e) => e.innerText.trim().split("\n")[0] + " | " + (/not answering|nothing yet/i.test(e.innerText) ? "empty" : "ok")));
  const bad = cards.filter((c) => c.endsWith("empty"));
  return cards.length === 0 ? ["no stats cards"] : bad.map((c) => `stats card ${c}`);
});
await visit("threads", "/thread");
if (hasLore) await visit("lore", "/lore", async (page) => {
  const cv = page.locator("canvas.br-cv");
  await cv.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  return (await cv.count()) === 0 ? ["no map canvas"] : [];
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.error(`\n${results.length - failed.length} of ${results.length} pages fine against ${BASE} (budget ${BUDGET}ms)`);
for (const f of failed) console.error(`  FAIL ${f.page} ${f.path ?? ""}: ${f.problems.join("; ")}`);
process.exit(failed.length ? 1 : 0);
