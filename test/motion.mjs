/* Resolves the cascade rather than grepping: every rule is present and correct, and a bug is only in
   which one wins under `prefers-reduced-motion`. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "app", "globals.css"), "utf8");

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

/* Every `@media (prefers-reduced-motion...)` block's rules in source order; assumes no nesting inside them. */
function reducedMotionRules(css) {
  const out = [];
  const rx = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g;
  let m;
  while ((m = rx.exec(css))) {
    let i = rx.lastIndex, depth = 1;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") depth -= 1;
      i += 1;
    }
    const body = css.slice(rx.lastIndex, i - 1);
    for (const r of body.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      out.push({ selector: r[1].trim(), body: r[2] });
  }
  return out;
}

function animationUnderReducedMotion(css, className) {
  let winner = "(the base rule outside the query)";
  let winnerImportant = false;
  for (const { selector, body } of reducedMotionRules(css)) {
    const reaches = selector.split(",").map((s) => s.trim())
      .some((s) => s === "*" || s.split(/\s+/).some((part) => part.split(":")[0].includes(`.${className}`)));
    if (!reaches) continue;
    for (const decl of body.split(";")) {
      const [prop, ...rest] = decl.split(":");
      if (!/^\s*animation(-name)?\s*$/.test(prop ?? "")) continue;
      const value = rest.join(":").trim();
      const important = /!important/.test(value);
      if (winnerImportant && !important) continue;
      winner = value.replace(/!important/, "").trim();
      winnerImportant = important;
    }
  }
  return winner === "none" ? "none" : "animated";
}

/* A new placeholder not in this list is a hold nobody checked. */
for (const cls of ["skeleton", "df-hold-row", "st-loading"]) {
  check(`.${cls} still animates when motion is reduced`,
        animationUnderReducedMotion(CSS, cls), "animated");
}

/* ...and the blanket still stops ordinary animation, or this check has just disabled the feature. */
check("the blanket rule still stops ordinary animation",
      animationUnderReducedMotion(CSS, "ep-lede"), "none");

/* An element that is `opacity:0` until an animation reveals it is invisible forever if that animation is
   silenced. Derived from the stylesheet so a later one is caught without being listed. */
const revealed = [...CSS.matchAll(/\.([a-z0-9-]+)\s*\{[^}]*opacity:\s*0\s*;[^}]*animation:[^}]*\}/gi)]
  .map((m) => m[1]);
check("the stylesheet still has a reveal-by-animation element to guard", revealed.length > 0, true);
for (const cls of revealed) {
  check(`.${cls} is revealed even when motion is reduced -- it is opacity:0 until its animation runs`,
        animationUnderReducedMotion(CSS, cls), "animated");
}

/* An animation on a background the same colour as the page is an invisible placeholder. */
check("a hold draws a gradient, not a flat surface",
      /\.df-hold-row\{[^}]*linear-gradient[^}]*var\(--rule\)/.test(CSS.replace(/\n/g, "")), true);

for (const line of FAILED) console.log(line);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
