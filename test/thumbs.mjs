import { thumbUrls } from "../lib/results.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const ID = "samplevid01";
check("a video id yields maxres first, then the one that always exists",
  thumbUrls(ID),
  [`https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`,
   `https://i.ytimg.com/vi/${ID}/mqdefault.jpg`]);

/* hqdefault is 4:3 and letterboxes in a 16:9 tile, looking broken. */
check("hqdefault is not offered", thumbUrls(ID).some((u) => u.includes("hqdefault")), false);

/* A ytimg URL for a non-video id would 404 on every card. */
check("a non-YouTube id yields nothing", thumbUrls("some-book-isbn-9780141"), []);
check("...and an empty id yields nothing", thumbUrls(""), []);

/* Mirrored from Frame, since rendering React here would need a DOM. */
const walk = (chain, failures) => {
  let failed = [];
  const give = (u) => { if (u && !failed.includes(u)) failed = [...failed, u]; };
  let seen = [];
  for (let i = 0; i < chain.length + 2; i += 1) {
    const current = chain.find((u) => !failed.includes(u));
    if (!current) break;
    seen.push(current);
    if (!failures.includes(current)) return { shown: current, seen };
    give(current);
    /* the same source can report `error` twice; dropping by URL is
       idempotent where a counter would skip the next candidate */
    give(current);
  }
  return { shown: null, seen };
};

const CHAIN = [...thumbUrls(ID), "/api/proxy/demo/frame/samplevid01/120"];
check("the thumbnail is what a card shows when it exists",
  walk(CHAIN, []).shown, CHAIN[0]);
check("maxres missing falls to mqdefault, not to the frame",
  walk(CHAIN, [CHAIN[0]]).shown, CHAIN[1]);
check("no thumbnail at all falls back to the keyframe",
  walk(CHAIN, [CHAIN[0], CHAIN[1]]).shown, CHAIN[2]);
check("...and nothing left is the empty state",
  walk(CHAIN, CHAIN).shown, null);
check("a doubled error does not skip a candidate",
  walk(CHAIN, [CHAIN[0]]).seen, [CHAIN[0], CHAIN[1]]);

console.log(FAILED.length ? `${FAILED.join("\n")}\n${PASS} passed, ${FAILED.length} FAILED` : `${PASS} passed`);
process.exit(FAILED.length ? 1 : 0);
