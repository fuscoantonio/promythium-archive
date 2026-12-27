/* Node runs the TypeScript directly (`--experimental-strip-types`), which works
   only because the module imports nothing but a type. */
import { foldRuns, LEAD_CHARS } from "../lib/fold.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const L = (t, who, text, extra = {}) => ({ t, at: `0:${String(t).padStart(2, "0")}`, who, text, ...extra });
const shape = (bs) => bs.map((b) => [b.who, b.pieces.map((p) => (p.named ? p.text : `~${p.text}`))]);

// Attribution is per segment and the boundaries fall mid-sentence.
check("a short unnamed run leads the turn it opens",
  shape(foldRuns([L(0, null, "That's"), L(1, "Watson", "something bigger.")])),
  [["Watson", ["~That's", "something bigger."]]]);

// Staying unnamed is what lets a voice filter take it back out.
check("the led run is not attributed to the voice it leads",
  foldRuns([L(0, null, "That's"), L(1, "Watson", "bigger.")])[0].pieces.map((p) => p.named),
  [false, true]);

const long = "x".repeat(LEAD_CHARS + 1);
check("a long unnamed run stands alone",
  shape(foldRuns([L(0, null, long), L(1, "Watson", "bigger.")])),
  [[null, [`~${long}`]], ["Watson", ["bigger."]]]);

check("the threshold is inclusive at exactly LEAD_CHARS",
  [foldRuns([L(0, null, "y".repeat(LEAD_CHARS)), L(1, "Watson", "b.")]).length,
   foldRuns([L(0, null, "y".repeat(LEAD_CHARS + 1)), L(1, "Watson", "b.")]).length],
  [1, 2]);

// The drawer's case: an excerpt's trailing fragment must not reach for a voice
// the reader cannot see.
check("a fragment at the end of an excerpt stands alone",
  shape(foldRuns([L(0, "Watson", "Hello."), L(1, null, "to be honest,")])),
  [["Watson", ["Hello."]], [null, ["~to be honest,"]]]);

check("consecutive lines of one voice merge",
  shape(foldRuns([L(0, "Watson", "One."), L(1, "Watson", "Two."), L(2, "Holmes", "Three.")])),
  [["Watson", ["One.", "Two."]], ["Holmes", ["Three."]]]);

// Folding the lead into the previous turn would attribute it backwards.
check("a lead starts a new turn even for the same voice",
  shape(foldRuns([L(0, "Watson", "One."), L(1, null, "and"), L(2, "Watson", "Two.")])),
  [["Watson", ["One."]], ["Watson", ["~and", "Two."]]]);

// The drawer prints this time, and a click must land on the visible words.
check("a led turn starts at the lead's time",
  foldRuns([L(3, null, "That's"), L(9, "Watson", "bigger.")])[0].t, 3);

check("the anchor survives a merge and a lead",
  [foldRuns([L(0, "Watson", "One."), L(1, "Watson", "Two.", { anchor: true })])[0].anchor,
   foldRuns([L(0, null, "and", { anchor: true }), L(1, "Watson", "Two.")])[0].anchor,
   foldRuns([L(0, "Watson", "One.")])[0].anchor],
  [true, true, false]);

check("nothing in, nothing out", foldRuns([]), []);

for (const f of FAILED) console.log(f);
import { teaserState, TEASER_COPY } from "../lib/results.ts";

check("an episode with speech may say its words are searchable",
  teaserState(2587), "searchable");
check("an episode with no segments may NOT say that",
  [teaserState(0), teaserState(null), teaserState(undefined)],
  ["unprocessed", "unprocessed", "unprocessed"]);
check("the two states say different things",
  TEASER_COPY.searchable !== TEASER_COPY.unprocessed, true);
check("...and only the searchable one claims the words are there",
  [/searchable/.test(TEASER_COPY.searchable), /searchable/.test(TEASER_COPY.unprocessed)],
  [true, false]);

console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
