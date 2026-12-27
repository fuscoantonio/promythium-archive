import type { Happening, Moment, OnScreenHit } from "./api";
import { SERIES } from "./site.ts";

export type Source = "happened" | "speech" | "screen";
export const SOURCES: Source[] = ["happened", "speech", "screen"];

/* Seconds come from the `<external_id>@<seconds>` ref, not from a formatted
   position, whose grammar depends on the locator. */
export const refSeconds = (ref: string): number => {
  const i = ref.lastIndexOf("@");
  return i < 0 ? 0 : Number(ref.slice(i + 1)) || 0;
};

/* For a payload older than the numeric fields. Defaults to 0, since `NaN` in
   an SVG attribute is a warning per mark. */
export const parsePos = (s: string | null | undefined): number => {
  if (!s) return 0;
  const parts = s.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
};
export const secStart = (h: { section_start?: number; section_from: string }) =>
  Number.isFinite(h.section_start) ? (h.section_start as number) : parsePos(h.section_from);
export const secEnd = (h: { section_end?: number; section_until: string }) =>
  Number.isFinite(h.section_end) ? (h.section_end as number) : parsePos(h.section_until);

export const fmt = (secs: number): string => {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`
    : `${m}:${String(x).padStart(2, "0")}`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/* Lanes arrive already merged over a small gap, so an overlap is two people
   trading turns, not two people talking over each other. */
export function together(
  lanes: { name: string; spans: [number, number][] }[], min = 60, max = 6,
): { a: string; b: string; seconds: number }[] {
  const overlap = (x: [number, number][], y: [number, number][]) => {
    let i = 0, j = 0, total = 0;
    while (i < x.length && j < y.length) {
      const lo = Math.max(x[i][0], y[j][0]);
      const hi = Math.min(x[i][1], y[j][1]);
      if (hi > lo) total += hi - lo;
      if (x[i][1] < y[j][1]) i++; else j++;
    }
    return total;
  };
  const out: { a: string; b: string; seconds: number }[] = [];
  for (let i = 0; i < lanes.length; i++) {
    for (let j = i + 1; j < lanes.length; j++) {
      const s = overlap(lanes[i].spans, lanes[j].spans);
      if (s >= min) out.push({ a: lanes[i].name, b: lanes[j].name, seconds: s });
    }
  }
  return out.sort((p, q) => q.seconds - p.seconds).slice(0, max);
}

export const SERIES_NAMES = SERIES.length ? [...SERIES, "Other"] : [];
export function seriesOf(title: string | null | undefined): string {
  if (!SERIES.length) return "";
  const t = (title ?? "").toLowerCase();
  return SERIES.find((name) => t.includes(name.toLowerCase())) ?? "Other";
}

export function thisWeek<T extends { published_at: string | null }>(
  rows: T[], today: Date, within = 3, max = 6,
): (T & { years: number })[] {
  const y0 = today.getUTCFullYear();
  const doy = (d: Date) => Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000);
  const t = doy(today);
  const best = new Map<number, { row: T; dist: number }>();
  for (const r of rows) {
    if (!r.published_at) continue;
    const d = new Date(r.published_at.slice(0, 10) + "T00:00:00Z");
    const y = d.getUTCFullYear();
    if (Number.isNaN(y) || y >= y0) continue;
    let dist = Math.abs(doy(d) - t);
    dist = Math.min(dist, 365 - dist);          // late December against early January
    if (dist > within) continue;
    const had = best.get(y);
    if (!had || dist < had.dist) best.set(y, { row: r, dist });
  }
  return [...best.entries()].sort((a, b) => b[0] - a[0]).slice(0, max)
    .map(([y, { row }]) => ({ ...row, years: y0 - y }));
}

/* The archive's own noun for a count: "1 video", "2 videos". */
export const nounFor = (n: number, many: string): string => (n === 1 ? many.replace(/s$/, "") : many);

export const day = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? ""} ${y}`;
};
export const monthLabel = (ym: string): string =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ""} ${ym.slice(0, 4)}`;

/* The API route redirects to wherever the frames live, so this page never
   learns a storage host. */
export const frameUrl = (workspace: string, externalId: string, seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const id = encodeURIComponent(externalId);
  return `/api/proxy/${workspace}/frame/${id}/${s}`;
};

/* Pictures for a whole episode, best first, for `Frame` to walk until one
   loads. `external_id` is the video id in a YouTube workspace; any other id
   yields nothing and the caller falls back to its frame. `maxresdefault` is
   absent on older uploads, and `hqdefault` is left out on purpose: it is 4:3
   and letterboxes inside a 16:9 tile. */
const YT_ID = /^[\w-]{11}$/;

export const thumbUrls = (externalId: string): string[] =>
  YT_ID.test(externalId)
    ? [`https://i.ytimg.com/vi/${externalId}/maxresdefault.jpg`,
       `https://i.ytimg.com/vi/${externalId}/mqdefault.jpg`]
    : [];

export const youtubeAt = (href: string, seconds: number): string => {
  try {
    const u = new URL(href);
    u.searchParams.set("t", `${Math.max(0, Math.floor(seconds))}s`);
    return u.toString();
  } catch {
    return href;
  }
};

export type Group = {
  external_id: string;
  title: string;
  date: string | null;
  hits: Happening[];
  lines: Moment[];
  caps: OnScreenHit[];
};

export function group(hits: Happening[], lines: Moment[], caps: OnScreenHit[]): Group[] {
  const by = new Map<string, Group>();
  const at = (id: string, title: string | null, date: string | null) => {
    let g = by.get(id);
    if (!g) {
      g = { external_id: id, title: title ?? id, date, hits: [], lines: [], caps: [] };
      by.set(id, g);
    }
    if (!g.date && date) g.date = date;
    return g;
  };
  for (const h of hits) at(h.external_id, h.title, h.date ?? null).hits.push(h);
  for (const m of lines) at(m.external_id, m.title, m.date).lines.push(m);
  for (const c of caps) at(c.external_id, c.title, null).caps.push(c);
  for (const g of by.values()) {
    g.hits.sort((a, b) => secStart(a) - secStart(b));
    g.lines.sort((a, b) => anchorT(a) - anchorT(b));
    g.caps.sort((a, b) => refSeconds(a.ref) - refSeconds(b.ref));
  }
  return [...by.values()];
}

export type Sort = "hits" | "date" | "oldest";

/* Every source's score is on the same 0..1 scale, so the best is comparable
   across episodes; captions carry no score and count as weak. `sort=date`
   must stay newest first: it is the one in every shared link. An undated
   episode sits at the end of both date orders, or a naive ascending compare
   would open "oldest" with it. */
export function sortGroups(groups: Group[], sort: Sort): Group[] {
  const best = (g: Group) => Math.max(0,
    ...g.hits.map((h) => h.score ?? 0), ...g.lines.map((m) => m.score ?? 0), g.caps.length ? 0.3 : 0);
  const bulk = (g: Group) => g.hits.length * 10 + g.lines.length * 3 + Math.min(g.caps.length, 20) / 20;
  const byDate = (a: Group, b: Group, dir: 1 | -1) =>
    (!a.date || !b.date)
      ? (a.date ? 0 : 1) - (b.date ? 0 : 1)
      : dir * a.date.localeCompare(b.date);
  return [...groups].sort((a, b) =>
    sort === "date" ? byDate(a, b, -1)
      : sort === "oldest" ? byDate(a, b, 1)
      : best(b) - best(a) || bulk(b) - bulk(a) || byDate(a, b, -1));
}


/* A moment carries a window of lines; exactly one is the anchor. */
export function anchor(m: Moment) {
  return m.lines.find((l) => l.anchor) ?? m.lines[0];
}
export const anchorT = (m: Moment): number => anchor(m)?.t ?? refSeconds(m.ref);

export const inHit = (g: Group, t: number): Happening | undefined =>
  g.hits.find((h) => t >= secStart(h) && t < secEnd(h));

/* Heard and seen are kept apart: a person on camera who never speaks is the
   one fact no transcript search can produce. */
export type Presence = { name: string; heard: number; seen: number };

export function people(hits: Happening[]): Presence[] {
  const agg = new Map<string, Presence>();
  const bump = (n: string, k: "heard" | "seen") => {
    const p = agg.get(n) ?? { name: n, heard: 0, seen: 0 };
    p[k] += 1;
    agg.set(n, p);
  };
  for (const h of hits) {
    for (const p of h.heard ?? []) bump(p.name, "heard");
    for (const p of h.seen ?? []) bump(p.name, "seen");
  }
  return [...agg.values()].sort((a, b) => b.heard - a.heard || b.seen - a.seen || a.name.localeCompare(b.name));
}

/* Who says the matched lines, for an archive whose segments nothing has summarized. */
export function speakers(lines: Moment[]): Presence[] {
  const agg = new Map<string, Presence>();
  for (const m of lines) {
    const name = anchor(m)?.who;
    if (!name) continue;
    const p = agg.get(name) ?? { name, heard: 0, seen: 0 };
    p.heard += 1;
    agg.set(name, p);
  }
  return [...agg.values()].sort((a, b) => b.heard - a.heard || a.name.localeCompare(b.name));
}

export function hitMonths(groups: Group[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of groups) {
    const d = g.date;
    if (!d) continue;
    const m = d.slice(0, 7);
    out.set(m, (out.get(m) ?? 0) + 1);
  }
  return out;
}

export function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.slice(0, 7).split("-").map(Number);
  const [ly, lm] = last.slice(0, 7).split("-").map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/* Must match the search index's stopword list: a word the search did not
   require is not a word to highlight. */
const STOP = new Set(`a an the and or but if so of to in on at by for from with about as into
like through after over between out against during without before under around among is am are
was were be been being do does did doing have has had having i me my we our you your he him his
she her it its they them their what which who whom this that these those there here then than
too very can will just not no nor s t don`.split(/\s+/));

/* Under `similar` nothing is marked: a hit can share none of the words. */
export function terms(q: string, mode: string): string[] {
  if (!q || mode === "similar") return [];
  if (mode === "exact") return [q.trim()].filter(Boolean);
  const all = q.toLowerCase().match(/[\p{L}\p{N}']{2,}/gu) ?? [];
  const kept = all.filter((w) => !STOP.has(w));
  return kept.length ? kept : all;
}

const escapeRx = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type ReadingToken = { text: string } | { label: string; seconds: number };
// `[1:53:33] (t=6814)`, `[1:53:33]`, or one `(t=…)` parenthesis holding any
// number of seconds separated by commas, any dash or "to", each optionally
// re-prefixed with `t=`. Existing readings use every form, and a prompt change
// repairs none of them. The bracketed label must come first, or
// `[1:53:33] (t=6814)` matches only its `(t=…)` half.
const TIME_RX = /\[(\d{1,2}(?::\d{1,2}){1,2})\](?:\s*\(t=(\d+(?:\.\d+)?)\))?|\(t=\d+(?:\.\d+)?(?:\s*(?:[,;]|to\b|[\u2010-\u2015-])\s*(?:t=)?\d+(?:\.\d+)?)*\)/g;

/* An item holding two seconds is a span, one chip played from its start;
   two seconds a comma apart are two moments. */
function citationTokens(citation: string): ReadingToken[] {
  const out: ReadingToken[] = [];
  for (const item of citation.split(/[,;]/)) {
    const seconds = (item.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (!seconds.length) continue;
    const from = seconds[0];
    out.push(seconds.length > 1
      ? { label: `${fmt(from)}\u2013${fmt(seconds[1])}`, seconds: from }
      : { label: fmt(from), seconds: from });
  }
  return out;
}

export function timeParts(text: string): ReadingToken[] {
  const out: ReadingToken[] = [];
  let last = 0;
  for (const m of text.matchAll(TIME_RX)) {
    const i = m.index ?? 0;
    // a citation usually follows a space the prose no longer needs
    const start = m[1] === undefined && i > 0 && text[i - 1] === " " ? i - 1 : i;
    if (start > last) out.push({ text: text.slice(last, start) });
    if (m[1] !== undefined) {
      const label = m[1];
      const fromLabel = label.split(":").reduce((acc, part) => acc * 60 + Number(part), 0);
      out.push({ label, seconds: m[2] !== undefined ? Number(m[2]) : fromLabel });
    } else {
      out.push(...citationTokens(m[0]));
    }
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/* A length alone is not a reason to draw the bar: it would be an empty strip. */
export function barHasContent(b: { extent: number | null | undefined; chapters: unknown[];
                                   sections: unknown[]; lines: unknown[]; caps: unknown[];
                                   acts?: unknown[] }): boolean {
  if (!b.extent || b.extent <= 0) return false;
  return b.chapters.length > 0 || b.sections.length > 0 || b.lines.length > 0 || b.caps.length > 0
    || (b.acts?.length ?? 0) > 0;
}

/* A ref's span is often ten minutes; the second its quote cites is the one
   worth playing. A cited second outside the span refers elsewhere, and the
   span start stands. */
export function momentSeconds(m: { seconds: number | null; until?: number | null; quote: string | null }): number | null {
  if (m.seconds === null) return null;
  for (const tok of timeParts(m.quote ?? "")) {
    if ("seconds" in tok && tok.seconds >= m.seconds && (m.until == null || tok.seconds <= m.until)) return tok.seconds;
  }
  return m.seconds;
}

export function markParts(text: string, marks: string[], mode: string): string[] {
  if (!marks.length || !text) return [text];
  /* `exact` stays a bare substring and `words` prefix-matched per term:
     both have callers that mean them. */
  const whole = mode === "exact" || mode === "phrase";
  const pattern = mode === "exact" ? escapeRx(marks[0])
    : mode === "phrase" ? `\\b${escapeRx(marks[0])}\\b`
    : `\\b(?:${marks.map(escapeRx).join("|")})`;
  const rx = new RegExp(`(${pattern}${whole ? "" : "[\\p{L}\\p{N}']*"})`, "giu");
  return text.split(rx);
}

export function snippet(text: string, marks: string[], radius = 90): string {
  const lower = text.toLowerCase();
  let at = -1;
  for (const m of marks) {
    const j = lower.indexOf(m.toLowerCase());
    if (j >= 0 && (at < 0 || j < at)) at = j;
  }
  if (text.length <= radius * 2) return text;
  if (at < 0) return text.slice(0, radius * 2).trim() + "…";
  const a = Math.max(0, at - radius), b = Math.min(text.length, at + radius);
  return (a > 0 ? "…" : "") + text.slice(a, b).trim() + (b < text.length ? "…" : "");
}

export function excerpt(text: string, limit = 300): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (stop > limit * 0.5) return cut.slice(0, stop + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut) + "…";
}

export const initials = (name: string) =>
  name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();

/* A content with no segments holds no speech, so no search of it can match. */
export type TeaserState = "searchable" | "unprocessed";

export const teaserState = (segments: number | null | undefined): TeaserState =>
  (segments ?? 0) > 0 ? "searchable" : "unprocessed";

export const TEASER_COPY: Record<TeaserState, string> = {
  // commas, not dashes
  searchable: "Just in, the words are searchable, the summary is on its way.",
  unprocessed: "Just added, nothing has been worked out yet.",
};

/* `first` records each episode's first page, so episodes already on screen
   keep their place. */
export type Page<R> = { results: R[]; more?: boolean } | null;
export function joinPages<R extends { ref: string; external_id: string }>(pages: Page<R>[], first: Map<string, number>) {
  const seen = new Set<string>();
  const results: R[] = [];
  pages.forEach((p, k) => {
    for (const r of p?.results ?? []) {
      if (seen.has(r.ref)) continue;
      seen.add(r.ref);
      results.push(r);
      if (!first.has(r.external_id) || first.get(r.external_id)! > k) first.set(r.external_id, k);
    }
  });
  const last = pages[pages.length - 1];
  return { results, more: !!last?.more };
}

/* Under "most mentions" nothing on screen moves on "Show more": episodes page
   k first reached are ordered as they stood with pages up to k (`upTo(k)`),
   below every earlier page's. Ordering by full hits would reshuffle the top,
   since a later page adds hits to episodes already shown. */
export function pagedOrder(groups: Group[], sort: Sort, firstPage: Map<string, number>, pages: number,
                           upTo: (k: number) => Group[] = () => groups): Group[] {
  if (sort !== "hits") return sortGroups(groups, sort);
  const full = new Map(groups.map((g) => [g.external_id, g]));
  const order: Group[] = [];
  for (let k = 0; k < pages; k++) {
    const tier = upTo(k).filter((g) => (firstPage.get(g.external_id) ?? 0) === k);
    for (const g of sortGroups(tier, sort)) {
      const whole = full.get(g.external_id);
      if (whole) order.push(whole);
    }
  }
  return order;
}
