import { landing, nextStop, nthOnLine } from "../lib/steps.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const CH = [0, 600, 1200, 1800];
check("with no cursor, down goes to the next stop AFTER the reader",
  nextStop(CH, null, 9355, 1), 0);          // 9355 is past them all, so it wraps
check("...and from mid-episode it is the next one, not the first",
  [nextStop(CH, null, 700, 1), nextStop(CH, null, 1300, 1)], [2, 3]);
check("with no cursor, up goes to the stop BEFORE the reader",
  [nextStop(CH, null, 700, -1), nextStop(CH, null, 1300, -1)], [1, 2]);
check("standing on a stop steps off it in both directions",
  [nextStop(CH, null, 1200, 1), nextStop(CH, null, 1200, -1)], [3, 1]);
check("with no cursor, up from before everything wraps to the last",
  nextStop(CH, null, 0, -1), 3);

/* Both hits sit near the end of one 94-second turn, so the reading position
   (the turn, 568s) is behind the stops inside it. While stepping, the cursor
   is the answer. */
const INTURN = [300, 640, 660, 1200];
check("a stop ahead of the reading position, inside one turn, still steps on",
  nextStop(INTURN, 1, 568, 1), 2);
check("and again, so the reader walks out of the turn rather than sticking",
  nextStop(INTURN, 2, 568, 1), 3);
check("and backwards out of it too", nextStop(INTURN, 1, 568, -1), 0);

const DENSE = Array.from({ length: 86 }, (_, i) => i * 40);
let k = 74, walked = [];
for (let n = 0; n < 4; n++) { k = nextStop(DENSE, k, DENSE[k], -1); walked.push(k); }
check("stepping back repeatedly walks down one stop at a time", walked, [73, 72, 71, 70]);
k = 12; walked = [];
for (let n = 0; n < 3; n++) { k = nextStop(DENSE, k, DENSE[k], 1); walked.push(k); }
check("stepping forward repeatedly walks up one stop at a time", walked, [13, 14, 15]);
k = 74; walked = [];
for (let n = 0; n < 3; n++) { k = nextStop(DENSE, k, 0, -1); walked.push(k); }
check("a walk ignores the reading position entirely while stepping", walked, [73, 72, 71]);

check("once the reader has moved the page, the next stop is measured from there",
  [nextStop(DENSE, null, 1000, 1), nextStop(DENSE, null, 1000, -1)], [26, 24]);

check("stepping past the last wraps to the first, and before the first to the last",
  [nextStop(CH, 3, 1800, 1), nextStop(CH, 0, 0, -1)], [0, 3]);
check("a cursor beyond the list is ignored rather than read", nextStop(CH, 99, 700, 1), 2);

check("nowhere to go when there are no stops", nextStop([], null, 100, 1), null);
check("a cursor beyond the list is ignored rather than read", nextStop(CH, 99, 700, 1), 2);

const LOADED = [1200, 1240, 1280, 1330];      // one window, mid-episode
const HAVE = true, GAP = false;               // is the target's own window loaded?

check("a jump lands on the turn holding the target",
  [landing(LOADED, 1250, false, HAVE), landing(LOADED, 1280, false, HAVE)], [1, 2]);
check("a target whose window has not arrived WAITS rather than landing anywhere",
  landing(LOADED, 300, false, GAP), null);
/* Loaded windows can leave a hole: a target inside it is within the loaded
   range and still has no answer. */
check("a target in a HOLE waits, though turns exist on both sides of it",
  landing([600, 900, 11500, 11800], 8370, true, GAP), null);
check("a target past everything loaded waits too",
  [landing(LOADED, 3240, false, GAP), landing(LOADED, 9999, true, GAP)], [null, null]);
check("...and lands once its own window is there",
  landing(LOADED, 1400, false, HAVE), 3);
// Only the episode's own first window can say the target precedes everything.
check("a target before the episode's first turn lands on it",
  landing([100, 120, 140], 50, true, HAVE), 0);
check("...and the same target waits when the transcript does not start at the top",
  landing([100, 120, 140], 50, false, HAVE), null);
check("nothing loaded yet is always a wait", landing([], 1250, true, HAVE), null);
// 1239.7 is within the stepper's slack of 1240.
check("a target on a turn's own time lands on that turn",
  [landing(LOADED, 1240, false, HAVE), landing(LOADED, 1239.7, false, HAVE)], [1, 1]);

const TIED = [100, 240, 240, 240, 700];
check("an occurrence alone on its line is the first match on it",
  [nthOnLine(TIED, 0), nthOnLine(TIED, 4)], [0, 0]);
check("occurrences sharing a line are counted within it",
  [nthOnLine(TIED, 1), nthOnLine(TIED, 2), nthOnLine(TIED, 3)], [0, 1, 2]);
check("no occurrence current means the first match, which nothing fills",
  [nthOnLine(TIED, null), nthOnLine(TIED, 99), nthOnLine([], 0)], [0, 0, 0]);

for (const f of FAILED) console.log(f);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
