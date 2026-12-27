import type { LoreEdge, LoreNode } from "./api";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";

/* An unresolved [[slug]] is deliberate (a node worth writing later), so it is
   rendered as its own text, never as a dead link. */
export type BodyPart = { text: string } | { slug: string; label: string };

export function bodyParts(body: string | null | undefined,
                          known: ReadonlySet<string>,
                          nameOf: (slug: string) => string | undefined = () => undefined): BodyPart[] {
  const out: BodyPart[] = [];
  const src = body ?? "";
  let i = 0;
  for (const m of src.matchAll(/\[\[([a-z0-9-]+)\]\]/g)) {
    const at = m.index ?? 0;
    if (at > i) out.push({ text: src.slice(i, at) });
    const slug = m[1];
    if (known.has(slug)) out.push({ slug, label: nameOf(slug) ?? slug.replace(/-/g, " ") });
    else out.push({ text: nameOf(slug) ?? slug.replace(/-/g, " ") });
    i = at + m[0].length;
  }
  if (i < src.length) out.push({ text: src.slice(i) });
  return out;
}

/* Sub-linear in refs: the busiest nodes carry orders of magnitude more refs,
   and a linear radius would draw the rest as dots. */
export const RADIUS_MIN = 5, RADIUS_MAX = 26;
export const radius = (refs: number, max: number): number =>
  Math.min(RADIUS_MAX,
           RADIUS_MIN + (RADIUS_MAX - RADIUS_MIN) * Math.sqrt(Math.max(0, refs) / Math.max(1, max)));

export function years(nodes: readonly LoreNode[]): string[] {
  const ys = new Set<string>();
  for (const n of nodes) for (const y of Object.keys(n.by_year ?? {})) ys.add(y);
  return [...ys].sort();
}

/* A node with no by_year at all is alive in every year: its refs could not be
   dated, and hiding it would assert an absence the data does not support. */
export const aliveIn = (n: LoreNode, year: string | null): boolean =>
  !year || Object.keys(n.by_year ?? {}).length === 0 || (n.by_year[year] ?? 0) > 0;

export const kindCounts = (nodes: readonly LoreNode[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const n of nodes) out[n.kind] = (out[n.kind] ?? 0) + 1;
  return out;
};

export function visible(g: { nodes: readonly LoreNode[]; edges: readonly LoreEdge[] },
                        kinds: ReadonlySet<string>, year: string | null) {
  const nodes = g.nodes.filter((n) => (kinds.size === 0 || kinds.has(n.kind)) && aliveIn(n, year));
  const on = new Set(nodes.map((n) => n.slug));
  const edges = g.edges.filter((e) => on.has(e.a) && on.has(e.b));
  return { nodes, edges };
}

/* [out, in]: the graph stores `a part_of b`, which on b's page has to read the
   other way round. */
const SAYS: Record<string, [string, string]> = {
  recurs_in: ["recurs in", "is where it recurs"],
  originated_at: ["started at", "is where it started"],
  involves: ["involves", "is involved in"],
  part_of: ["is part of", "contains"],
  leads_to: ["leads to", "came out of"],
  mocks: ["mocks", "is mocked by"],
  same_as: ["is the same as", "is the same as"],
  contrasts: ["is set against", "is set against"],
  features: ["features", "appears in"],
  references: ["references", "is referenced by"],
};
export const relationSays = (relation: string, direction: "in" | "out" = "out"): string =>
  (SAYS[relation] ?? [relation.replace(/_/g, " "), relation.replace(/_/g, " ")])[direction === "out" ? 0 : 1];

export type View = { k: number; tx: number; ty: number; rot: number };
export const VIEW_HOME: View = { k: 1, tx: 0, ty: 0, rot: 0 };
export const ZOOM_MIN = 0.35, ZOOM_MAX = 8;
/* `fit` may go further out than a reader's zoom, or a graph wider than the
   frame at ZOOM_MIN could not be framed at all. */
export const FIT_FLOOR = 0.02;
export const clampZoom = (k: number, min = ZOOM_MIN, max = ZOOM_MAX): number => Math.min(max, Math.max(min, k));
export const zoomFloor = (fitK: number): number => Math.min(ZOOM_MIN, fitK * 0.8);

/* world (layout coordinates) -> screen (svg user units) */
export function toScreen(p: { x: number; y: number }, v: View): { x: number; y: number } {
  const c = Math.cos(v.rot), s = Math.sin(v.rot);
  return { x: v.tx + v.k * (c * p.x - s * p.y), y: v.ty + v.k * (s * p.x + c * p.y) };
}
/* screen -> world: what the pointer is actually over */
export function toWorld(p: { x: number; y: number }, v: View): { x: number; y: number } {
  const c = Math.cos(v.rot), s = Math.sin(v.rot);
  const dx = (p.x - v.tx) / v.k, dy = (p.y - v.ty) / v.k;
  return { x: c * dx + s * dy, y: -s * dx + c * dy };
}

/* Whatever is under the cursor stays under the cursor. */
export function zoomAbout(v: View, factor: number, at: { x: number; y: number }, min = ZOOM_MIN): View {
  const k = clampZoom(v.k * factor, min);
  if (k === v.k) return v;
  const w = toWorld(at, v);
  const c = Math.cos(v.rot), s = Math.sin(v.rot);
  return { ...v, k, tx: at.x - k * (c * w.x - s * w.y), ty: at.y - k * (s * w.x + c * w.y) };
}

export function rotateAbout(v: View, radians: number, at: { x: number; y: number }): View {
  const rot = v.rot + radians;
  const w = toWorld(at, v);
  const c = Math.cos(rot), s = Math.sin(rot);
  return { ...v, rot, tx: at.x - v.k * (c * w.x - s * w.y), ty: at.y - v.k * (s * w.x + c * w.y) };
}

export const panBy = (v: View, dx: number, dy: number): View => ({ ...v, tx: v.tx + dx, ty: v.ty + dy });

export function fit(points: readonly { x?: number; y?: number; r?: number }[],
                    frame: { w: number; h: number }, pad = 28): View {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length === 0) return VIEW_HOME;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    const r = p.r ?? 0;
    x0 = Math.min(x0, p.x! - r); x1 = Math.max(x1, p.x! + r);
    y0 = Math.min(y0, p.y! - r); y1 = Math.max(y1, p.y! + r);
  }
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const k = clampZoom(Math.min((frame.w - 2 * pad) / w, (frame.h - 2 * pad) / h), FIT_FLOOR);
  return { k, rot: 0, tx: frame.w / 2 - k * (x0 + x1) / 2, ty: frame.h / 2 - k * (y0 + y1) / 2 };
}

export type Box = { x0: number; y0: number; x1: number; y1: number };
export function graphBox(points: readonly { x?: number; y?: number; r?: number }[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const r = p.r ?? 0;
    x0 = Math.min(x0, p.x! - r); x1 = Math.max(x1, p.x! + r);
    y0 = Math.min(y0, p.y! - r); y1 = Math.max(y1, p.y! + r);
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

/* On each axis a graph that fits in the frame stays wholly in it; a larger
   one keeps at least `share` of the frame filled. The box goes through the
   view corner by corner, because rotation makes it not axis-aligned. */
export function keepInFrame(v: View, box: Box | null, frame: { w: number; h: number }, share = 0.25): View {
  if (!box) return v;
  const corners = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x0, y: box.y1 }, { x: box.x1, y: box.y1 }]
    .map((p) => toScreen(p, v));
  const sx0 = Math.min(...corners.map((p) => p.x)), sx1 = Math.max(...corners.map((p) => p.x));
  const sy0 = Math.min(...corners.map((p) => p.y)), sy1 = Math.max(...corners.map((p) => p.y));
  const keep = (size: number, room: number) => (size <= room ? size : room * share);
  const kx = keep(sx1 - sx0, frame.w), ky = keep(sy1 - sy0, frame.h);
  let dx = 0, dy = 0;
  if (sx1 < kx) dx = kx - sx1; else if (sx0 > frame.w - kx) dx = frame.w - kx - sx0;
  if (sy1 < ky) dy = ky - sy1; else if (sy0 > frame.h - ky) dy = frame.h - ky - sy0;
  return dx || dy ? panBy(v, dx, dy) : v;
}

export const labelVisible = (r: number, v: View, forced = false): boolean => forced || r * v.k >= 11;

/* A kind with no hue gets one hashed from its name. This must stay the same
   function as the api's `kind_hue`, so an unknown kind still gets the colour
   the api would have given it. */
export const hashHue = (kind: string): number => {
  let h = 0;
  for (const ch of kind) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 360;
  return h;
};
export type Hued = { kind: string; hue?: number | null };
export const hueOf = (x: Hued): number => (x.hue ?? hashHue(x.kind));
export const kindColour = (x: Hued, alpha = 1, light = 52): string =>
  `hsl(${hueOf(x)} 55% ${light}% / ${alpha})`;

export type KindEntry = { kind: string; label: string; hue?: number | null; count: number };
export function kindsFor(g: { nodes: readonly { kind: string }[];
                              kinds?: readonly { kind: string; label?: string | null; hue?: number | null; count?: number }[] }): KindEntry[] {
  const counts = kindCounts(g.nodes as LoreNode[]);
  if (g.kinds && g.kinds.length) {
    return g.kinds.map((k) => ({ kind: k.kind, label: k.label || k.kind, hue: k.hue, count: counts[k.kind] ?? k.count ?? 0 }));
  }
  return Object.entries(counts).map(([kind, count]) => ({ kind, label: kind, hue: null, count }))
    .sort((a, b) => b.count - a.count || (a.kind < b.kind ? -1 : 1));
}

/* Strongest first; deterministic while nothing moves, so the map does not
   flicker as it settles. */
export type LabelBox = { slug: string; x: number; y: number; w: number; h: number; priority: number };
export function placeLabels(boxes: readonly LabelBox[], frame: { w: number; h: number }, pad = 2): Set<string> {
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const out = new Set<string>();
  for (const b of [...boxes].sort((a, c) => c.priority - a.priority || (a.slug < c.slug ? -1 : 1))) {
    const x0 = b.x - b.w / 2 - pad, x1 = b.x + b.w / 2 + pad, y0 = b.y - b.h - pad, y1 = b.y + pad;
    if (x1 < 0 || y1 < 0 || x0 > frame.w || y0 > frame.h) continue;
    if (taken.some((t) => x0 < t.x1 && x1 > t.x0 && y0 < t.y1 && y1 > t.y0)) continue;
    taken.push({ x0, y0, x1, y1 });
    out.add(b.slug);
  }
  return out;
}

/* One sentence shared by every place that says it, so they cannot drift apart.
   It scopes the claim to the map, not to everything on the page. */
export const AI_DISCLOSURE = "The map, its connections and summaries are generated by an AI model.";

/* An authored ref's method is the string "authored", not absent; only the
   derive's own methods count as derived. */
const DERIVED_METHODS = new Set(["phrase", "chapter"]);
export const isAuthored = (m: { method?: string | null }): boolean =>
  !m.method || !DERIVED_METHODS.has(m.method);

export type Node = SimulationNodeDatum & LoreNode & { r: number };
export type Edge = SimulationLinkDatum<Node> & { e: LoreEdge };
export const W = 960, H = 620;
const TICKS = 260;

export function build(nodes: LoreNode[], edges: LoreEdge[]) {
  const maxRefs = Math.max(1, ...nodes.map((n) => n.refs));
  const ns: Node[] = nodes.map((n) => ({ ...n, r: radius(n.refs, maxRefs) }));
  const bySlug = new Map(ns.map((n) => [n.slug, n]));
  const es: Edge[] = edges.filter((e) => bySlug.has(e.a) && bySlug.has(e.b))
    .map((e) => ({ source: bySlug.get(e.a)!, target: bySlug.get(e.b)!, e }));
  return { ns, es };
}

export function simulation(ns: Node[], es: Edge[]): Simulation<Node, Edge> {
  return forceSimulation(ns)
    .force("link", forceLink<Node, Edge>(es).id((n) => n.slug).distance(70).strength(0.4))
    .force("charge", forceManyBody<Node>().strength((n) => -70 - 6 * n.r))
    .force("center", forceCenter(W / 2, H / 2).strength(0.05))
    /* Without these a node with no edge drifts to the rim. */
    .force("x", forceX(W / 2).strength(0.02))
    .force("y", forceY(H / 2).strength(0.02))
    .force("collide", forceCollide<Node>((n) => n.r + 4).strength(0.9));
}

/* Computed the same way on the server and on the first client render, so
   hydration matches. */
export function settled(nodes: LoreNode[], edges: LoreEdge[]) {
  const { ns, es } = build(nodes, edges);
  const sim = simulation(ns, es).stop();
  for (let i = 0; i < TICKS; i++) sim.tick();
  return { ns, es };
}

/* Rounded to two decimals so the server and the browser get the same numbers. */
export type Layout = Record<string, [number, number]>;
export function layoutOf(nodes: LoreNode[], edges: LoreEdge[]): Layout {
  const out: Layout = {};
  for (const n of settled(nodes, edges).ns) out[n.slug] = [Math.round((n.x ?? 0) * 100) / 100, Math.round((n.y ?? 0) * 100) / 100];
  return out;
}
/* A frame from positions already computed; null when any node is missing
   from them, and the caller lays the graph out itself. */
export function placed(nodes: LoreNode[], edges: LoreEdge[], layout: Layout) {
  const { ns, es } = build(nodes, edges);
  for (const n of ns) {
    const p = layout[n.slug];
    if (!p) return null;
    n.x = p[0]; n.y = p[1]; n.vx = 0; n.vy = 0;
  }
  return { ns, es };
}

