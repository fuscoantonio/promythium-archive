/* Undated belongs at the END of both date orders, and of the date tiebreak inside most-mentions:
   a naive reversal of newest would open "oldest" with unknown dates. */
import { joinPages, pagedOrder, sortGroups } from "../lib/results.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const g = (id, date, o = {}) => ({
  external_id: id, title: id, date,
  hits: o.hits ?? [], lines: o.lines ?? [], caps: o.caps ?? [],
});
const ids = (gs) => gs.map((x) => x.external_id);

const DATED = [g("mid", "2021-06-01"), g("new", "2026-04-02"), g("old", "2017-01-09")];

check("newest puts the most recent first",
  ids(sortGroups(DATED, "date")), ["new", "mid", "old"]);
check("oldest puts the earliest first",
  ids(sortGroups(DATED, "oldest")), ["old", "mid", "new"]);
check("...and over dated groups it is the exact reversal of newest",
  ids(sortGroups(DATED, "oldest")), ids(sortGroups(DATED, "date")).reverse());

const WITH_UNDATED = [g("new", "2026-04-02"), g("none", null), g("old", "2017-01-09")];
check("an undated episode is last under oldest, not first",
  ids(sortGroups(WITH_UNDATED, "oldest")), ["old", "new", "none"]);
check("...and last under newest too",
  ids(sortGroups(WITH_UNDATED, "date")), ["new", "old", "none"]);
check("two undated episodes do not reorder each other",
  ids(sortGroups([g("a", null), g("b", null)], "oldest")), ["a", "b"]);

const SCORED = [
  g("weak", "2026-01-01", { hits: [{ score: 0.2 }] }),
  g("strong", "2017-01-01", { hits: [{ score: 0.9 }] }),
];
check("most mentions still ranks by how well an episode matched, not by date",
  ids(sortGroups(SCORED, "hits")), ["strong", "weak"]);
check("...and its date tiebreak is newest first",
  ids(sortGroups([g("older", "2017-01-01"), g("newer", "2026-01-01")], "hits")),
  ["newer", "older"]);
check("...with an undated episode last there as well",
  ids(sortGroups([g("none", null), g("dated", "2017-01-01")], "hits")),
  ["dated", "none"]);

const INPUT = [g("b", "2020-01-01"), g("a", "2010-01-01")];
sortGroups(INPUT, "oldest");
check("sorting does not reorder the caller's array", ids(INPUT), ["b", "a"]);

const r = (ref, eid) => ({ ref, external_id: eid });
const FIRST = new Map();
const J = joinPages([{ results: [r("a@1", "a"), r("b@1", "b")], more: true },
                     { results: [r("b@1", "b"), r("c@1", "c"), r("a@9", "a")], more: false }], FIRST);
check("joined pages: in order, a moment on two pages once, more from the LAST page",
  [J.results.map((x) => x.ref), J.more], [["a@1", "b@1", "c@1", "a@9"], false]);
check("...and each episode's first page is the earliest that reached it",
  [...FIRST.entries()], [["a", 0], ["b", 0], ["c", 1]]);
check("a source that was not asked (null pages) joins to nothing, and no more",
  (() => { const m = new Map(); const x = joinPages([null], m); return [x.results.length, x.more, m.size]; })(), [0, false, 0]);

/* Paged, an episode a later page reaches goes below those already shown, so the list grows under the
   reader instead of reshuffling above them. */
const hit = { score: 1 };
const PG = [g("b", "2020-01-01", { hits: [hit] }), g("big", "2026-01-01", { hits: [hit, hit, hit] })];
const FP = new Map([["b", 0], ["big", 1]]);
check("paged, most mentions: an episode a later page reaches goes below those already shown",
  ids(pagedOrder(PG, "hits", FP, 2)), ["b", "big"]);
check("...while one page, or the whole list sorted fresh, puts the bigger episode first",
  [ids(pagedOrder(PG, "hits", new Map(), 1)), ids(sortGroups(PG, "hits"))], [["big", "b"], ["big", "b"]]);
/* Page 1 adds hits to an episode already on screen: the page-0 order must hold, so what the reader
   is looking at does not move. */
const X0 = g("x", "2020-01-01", { hits: [hit, hit] }), Y0 = g("y", "2021-01-01", { hits: [hit] });
const Y1 = g("y", "2021-01-01", { hits: [hit, hit, hit, hit] });
const KEEP = pagedOrder([X0, Y1], "hits", new Map([["x", 0], ["y", 0]]), 2, (k) => (k === 0 ? [X0, Y0] : [X0, Y1]));
check("paged, most mentions: an episode page 1 adds hits to keeps its page-0 place",
  [ids(KEEP), KEEP[1].hits.length], [["x", "y"], 4]);
check("paged, newest: still one chronology across pages, or the order it claims would be false",
  ids(pagedOrder(PG, "date", FP, 2)), ["big", "b"]);

console.log(FAILED.length ? `${FAILED.join("\n")}\n${PASS} passed, ${FAILED.length} FAILED` : `${PASS} passed`);
process.exit(FAILED.length ? 1 : 0);
