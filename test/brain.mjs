import { layoutOf, placed, settled, aliveIn, bodyParts, isAuthored, clampZoom, fit, graphBox, keepInFrame, zoomFloor, FIT_FLOOR, hashHue, hueOf, kindColour, kindsFor, placeLabels, kindCounts, labelVisible, panBy, radius, RADIUS_MAX, RADIUS_MIN, relationSays, rotateAbout, toScreen, toWorld, VIEW_HOME, visible, years, ZOOM_MAX, ZOOM_MIN, zoomAbout } from "../lib/brain.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

const known = new Set(["the-violin", "holmes"]);
const names = (s) => ({ "the-violin": "The violin", holmes: "Holmes" }[s]);

check("a known link becomes a link",
  bodyParts("see [[the-violin]] for this", known, names),
  [{ text: "see " }, { slug: "the-violin", label: "The violin" }, { text: " for this" }]);

// A link to a node that does not exist yet is deliberate; rendering it as a link would 404.
check("an unknown link renders as words, not a link",
  bodyParts("see [[the-bidet]] for this", known, names),
  [{ text: "see " }, { text: "the bidet" }, { text: " for this" }]);
check("...and nothing in that output is linkable",
  bodyParts("[[nope]] [[the-violin]]", known, names).filter((p) => "slug" in p).map((p) => p.slug),
  ["the-violin"]);

check("no brackets reach the reader",
  bodyParts("a [[nope]] b [[holmes]] c", known, names).map((p) => ("slug" in p ? p.label : p.text)).join(""),
  "a nope b Holmes c");
check("a body with no links is one part",
  bodyParts("plain words", known, names), [{ text: "plain words" }]);
check("an empty body is nothing at all", bodyParts(null, known, names), []);

// Size is sub-linear: refs span two orders of magnitude, and a linear radius would draw most nodes as a dot.
check("the biggest node takes the biggest radius", radius(400, 400), RADIUS_MAX);
check("a node with nothing still has a body", radius(0, 400), RADIUS_MIN);
const small = radius(4, 400), half = radius(200, 400);
check("a node with 1% of the evidence is not 1% of the size", small > RADIUS_MIN + 1, true);
check("...and half the evidence is more than half the radius",
  half > RADIUS_MIN + (RADIUS_MAX - RADIUS_MIN) / 2, true);
check("radius never runs away on a bad max", radius(10, 0) <= RADIUS_MAX, true);

const N = (slug, kind, by_year) => ({ slug, kind, name: slug, refs: 1, episodes: 1, degree: 0, id: 1, summary: null, first: null, last: null, by_year });
const nodes = [N("a", "person", { 2017: 3, 2018: 1 }), N("b", "joke", { 2019: 2 }), N("c", "topic", {})];

check("the years come from the evidence", years(nodes), ["2017", "2018", "2019"]);
check("a node is alive in a year its evidence names", aliveIn(nodes[0], "2017"), true);
check("and dead in one it does not", aliveIn(nodes[0], "2019"), false);
check("no year means every node is alive", nodes.map((n) => aliveIn(n, null)), [true, true, true]);
// An undated node has an EMPTY by_year; hiding it in every year would assert an absence the data does not support.
check("an undated node is not hidden by the scrubber", aliveIn(nodes[2], "2019"), true);

check("kinds are counted, not assumed", kindCounts(nodes), { person: 1, joke: 1, topic: 1 });

const edges = [{ id: 1, a: "a", b: "b", relation: "involves", weight: 1, note: null, refs: 0 }];
check("an edge survives only while both ends do",
  visible({ nodes, edges }, new Set(["person", "joke"]), null).edges.length, 1);
check("filtering one end takes the edge with it",
  visible({ nodes, edges }, new Set(["person"]), null).edges.length, 0);
check("the year scrubber drops edges the same way",
  visible({ nodes, edges }, new Set(), "2017").edges.length, 0);
check("an empty kind set means all kinds",
  visible({ nodes, edges }, new Set(), null).nodes.length, 3);

// The graph stores `a part_of b`; on b's page the row has to read the other way round.
check("a relation reads forwards from the node that owns it", relationSays("part_of", "out"), "is part of");
check("...and backwards from the other end", relationSays("part_of", "in"), "contains");
check("the two directions are not the same words",
  relationSays("leads_to", "out") !== relationSays("leads_to", "in"), true);
check("a symmetric relation reads the same both ways",
  relationSays("same_as", "out") === relationSays("same_as", "in"), true);
check("an unknown relation is still readable", relationSays("rhymes_with", "out"), "rhymes with");

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const roundtrip = (v, p) => { const q = toWorld(toScreen(p, v), v); return [near(q.x, p.x), near(q.y, p.y)]; };

check("screen and world are inverses at home", roundtrip(VIEW_HOME, { x: 3, y: -7 }), [true, true]);
check("...after a pan", roundtrip(panBy(VIEW_HOME, 40, -12), { x: 3, y: -7 }), [true, true]);
check("...after a zoom", roundtrip({ k: 2.5, tx: 10, ty: 4, rot: 0 }, { x: 3, y: -7 }), [true, true]);
check("...and after a rotation, which is where the signs go wrong",
  roundtrip({ k: 1.7, tx: -20, ty: 9, rot: 0.9 }, { x: 3, y: -7 }), [true, true]);

const at = { x: 300, y: 200 };
const before = toWorld(at, VIEW_HOME);
const zoomed = zoomAbout(VIEW_HOME, 2, at);
const after = toWorld(at, zoomed);
check("the point under the cursor does not move while zooming",
  [near(before.x, after.x, 1e-9), near(before.y, after.y, 1e-9)], [true, true]);
check("...and it zoomed", zoomed.k, 2);
const spun = rotateAbout({ k: 1.4, tx: 30, ty: -5, rot: 0.2 }, 0.7, at);
const afterSpin = toWorld(at, spun);
const beforeSpin = toWorld(at, { k: 1.4, tx: 30, ty: -5, rot: 0.2 });
check("the point under the cursor does not move while rotating",
  [near(beforeSpin.x, afterSpin.x, 1e-9), near(beforeSpin.y, afterSpin.y, 1e-9)], [true, true]);

check("zoom cannot run away", [clampZoom(1e6), clampZoom(0)], [ZOOM_MAX, ZOOM_MIN]);
check("a zoom already at the stop is not a new view",
  zoomAbout({ k: ZOOM_MAX, tx: 5, ty: 5, rot: 0 }, 2, at).tx, 5);

const pts = [{ x: 0, y: 0, r: 10 }, { x: 900, y: 600, r: 10 }, { x: 450, y: 300, r: 4 }];
const frame = { w: 960, h: 620 };
const v = fit(pts, frame);
const inside = pts.map((p) => { const s = toScreen(p, v); return s.x >= 0 && s.x <= frame.w && s.y >= 0 && s.y <= frame.h; });
check("fit puts every node inside the frame", inside, [true, true, true]);
check("fit centres what it framed",
  [near(toScreen({ x: 450, y: 300 }, v).x, 480, 1e-6), near(toScreen({ x: 450, y: 300 }, v).y, 310, 1e-6)],
  [true, true]);
check("fit of nothing is home", fit([], frame), VIEW_HOME);
check("fit ignores a node the layout never placed",
  fit([{ x: 10, y: 10, r: 2 }, { r: 2 }], frame).k <= ZOOM_MAX, true);

check("a small node hides its label until you zoom in",
  [labelVisible(6, { ...VIEW_HOME, k: 1 }), labelVisible(6, { ...VIEW_HOME, k: 3 })], [false, true]);
check("the selected node keeps its label however far out you are",
  labelVisible(6, { ...VIEW_HOME, k: 0.4 }, true), true);

const B = (slug, x, y, priority, w = 40, h = 10) => ({ slug, x, y, w, h, priority });
const frame2 = { w: 400, h: 300 };

check("two labels that do not touch are both drawn",
  [...placeLabels([B("a", 50, 50, 1), B("b", 300, 250, 2)], frame2)].sort(), ["a", "b"]);
check("a label that would land on another is dropped",
  [...placeLabels([B("weak", 100, 100, 1), B("strong", 110, 100, 9)], frame2)], ["strong"]);
check("...and the one that survives is the one carrying more",
  [...placeLabels([B("strong", 110, 100, 9), B("weak", 100, 100, 1)], frame2)], ["strong"]);
check("a label off the frame is not drawn", [...placeLabels([B("gone", -500, 50, 9)], frame2)], []);
// Stable order, or equal-priority labels swap places between frames while the layout settles.
check("ties break the same way every time",
  [[...placeLabels([B("b", 100, 100, 1), B("a", 108, 100, 1)], frame2)],
   [...placeLabels([B("a", 108, 100, 1), B("b", 100, 100, 1)], frame2)]],
  [["a"], ["a"]]);

// The api hashes a kind with no hue the same way and checks the same vector, so the two must agree.
check("hashHue: stable, and the vector the api is checked against",
  [hashHue("person"), hashHue("sponsor"), hashHue("motif"), hashHue("")], [213, 98, 63, 0]);
check("a declared hue wins over the hashed one", hueOf({ kind: "person", hue: 7 }), 7);
check("...and an absent one falls back to the hash, not to one colour for everything",
  [hueOf({ kind: "person" }), hueOf({ kind: "person", hue: null })], [213, 213]);
check("a colour is a colour", /^hsl\(7 /.test(kindColour({ kind: "x", hue: 7 })), true);
const G = { nodes: [{ kind: "b" }, { kind: "a" }, { kind: "a" }],
            kinds: [{ kind: "b", label: "Bee", hue: 5, count: 1 }, { kind: "a", label: "Ay", hue: 9, count: 2 }] };
check("kindsFor: the workspace's order and labels, as sent", kindsFor(G).map((k) => [k.kind, k.label, k.count]),
  [["b", "Bee", 1], ["a", "Ay", 2]]);
check("kindsFor: with no vocabulary sent, the biggest kind first",
  kindsFor({ nodes: G.nodes }).map((k) => [k.kind, k.label, k.count]), [["a", "a", 2], ["b", "b", 1]]);

check("a reader's moment is authored, by the method the api actually sends",
  [isAuthored({ method: "authored" }), isAuthored({ method: null }), isAuthored({})], [true, true, true]);
check("the derive's own methods are not",
  [isAuthored({ method: "phrase" }), isAuthored({ method: "chapter" })], [false, false]);

{
  const frame = { w: 960, h: 620 };
  // wider than the frame even at the old floor: 0.35 * 6000 = 2100 px
  const wide = [{ x: -3000, y: -400 }, { x: 3000, y: 400 }, { x: 0, y: 0 }];
  const v = fit(wide, frame);
  const inside = wide.map((p) => toScreen(p, v)).every((p) => p.x >= 0 && p.x <= frame.w && p.y >= 0 && p.y <= frame.h);
  check("fit frames a graph wider than the old zoom floor", inside, true);
  check("...by going below that floor, not by stopping at it", v.k < ZOOM_MIN && v.k >= FIT_FLOOR, true);
  const floor = zoomFloor(v.k);
  let z = { ...VIEW_HOME };
  for (let i = 0; i < 40; i++) z = zoomAbout(z, 1 / 1.35, { x: 480, y: 310 }, floor);
  check("a reader can zoom out as far as the whole graph", z.k <= v.k, true);
  check("...and no further than a little past it", z.k, floor);
  check("a small graph keeps the ordinary floor", zoomFloor(2), ZOOM_MIN);

  const box = graphBox([{ x: -100, y: -50 }, { x: 100, y: 50 }]);
  check("the box is the extent of the nodes", box, { x0: -100, y0: -50, x1: 100, y1: 50 });
  const home = { k: 1, rot: 0, tx: 480, ty: 310 };
  check("a view that shows the graph is left alone", keepInFrame(home, box, frame), home);
  const lost = keepInFrame(panBy(home, 5000, -4000), box, frame);
  const c = [toScreen({ x: -100, y: -50 }, lost), toScreen({ x: 100, y: 50 }, lost)];
  const onX = Math.min(frame.w, Math.max(c[0].x, c[1].x)) - Math.max(0, Math.min(c[0].x, c[1].x));
  const onY = Math.min(frame.h, Math.max(c[0].y, c[1].y)) - Math.max(0, Math.min(c[0].y, c[1].y));
  check("a drag far off to the side is pulled back until the graph shows", [Math.round(onX), Math.round(onY)], [200, 100]);
  const turned = keepInFrame(panBy({ ...home, rot: Math.PI / 2 }, -9000, 0), box, frame);
  const t = toScreen({ x: 0, y: 0 }, turned);
  check("...and the same when the map is rotated", t.x > 0 && t.x < frame.w, true);
  // 600 wide: bigger than a quarter of the frame, smaller than all of it
  const mid = graphBox([{ x: -300, y: -50 }, { x: 300, y: 50 }]);
  const nudged = keepInFrame(panBy(home, 420, 0), mid, frame);
  check("a graph smaller than the frame cannot be pushed partly off it",
    [toScreen({ x: 300, y: 0 }, nudged).x, toScreen({ x: -300, y: 0 }, nudged).x], [960, 360]);
  const big = graphBox([{ x: -2000, y: -50 }, { x: 2000, y: 50 }]);
  const far = keepInFrame(panBy(home, 9000, 0), big, frame);
  check("a graph wider than the frame keeps a quarter of it filled",
    frame.w - toScreen({ x: -2000, y: 0 }, far).x, 240);
  check("no nodes, no clamp", keepInFrame(panBy(home, 5000, 0), null, frame).tx, 5480);
}

// The stylesheet's later rule wins, so a class the map uses must not be one another page already styles.
{
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const classes = (src) => new Set([...src.matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\})/g)]
    .flatMap((m) => (m[1] ?? m[2]).split(/\s+/)).filter((c) => /^[a-z][a-z0-9-]*$/.test(c)));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []; });
  const mine = classes(readFileSync("components/Brain.tsx", "utf8"));
  const shared = new Set(["label", "chip", "sorts", "faint", "sr-only", "hrs"]);
  const others = walk("app").concat(walk("components"))
    .filter((f) => !/(Brain|EpisodeLore)\.tsx$/.test(f) && !/[\\/]lore[\\/]/.test(f));
  const clash = [];
  for (const f of others) for (const c of classes(readFileSync(f, "utf8"))) if (mine.has(c) && !shared.has(c) && c.startsWith("br")) clash.push(`${c} (${f})`);
  check("no class of the map is also a class of another page", [...new Set(clash)].sort(), []);
}

/* A frame from the handed-down positions must be the one the layout computes, or the canvas jumps on mount. */
{
  const L = (slug, refs) => ({ slug, kind: "person", name: slug, refs, episodes: 1, degree: 1, id: 1, summary: null, first: "2019-01-01", last: "2020-01-01", by_year: { 2019: refs } });
  const ns = [L("a", 9), L("b", 3), L("c", 5), L("d", 1)];
  const es = [{ id: 1, a: "a", b: "b", relation: "involves", weight: 1, note: null, refs: 0 },
              { id: 2, a: "a", b: "c", relation: "involves", weight: 1, note: null, refs: 0 }];
  const lay = layoutOf(ns, es);
  const fresh = settled(ns, es).ns.map((n) => [n.slug, Math.round(n.x * 100) / 100, Math.round(n.y * 100) / 100]);
  const fromLayout = placed(ns, es, lay).ns.map((n) => [n.slug, n.x, n.y]);
  check("layout: a frame from the handed-down positions is the frame the layout computes", fromLayout, fresh);
  check("layout: every node has a position and the positions are finite",
        Object.values(lay).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) && Object.keys(lay).length, 4);
  check("layout: a node the positions do not know means laying the graph out afresh",
        placed([...ns, L("e", 2)], es, lay), null);
}

console.log(`\n${PASS} passed, ${FAILED.length} failed`);
for (const f of FAILED) console.log(f);
process.exit(FAILED.length ? 1 : 0);
