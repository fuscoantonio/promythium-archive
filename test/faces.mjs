/* Every page draws from one face map: `/faces` is the gallery of clusters, not
   of people, and a second `faceMap` without the notables overlay brought the
   wrong faces back. So this asserts the shape: one definition, one import path. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const ROOT = new URL("..", import.meta.url).pathname;
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === ".next") continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
};
const files = walk(join(ROOT, "lib")).concat(walk(join(ROOT, "app")), walk(join(ROOT, "components")));
check("the scan found the source", files.length > 20, true);

const defines = files.filter((f) => /export (async )?function faceMap\b/.test(readFileSync(f, "utf8")))
  .map((f) => f.slice(ROOT.length));
check("faceMap is defined exactly once, in lib/faces.ts", defines, ["lib/faces.ts"]);

const importers = files.filter((f) => /\bfaceMap\b/.test(readFileSync(f, "utf8")))
  .map((f) => f.slice(ROOT.length)).filter((f) => f !== "lib/faces.ts");
check("...and something imports it", importers.length > 4, true);
const wrong = importers.filter((f) => !/from "@\/lib\/faces"/.test(readFileSync(join(ROOT, f), "utf8")));
check("every page takes faceMap from lib/faces, none from anywhere else", wrong, []);

const galleryCallers = files
  .filter((f) => /\bfaces\s*(as\s+\w+\s*)?[,}].*from "@\/lib\/api"|faces\(workspace\)/.test(readFileSync(f, "utf8")))
  .map((f) => f.slice(ROOT.length));
check("no page builds a face map from the face gallery", galleryCallers, []);

console.log(FAILED.length ? `${FAILED.join("\n")}\n${PASS} passed, ${FAILED.length} FAILED` : `${PASS} passed`);
process.exit(FAILED.length ? 1 : 0);
