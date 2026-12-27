/* No dash as punctuation in anything the site shows (#13): not "--", and not an em dash between words, which reads as
   a comma. Comments are left out; a lone "—" standing for an empty value
   is not punctuation and is allowed. Source, not pages, so a string on a page
   the render test never opens is held too. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["app", "components", "lib"];
const files = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(n) ? [p] : [];
});
// comments out, keeping line numbers
const code = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
  .replace(/(^|[^:"'`])\/\/.*$/gm, (m, a) => a);
const found = [];
for (const f of ROOTS.flatMap(files)) {
  code(readFileSync(f, "utf8")).split("\n").forEach((line, i) => {
    if (/\S\s*—\s*\S/.test(line.replace(/"—"|>—</g, "")) || /[A-Za-z] -- [A-Za-z]/.test(line)) found.push(`${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
  });
}
if (found.length) { console.log(`FAIL a dash as punctuation in shown text:\n  ${found.join("\n  ")}`); process.exit(1); }
console.log("1 passed, 0 failed");
