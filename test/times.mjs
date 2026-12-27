/* The model sometimes cites a span or a list despite its directive, and the
   readings already exist, so the renderer has to cope rather than the prompt. */
import { barHasContent, momentSeconds, timeParts, TEASER_COPY } from "../lib/results.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

check("the not-yet-read placeholders carry no dash",
      Object.values(TEASER_COPY).filter((t) => /[—–]|--/.test(t)), []);

check("an episode bar with a length and nothing on it is not drawn; one with chapters or hits is, and none without a length",
      [barHasContent({ extent: 13320, chapters: [], sections: [], lines: [], caps: [] }),
       barHasContent({ extent: 10715, chapters: [{ t: 0, title: "Intro" }], sections: [], lines: [], caps: [] }),
       barHasContent({ extent: 13320, chapters: [], sections: [{ id: "s", start: 0, end: 60 }], lines: [], caps: [] }),
       barHasContent({ extent: 13320, chapters: [], sections: [], lines: [120], caps: [] }),
       barHasContent({ extent: null, chapters: [{ t: 0, title: "Intro" }], sections: [], lines: [], caps: [] })],
      [false, true, true, true, false]);
check("...and an episode with no chapters but labelled stretches draws its bar, for the band (#1448)",
      barHasContent({ extent: 13320, chapters: [], sections: [], lines: [], caps: [], acts: [{ start: 0, end: 60, activities: ["argument"] }] }),
      true);

check("a range becomes one chip, played from its start",
      timeParts("he sounds one step away (t=4913–t=4931)."),
      [{ text: "he sounds one step away" },
       { label: "1:21:53–1:22:11", seconds: 4913 },
       { text: "." }]);

for (const [name, dash] of [["en", "–"], ["em", "—"], ["hyphen", "-"]]) {
  check(`a ${name} dash range is still one chip`,
        timeParts(`x (t=10${dash}t=20) y`).filter((t) => "label" in t),
        [{ label: "0:10–0:20", seconds: 10 }]);
}

/* The range alternative is first in the pattern, which stops a bare `(t=N)`
   matching the opening half of a range. */
check("a bare (t=N) is unchanged",
      timeParts("said it (t=600) then"),
      [{ text: "said it" }, { label: "10:00", seconds: 600 }, { text: " then" }]);
check("a bracketed label with its stamp is unchanged",
      timeParts("[1:53:33] (t=6814) after"),
      [{ label: "1:53:33", seconds: 6814 }, { text: " after" }]);
check("a bracketed label alone is unchanged",
      timeParts("[2:05] after"),
      [{ label: "2:05", seconds: 125 }, { text: " after" }]);

check("a range whose second half drops the t= is still one chip",
      timeParts("wrapping up (t=2053–2094)."),
      [{ text: "wrapping up" },
       { label: "34:13–34:54", seconds: 2053 },
       { text: "." }]);
check("a comma list becomes one chip per second, each played from itself",
      timeParts("twice (t=6611, t=6720)"),
      [{ text: "twice" },
       { label: "1:50:11", seconds: 6611 },
       { label: "1:52:00", seconds: 6720 }]);
check("a comma list may drop the second t= too",
      timeParts("x (t=4758, 4892) y").filter((t) => "label" in t),
      [{ label: "1:19:18", seconds: 4758 }, { label: "1:21:32", seconds: 4892 }]);
check("`to` reads as a range, not as two moments",
      timeParts("x (t=2600 to t=2660) y").filter((t) => "label" in t),
      [{ label: "43:20–44:20", seconds: 2600 }]);
check("a list mixing a range and a point keeps both",
      timeParts("x (t=2330–t=2367, t=2512) y").filter((t) => "label" in t),
      [{ label: "38:50–39:27", seconds: 2330 }, { label: "41:52", seconds: 2512 }]);
check("the prose around a list loses the citation and its leading space, nothing else",
      timeParts("said so (t=10, 20) then").filter((t) => "text" in t),
      [{ text: "said so" }, { text: " then" }]);
check("a parenthesis without t= is left as prose",
      timeParts("he paid (1200 dollars) for it"),
      [{ text: "he paid (1200 dollars) for it" }]);

const trial = { seconds: 6127, until: 6749,
  quote: "Watson looks back on the year since the trial ended (t=6520). He says what it cost them (t=6540)" };
check("a lore moment plays from the FIRST second its quote cites", momentSeconds(trial), 6520);
check("a quote that cites nothing plays from the division", momentSeconds({ ...trial, quote: "no citation here" }), 6127);
check("a cited second before the division is somewhere else, and the division stands",
      momentSeconds({ ...trial, quote: "as he said earlier (t=300), and now (t=6600)" }), 6600);
check("a cited second after the division is somewhere else too",
      momentSeconds({ ...trial, quote: "he returns to it later (t=9000)" }), 6127);
check("a span citation plays from its start", momentSeconds({ ...trial, quote: "the whole bit (t=6200-6300)" }), 6200);
check("a moment with no position stays without one", momentSeconds({ seconds: null, until: null, quote: "(t=5)" }), null);

/* `seconds` is where the service placed the quote: on its first citation when
   there is one, so the site must not walk on to a later citation. */
check("a moment already placed on its first citation stays there, not on the next",
      momentSeconds({ ...trial, seconds: 6520 }), 6520);
check("a placed moment whose quote cites nothing plays from the placed second",
      momentSeconds({ seconds: 7010, until: 7203, quote: "Holmes sets a watch on the back door" }), 7010);

for (const line of FAILED) console.log(line);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
