import { ACTIVITY_COLORS, actClass } from "../lib/activities.ts";
import { anchorDay, heardCounts, isSuperChat, keepPoint, labelCounts, mondayOf, periodOf, plainQuote, threadName, weekName } from "../lib/recap.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

check("a relative period ends on the newest episode, never after today",
  [anchorDay(["2026-09-20", "2026-09-28T02:00:00Z", "2026-10-02", null], "2026-09-30"), anchorDay([], "2026-09-30")],
  ["2026-09-28", "2026-09-30"]);
check("on a Friday the week is Monday to Friday",
  periodOf({}, "2026-10-02"), { kind: "week", from: "2026-09-28", to: "2026-10-02", days: 5 });
check("on a Monday the week is that Monday alone",
  periodOf({}, "2026-09-28"), { kind: "week", from: "2026-09-28", to: "2026-09-28", days: 1 });
check("a Sunday closes its week: Monday six days before",
  periodOf({}, "2026-10-04"), { kind: "week", from: "2026-09-28", to: "2026-10-04", days: 7 });
check("a week's Monday can be in the year before",
  [mondayOf("2026-01-01"), mondayOf("2026-01-04"), mondayOf("2026-01-05")], ["2025-12-29", "2025-12-29", "2026-01-05"]);
check("the week is named from today: this week, last week on the Monday before the show, its date after a break",
  [weekName("2026-09-28", "2026-10-02"), weekName("2026-09-28", "2026-10-04"),
   weekName("2026-09-28", "2026-10-05"), weekName("2026-09-14", "2026-10-05")],
  ["This week", "This week", "Last week", "Week of 14 Sep"]);
check("last month is thirty days",
  periodOf({ period: "month" }, "2026-09-29"), { kind: "month", from: "2026-08-31", to: "2026-09-29", days: 30 });
check("dates asked backwards are put in order",
  periodOf({ period: "dates", from: "2026-09-20", to: "2026-09-10" }, "2026-09-29"),
  { kind: "dates", from: "2026-09-10", to: "2026-09-20", days: 11 });
check("dates over the api's 62 days are cut to the 62 ending on `to`, and say so",
  (({ from, to, days, note }) => [from, to, days, !!note])(periodOf({ from: "2026-06-01", to: "2026-09-29" }, "2026-09-29")),
  ["2026-07-30", "2026-09-29", 62, true]);
check("exactly 62 days is kept as asked",
  (({ from, days, note }) => [from, days, note])(periodOf({ from: "2026-07-30", to: "2026-09-29" }, "2026-09-29")),
  ["2026-07-30", 62, undefined]);
check("a date that is not one falls back to the week before `to`",
  (({ from, to }) => [from, to])(periodOf({ period: "dates", from: "2026-02-30", to: "2026-09-29" }, "2026-09-29")),
  ["2026-09-23", "2026-09-29"]);

const P = (text, heard = [], activities = []) => ({ text, heard: heard.map((name) => ({ name, at: 0 })), activities });
const chats = P("During superchat readings, Beryl recalls the fair.", ["Beryl"]);
const wrap = P("Beryl takes first place as the chess match wraps up.", ["Beryl"], ["game"]);
const both = P("Holmes and Lestrade argue about the bar.", ["Holmes", "Lestrade"], ["news", "reaction"]);
const kate = P("Holmes reads a call.", ["Holmes"], ["call-in"]);
check("the super chats are left out by their words, and a bit that wraps up is not",
  [isSuperChat(chats), isSuperChat(P("reading wrap-up super chats")), isSuperChat(wrap), isSuperChat(both)],
  [true, true, false, false]);
check("...only while skipping is on",
  [keepPoint(chats, [], [], true), keepPoint(chats, [], [], false)], [false, true]);
check("people narrow to the points ALL of them are heard in",
  [both, kate, wrap].map((p) => keepPoint(p, ["Holmes", "Lestrade"], [], true)), [true, false, false]);
check("labels narrow to the points carrying ANY of them",
  [both, kate, wrap].map((p) => keepPoint(p, [], ["call-in", "game"], true)), [false, true, true]);
check("names are ranked by the points they are heard in",
  heardCounts([both, kate, wrap, P("x", ["Holmes", "Holmes"])]), [["Holmes", 3], ["Beryl", 1], ["Lestrade", 1]]);
check("a label keeps one color, from the ones the stylesheet has",
  [actClass("chase") === actClass("chase"), actClass("chase") === actClass("reveal"),
   ["chase", "reveal", "", "déjà vu"].every((l) => Number(actClass(l).slice(4)) < ACTIVITY_COLORS)], [true, false, true]);
check("labels are counted, the most used first",
  labelCounts([both, kate, wrap, P("x", [], ["news"])]),
  [["news", 2], ["call-in", 1], ["game", 1], ["reaction", 1]]);

check("a quote loses its (t=...) citations, closed or cut off",
  plainQuote("he was clowning on him (t=1987–2010) at the meetup (t=1987-20"), "he was clowning on him at the meetup");

check("a thread's name loses the year the lore adds, and keeps any other bracket",
  [threadName("Girl with a Microphone's list (September 2026)"), threadName("'Benjamin Button Yahoo' (Beryl Morenstein, September 2026)"),
   threadName("Love Island USA (summer 2026)"), threadName("The Violin (the bit)"), threadName("David Lynch")],
  ["Girl with a Microphone's list", "'Benjamin Button Yahoo'", "Love Island USA", "The Violin (the bit)", "David Lynch"]);

for (const f of FAILED) console.log(f);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
