/* Needs a RUNNING site: a contrast ratio is the color that actually painted, which only a browser knows.

     npm run test:a11y                                      # http://localhost:3000
     A11Y_BASE=https://archive.example.org npm run test:a11y
     A11Y_THEME=violet npm run test:a11y                    # another palette than the built one; "green" is the default

   Dark is its own pass because the palette is redefined there, and each pass sets its mode: left alone, the
   site turns dark by the visitor's clock. */
import { chromium } from "playwright";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AXE = readFileSync(join(HERE, "..", "node_modules", "axe-core", "axe.min.js"), "utf8");
const BASE = process.env.A11Y_BASE ?? "http://localhost:3000";
const THEME = process.env.A11Y_THEME || null;

/* With a third part, the page checked is the first such link on that path. */
const PAGES = [
  ["home", "/"],
  ["browse", "/browse"],
  ["people", "/people"],
  ["person", "/people", 'a[href*="/p/"]'],
  ["episode", "/browse", 'a[href*="/w/"]'],
  ["search", "/?q=what+happened&mode=words"],
  ["lore", "/lore"],
  ["stats", "/stats"],
  ["about", "/about"],
];

const VIEWS = [
  ["desktop", "light", { viewport: { width: 1280, height: 900 } }],
  ["dark", "dark", { viewport: { width: 1280, height: 900 } }],
  ["phone", "light", { viewport: { width: 390, height: 844 } }],
];

let failures = 0, checked = 0;
/* Chromium's libraries, on a machine without them: see browser.mjs. */
const LIBS = `${process.env.HOME}/.cache/pwlibs/root/usr/lib/x86_64-linux-gnu`;
const browser = await chromium.launch({
  env: existsSync(LIBS) ? { ...process.env, LD_LIBRARY_PATH: [LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") } : process.env,
});

const found = [];
for (const [name, path, link] of PAGES) {
  if (!link) { found.push([name, path]); continue; }
  const page = await browser.newPage();
  await page.goto(BASE + path, { waitUntil: "load", timeout: 90000 });
  const href = await page.locator(link).first().getAttribute("href", { timeout: 15000 }).catch(() => null);
  await page.close();
  if (href) found.push([name, new URL(href, BASE).pathname]);
  else { failures++; console.log(`FAIL ${name}: no link to one on ${path}`); }
}

await Promise.all(VIEWS.map(async ([view, mode, opts]) => {
  for (const [name, path] of found) {
    const page = await browser.newPage(opts);
    await page.addInitScript((m) => localStorage.setItem("theme", m), mode);
    try {
      /* `networkidle` times out on lazy thumbnails and `domcontentloaded` fires before a client-rendered
         <h1>; `load` is after the styles that decide a contrast ratio. */
      await page.goto(BASE + path, { waitUntil: "load", timeout: 90000 });
      await page.waitForSelector("h1", { timeout: 30000 }).catch(() => {});
      if (THEME) await page.evaluate((t) => {
        document.querySelector("header.site").closest("body > *").dataset.palette = t;
      }, THEME);
      await page.waitForTimeout(600);
      await page.addScriptTag({ content: AXE });
      const { violations } = await page.evaluate(
        async () => await window.axe.run(document, { resultTypes: ["violations"] }));

      /* axe does not check sideways scroll */
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1);

      checked++;
      if (!violations.length && !overflow) continue;
      failures++;
      console.log(`FAIL ${view}/${name}`);
      if (overflow) console.log("       the page scrolls horizontally");
      for (const v of violations) {
        console.log(`       [${v.impact}] ${v.id}: ${v.nodes.length} element(s): ${v.help}`);
        for (const n of v.nodes.slice(0, 3)) {
          console.log(`         ${n.html.slice(0, 120)}`);
          if (n.any?.[0]?.message) console.log(`         ${n.any[0].message.slice(0, 160)}`);
        }
      }
    } catch (err) {
      failures++;
      console.log(`FAIL ${view}/${name}: could not be read: ${String(err).slice(0, 120)}`);
    } finally {
      await page.close();
    }
  }
}));

await browser.close();
console.log(`\n${checked - failures} clean, ${failures} failed (${BASE}${THEME ? `, ${THEME}` : ""})`);
process.exit(failures ? 1 : 0);
