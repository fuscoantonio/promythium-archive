import { shouldRun, targetKey } from "../lib/once.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

check("the tab you are standing on does not navigate",
  shouldRun("/demo/stats", "/demo/stats", false), false);
check("...a different tab does",
  shouldRun("/demo/people", "/demo/stats", false), true);
check("a trailing slash is the same page",
  shouldRun("/demo/stats/", "/demo/stats", false), false);
check("the workspace home is the same page as its bare path",
  [targetKey("/"), targetKey("")], ["/", "/"]);

check("the same query and mode does not re-run",
  shouldRun("/demo/w?q=dog&mode=words", "/demo/w?q=dog&mode=words", false), false);
check("...a changed query does",
  shouldRun("/demo/w?q=cat&mode=words", "/demo/w?q=dog&mode=words", false), true);
check("...and the same query in a different mode does",
  shouldRun("/demo/w?q=dog&mode=similar", "/demo/w?q=dog&mode=words", false), true);
check("parameter order is not a change",
  shouldRun("/demo/w?mode=words&q=dog", "/demo/w?q=dog&mode=words", false), false);
check("adding a speaker filter IS a change",
  shouldRun("/demo/w?q=dog&mode=words&who=Holmes", "/demo/w?q=dog&mode=words", false), true);
check("an empty parameter is not a difference",
  shouldRun("/demo/w?q=dog&who=", "/demo/w?q=dog", false), false);

check("nothing runs while the last one is still going",
  shouldRun("/demo/people", "/demo/stats", true), false);
check("...and it frees up once settled, however it settled",
  shouldRun("/demo/people", "/demo/stats", false), true);

for (const f of FAILED) console.log(f);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
