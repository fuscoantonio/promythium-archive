/* The palettes of globals.css. A token one of them leaves out falls back to the default green, and one the default
   takes from a palette shows that palette's color in a green site: neither is visible in the file. */
import { readFileSync } from "node:fs";

const css = readFileSync("app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const card = readFileSync("app/[workspace]/m/[ref]/card/route.tsx", "utf8");
let passed = 0, failed = 0;
const check = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { passed++; return; }
  failed++; console.log(`FAIL ${name}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
};

/* Every declaration under exactly this selector, wherever it is in the file; later ones win. */
const tokens = (selector) => {
  const out = {};
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sel.trim() !== selector) continue;
    for (const [, k, v] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) out[k] = v.trim();
  }
  return out;
};
const LIGHT = "", SYSTEM = ':root:not([data-theme="light"])', TOGGLE = ':root[data-theme="dark"]';
const green = { light: tokens(":root"), system: tokens(SYSTEM), toggle: tokens(TOGGLE) };
const names = [...new Set([...css.matchAll(/\[data-palette="(\w+)"\]/g)].map((m) => m[1]))];
check("the palettes", names, ["violet", "amber"]);
check("the default's two dark blocks agree", green.system, green.toggle);

const TOKENS = ["--accent", "--wash", "--on-accent", "--viz", "--viz-peak", "--ground", "--surface", "--raised", "--rule",
  "--rule-strong", "--sunk", "--hit", "--hit-soft", "--mark", "--src-happened", "--src-speech", "--src-screen", "--src-scenes"];
const lost = (t) => TOKENS.filter((k) => !t[k]);
check("the default sets every token", [lost(green.light), lost(green.toggle)], [[], []]);
const of = (n) => ({ light: tokens(`${LIGHT}[data-palette="${n}"]`), system: tokens(`${SYSTEM} [data-palette="${n}"]`),
  toggle: tokens(`${TOGGLE} [data-palette="${n}"]`) });
for (const n of names) {
  const p = of(n);
  check(`${n} sets every token, light and dark`, [Object.keys(p.light), Object.keys(p.toggle)], [TOKENS, TOKENS]);
  check(`${n}'s two dark blocks agree`, p.system, p.toggle);
  // white surfaces, ink on an accent, and the magenta of on-screen text are shared on purpose
  const own = (t) => TOKENS.filter((k) => !["--surface", "--on-accent", "--src-screen"].includes(k)).map((k) => [k, t[k]]);
  const shared = [...own(p.light).filter(([k, v]) => green.light[k] === v), ...own(p.toggle).filter(([k, v]) => green.toggle[k] === v)];
  check(`the default green has no color of ${n}'s`, shared, []);
}

const onCard = (text) => Object.fromEntries([...text.matchAll(/(accent|ground|raised): "(#\w+)"/g)].map((m) => [m[1], m[2]]));
const dark = (t) => ({ accent: t["--accent"], ground: t["--ground"], raised: t["--raised"] });
check("the share card's green is the site's", onCard(card.match(/const GREEN = (.*)/)?.[1] ?? ""), dark(green.toggle));
for (const n of names)
  check(`the share card's ${n} is the site's`, onCard(card.match(new RegExp(`^  ${n}: (.*)`, "m"))?.[1] ?? ""), dark(of(n).toggle));

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
