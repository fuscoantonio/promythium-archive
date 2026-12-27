import { notFound } from "next/navigation";
const BASE = process.env.PROMYTHIUM_API ?? "http://127.0.0.1:8000";

export type Action = {
  label: string;
  position: string;
  href: string;
  external: boolean;
  provider: string | null;
};

export type Line = {
  t: number;
  /* start of the last line folded into this turn by `turns()`; absent for a one-line turn */
  until?: number;
  at: string;
  who: string | null;
  /* whether a human confirmed this name: provenance, so deliberately a boolean and not a score */
  who_verified?: boolean | null;
  text: string;
  anchor?: boolean;
  action?: Action;
};

export type Moment = {
  ref: string;
  title: string;
  date: string | null;
  chapter: string | null;
  external_id: string;
  content_type: string;
  locator_type: string;
  position: string;
  action: Action;
  said_by: string;
  lines: Line[];
  score?: number;
};

export type Capabilities = {
  workspace: { slug: string; name: string; description: string };
  nouns: { one: string; many: string; section: string };
  types: Record<string, number>;
  stats: {
    content_count: number;
    catalogued: number;
    segments: number;
    entities: number;
    extent: { value: number; unit: string };
    attributed_pct: number;
  };
  sections: { id: string; label: string; count?: number }[];
  primary_locator: string;
  modes: { id: string; label: string }[];
  /* A layer that has never been made is absent. */
  coverage?: Record<string, { content: number; of: number }>;
};

/* Whether a language model has summarized anything: the summaries and the recap are made of its readings. */
export const hasReadings = (c: Capabilities) => (c.coverage?.reading?.content ?? 0) > 0;

export type ContentDetail = {
  external_id: string;
  title: string;
  published_at: string | null;
  extent: number | null;
  extent_shown: string;
  extent_label: string;
  action: Action;
  content_type: string;
  locator_type: string;
  nouns: { one: string; many: string; section: string };
  chapters: { title: string; start_pos: number; at: string }[];
  activities?: { start: number; end: number; activities: string[] }[];
  speakers: { name: string; minutes: number }[];
  appears: {
    analysed: boolean;
    people: { name: string; minutes: number; confirmed: boolean }[];
  };
};

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/* Bounded so a stalled read becomes a "try again" page before Cloudflare's 100 s cutoff answers with a 524. */
export const READ_TIMEOUT_MS = 25_000;

async function get<T>(path: string, params?: Record<string, unknown>, revalidate = 30): Promise<T> {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    // an array repeats the key, which is how FastAPI reads a list param; `set` would send "A,B" as one name
    if (Array.isArray(v)) { for (const x of v) if (x !== undefined && x !== null && x !== "") query.append(k, String(x)); continue; }
    if (v !== undefined && v !== null && v !== "") query.set(k, String(v));
  }
  const url = `${BASE}${path}${query.size ? `?${query}` : ""}`;
  let res: Response;
  const started = Date.now();
  try {
    res = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
  } catch (err) {
    // Next's fetch reports the abort as a closed socket, not as a TimeoutError,
    // so the clock decides: a failure that took the whole budget IS the timeout
    const names = [err, (err as { cause?: unknown })?.cause].map((e) => (e as { name?: string } | undefined)?.name);
    const timedOut = Date.now() - started >= READ_TIMEOUT_MS - 1000
      || names.some((n) => n === "TimeoutError" || n === "AbortError");
    console.warn(`[api] read failed ${path} after ${Date.now() - started}ms: ${names.filter(Boolean).join(" <- ") || (err as Error)?.message}`);
    throw new ApiError(timedOut ? 504 : 502,
      timedOut ? "The archive took too long to answer. Try again in a moment." : "The archive is not answering.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, detail(body) ?? `${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

/* FastAPI returns `detail` as a string for a raised HTTPException but as an
   array of objects for a 422, so rendering it blind prints "[object Object]". */
function detail(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) return null;
  const d = (body as { detail: unknown }).detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d
      .map((x) => {
        const loc = Array.isArray(x.loc) ? x.loc[x.loc.length - 1] : null;
        return loc ? `${loc}: ${x.msg}` : String(x.msg);
      })
      .join("; ");
  }
  return null;
}

export type Trend = {
  year: string; content_count: number; hours: number; voices: number; attributed_pct: number;
};

export const trends = (workspace: string) =>
  get<{ workspace: string; years: Trend[] }>(`/api/${workspace}/trends`, {}, 300);

export type Notables = {
  /* keyed by modality */
  presence: Record<string, Presence>;
  faces: Record<string, string>;
  most_present: { name: string; content_count: number }[];
  most_spoken: { name: string; hours: number }[];
  pairs: { one: string; two: string; content_count: number }[];
  dominated: { name: string; title: string; external_id: string; share_pct: number }[];
  fullest: { title: string; external_id: string; voices: number }[];
  newest: { name: string; first_published: string; content_count: number }[];
};

export const notables = (workspace: string) =>
  get<Notables>(`/api/${workspace}/notables`, {}, 300);

import type { Presence } from "./channels";
export type { Presence };

export type Face = {
  name: string; cluster_id: number; tracks: number; content_count: number;
  confidence: number; reviewed: boolean; crops: string[];
  presence: Presence | null;
};

/* `series`/`series_label` are present only when the spec asked for a second dimension. */
export type StatRow = { key: string; label: string; n: number;
                        series?: string; series_label?: string;
                        /* `share` rows carry the two counts behind the ratio */
                        said?: number; of?: number };
export type Stat = {
  spec: { metric: string; by: string; shape: string; limit: number;
          split?: string; series?: number;
          term?: string; speaker?: string };
  label: string;
  unit: string;
  dims: { by: string; split: string | null };
  total: number;
  rows: StatRow[];
  /* set when a maintained rollup answered: how old, and whether it has moved */
  as_of?: string | null;
  stale?: boolean;
  /* the legend, ranked once server-side so the stack order is the same in
     every bucket; absent for a one-dimensional stat */
  series?: { key: string; label: string; n: number }[];
};

export type Vocabulary = {
  /* `label` names the unit, not the action; `noun` is that unit bare, for putting on a number. */
  metrics: { id: string; label: string; noun: string; unit: string;
             note: string; needs_term: boolean; by: string[];
             /* fields naming ONE value of the row, so two different ones joined by `all` describe nothing */
             single_fields: string[] }[];
  dimensions: { id: string; label: string; shapes: string[];
               /* the forms that draw TWO dimensions */
               shapes2: string[] }[];
  fields: { id: string; label: string; kind: string; ops: string[];
            values: string[] }[];
  limits: { depth: number; conditions: number; value: number;
            where: number; series: number };
  presets: { id: string; label: string; metric: string; by: string;
             shape?: string; conditions?: unknown }[];
};

export const stat = (workspace: string, spec: Record<string, string | number>) =>
  get<Stat>(`/api/${workspace}/stats/query`, spec, 300);

export const vocabulary = (workspace: string) =>
  get<Vocabulary>(`/api/${workspace}/stats/vocabulary`, undefined, 3600);

export const viaProxy = (apiPath: string) =>
  apiPath.replace(/^\/api\//, "/api/proxy/");

export const faces = (workspace: string) =>
  get<{ workspace: string; people: Face[] }>(`/api/${workspace}/faces`, {}, 300);

export type Scene = {
  title: string; external_id: string; published_at: string | null;
  ref: string; score: number; seconds: number;
  /* how far this frame's score stands out from every frame considered, in standard deviations */
  z: number;
  at: string; frame: string; action: Action;
};

export type Coverage = { content: number; of: number };

/* A name in the query goes to the face index and the rest ranks the picture; `literal` keeps the name as words. */
export const scenes = (workspace: string, q: string, limit = 12, literal = false) =>
  get<{ query: string; visual: string; person: string | null; reason?: string;
        count: number; results: Scene[]; coverage: Coverage }>(
    `/api/${workspace}/scenes`, { q, limit, literal: literal ? 1 : undefined }, 0);

/* `margin` is how far the best moment's `z` stands above the next. */
export type SceneMatch = {
  person: string | null; reason?: string; count: number; results: Scene[];
  margin: number | null; coverage: Coverage;
};

/* `like` is the frame actually matched. */
export const similarScenes = (workspace: string, ref: string, limit = 36) =>
  get<SceneMatch & { like: string; title: string; frame: string }>(
    `/api/${workspace}/scenes/similar`, { ref, limit }, 0);

export type Person = { name: string; at: number };

export type Happening = {
  title: string | null;
  external_id: string;
  date?: string | null;
  chapter?: string | null;
  section_title: string | null;
  ref: string;
  at: string;
  section_from: string;
  section_until: string;
  section_start: number;
  section_end: number;
  quote: string | null;
  quote_who?: string | null;
  quote_who_verified?: boolean | null;
  reading: string | null;
  heard?: Person[];
  seen?: Person[];
  on_screen?: { at: number; text: string }[];
  activities?: string[];
  score: number;
  action: Action;
};

/* `via` is the channel the chosen people must hold; only the readings carry `seen`. */
export type Via = "heard" | "seen" | "either";
/* Lives here, not in the client component: a constant exported from a "use client" module reaches a server component as a client reference, and indexing it yields undefined. */
export const VIA_LABEL: Record<Via, string> = { heard: "heard", seen: "on camera", either: "heard or on camera" };
export type SearchFilters = { who?: string[]; from?: number; to?: number; via?: Via };
const narrow = (f?: string | SearchFilters) => {
  const o = typeof f === "string" ? { who: [f] } : (f ?? {});
  return { speaker: o.who?.length ? o.who : undefined, year_from: o.from, year_to: o.to,
           via: o.who?.length && o.via && o.via !== "heard" ? o.via : undefined };
};

/* `keep` caches a paged view's pages for five minutes, so "Show more" fetches one new page per source; a fresh search's first page is never cached. */
export type Paged = { offset?: number; more?: boolean };
export const happenings = (workspace: string, q: string, mode = "words",
                           filters?: string | SearchFilters, limit = 10, offset = 0, keep = false) =>
  get<{ query: string; mode: string; count: number; results: Happening[];
        coverage: Coverage; indexing?: number } & Paged>(
    `/api/${workspace}/sections`, { q, mode, ...narrow(filters), limit, offset: offset || undefined }, keep ? 300 : 0);

export const workspaces = () => get<{ slug: string; name: string }[]>("/api/workspaces", {}, 300);

export const capabilities = (workspace: string) =>
  get<Capabilities>(`/api/${workspace}/manifest`, {}, 300);

/* Call FIRST under the [workspace] segment: every top-level path lands there (`/favicon.ico` included), and this turns an unknown workspace into a plain 404 instead of an ApiError per read. */
export async function knownWorkspace(workspace: string): Promise<Capabilities> {
  try {
    return await capabilities(workspace);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
}

export const search = (workspace: string, q: string, mode: string, filters?: string | SearchFilters, limit = 20,
                       offset = 0, keep = false) =>
  get<{ query: string; mode: string; count: number; results: Moment[];
        indexing?: number } & Paged>(
    `/api/${workspace}/search`, { q, mode, ...narrow(filters), limit, offset: offset || undefined }, keep ? 300 : 0);

export const speakers = (workspace: string) =>
  get<{ name: string; hours: number; content_count: number }[]>(
    `/api/${workspace}/speakers`, {}, 300);

export const people = (workspace: string) =>
  get<{ name: string; content_count: number; hours: number; in_gallery: boolean;
        seen_hours: number; seen_content_count: number; heard?: boolean;
        face?: string | null }[]>(
    `/api/${workspace}/people`, {}, 300);

/* `ref` and `action` are absent for a content nothing can deep-link into, and the caller falls back. */
export type Appearance = { external_id: string; title: string; published_at: string; at: number;
                           ref?: string; action?: Action | null };

export type Profile = {
  name: string; content_count: number;
  first_appearance?: Appearance | null; last_appearance?: Appearance | null;
  /** The same two per channel, gated by the floor the episode page uses; `first_appearance` is any channel with no floor. */
  bookends?: Record<string, { first?: Appearance | null; last?: Appearance | null }> | null;
  alongside: { name: string; content_count: number }[];
  presence: Presence;
  faces: string[];
  by_year: { year: string; content_count: number }[];
  /* no `sections`: ranking them is slow, so they are their own read, `personSections` below */
  moments: PersonMoment[];
};

export type PersonSection = {
  ref: string; title: string | null; section_title: string | null;
  external_id: string; date: string; at: string; until: string;
  start?: number; end?: number; action?: Action;
  share: number; reading: string | null;
};

export const person = (workspace: string, name: string, limit = 24) =>
  get<Profile>(`/api/${workspace}/person/${encodeURIComponent(name)}`, { limit }, 300);

/* Asked for separately so a page can render without it and stream it in. */
export const personSections = (workspace: string, name: string, limit = 12) =>
  get<{ sections: PersonSection[] }>(
    `/api/${workspace}/person/${encodeURIComponent(name)}/sections`, { limit }, 300);

export type PersonMoment = {
  ref: string; text: string; title: string; date: string;
  external_id: string; at: string; action: Action; extent: number;
};

export const contentList = (workspace: string, q?: string, sort = "recent", limit = 48, offset = 0) =>
  get<{ count: number; shown: number; offset: number; sort: string;
        sorts: string[]; content: ContentRow[] }>(
    `/api/${workspace}/content`, { q, sort, limit, offset }, 60);

export type CatalogueRow = {
  external_id: string; title: string; published_at: string | null;
  duration: number | null; searchable: boolean;
};

export const allContent = async (workspace: string): Promise<CatalogueRow[]> =>
  (await get<{ count: number; content: CatalogueRow[] }>(`/api/${workspace}/catalogue`, {}, 600)).content;

export const catalogueHeard = (workspace: string) =>
  get<{ heard: Record<string, string[]>; seen: Record<string, string[]>; floor_s: number; settled_only: boolean }>(
    `/api/${workspace}/catalogue/heard`, {}, 600);

export async function contentMonths(workspace: string): Promise<{ m: string; n: number }[]> {
  const counts = new Map<string, number>();
  for (const c of await allContent(workspace)) {
    if (!c.published_at || !c.searchable) continue;
    const m = c.published_at.slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts].map(([m, n]) => ({ m, n })).sort((a, b) => a.m.localeCompare(b.m));
}

export type ContentRow = {
  id: number; external_id: string; title: string; published_at: string | null;
  duration: number | null; duration_h: number; segments: number;
  chapters: number; speakers: number; faces: number; looked: number | null;
};

export type ContentSection = {
  ref: string; section_title: string | null; origin: string;
  start: number; end: number; from: string; until: string;
  chapter: string | null; reading: string | null;
  heard: Person[]; seen: Person[]; action: Action;
  activities?: string[];
};
/* 404 until the content has a summary. */
export type ContentSummary = {
  external_id: string; version: string; line: string;
  points: { text: string; t: number; ref: string }[];
};
export const contentSummary = (workspace: string, id: string) =>
  get<ContentSummary>(`/api/${workspace}/content/${encodeURIComponent(id)}/summary`, {}, 300);

export const contentSections = (workspace: string, id: string) =>
  get<{ external_id: string; count: number; sections: ContentSection[] }>(
    `/api/${workspace}/content/${encodeURIComponent(id)}/sections`, {}, 300);

/* Per person: total seconds and the spans they are in, runs closer than `gap` seconds merged. */
export type Lane = { name: string; seconds: number; spans: [number, number][] };
export const contentPresence = (workspace: string, id: string, gap = 5, limit = 12) =>
  get<{ external_id: string; extent: number | null; heard: Lane[]; seen: Lane[] }>(
    `/api/${workspace}/content/${encodeURIComponent(id)}/presence`, { gap, limit }, 300);

export type ContentHit = { t: number; at: string; who: string | null; text: string;
                           ref: string; action: Action };
export const contentFind = (workspace: string, id: string, q: string, limit = 500) =>
  get<{ external_id: string; query: string; count: number; hits: ContentHit[] }>(
    `/api/${workspace}/content/${encodeURIComponent(id)}/find`, { q, limit }, 300);

export const content = (workspace: string, id: string) =>
  get<ContentDetail>(`/api/${workspace}/content/${encodeURIComponent(id)}`, {}, 300);

export const transcript = (workspace: string, id: string, start: number,
                           window = 600) =>
  get<{ external_id: string; start: number; window: number; lines: Line[] }>(
    `/api/${workspace}/content/${encodeURIComponent(id)}/transcript`,
    { start, window }, 300);

export const moment = (workspace: string, ref: string) =>
  get<Moment & { clip: { start: number; end: number } }>(
    `/api/${workspace}/moment/${encodeURIComponent(ref)}`, {}, 300);

/* No `who`: a caption has no speaker. */
export const onscreen = (workspace: string, q: string, mode = "words", limit = 30,
                         filters?: SearchFilters, offset = 0, keep = false) =>
  get<{ query: string; mode: string; count: number; results: OnScreenHit[];
       coverage: Coverage; indexing?: number } & Paged>(
    `/api/${workspace}/onscreen`, { q, mode, year_from: filters?.from, year_to: filters?.to, limit,
                                    offset: offset || undefined }, keep ? 300 : 0);

export type OnScreenHit = {
  external_id: string; title: string; ref: string; at: string;
  text: string; action: Action;
  chapter?: string | null; date?: string | null;
};

export type ThreadMoment = { seconds: number; who: string | null; text: string | null; ref: string; at: string; action: Action };
export type ThreadEpisode = {
  external_id: string; title: string | null; date: string | null; extent_unit: string;
  mentions: number; moments: ThreadMoment[]; chapter?: string | null; reading?: string | null;
};
export type ThreadEnd = ThreadMoment & { external_id: string; title: string | null; date: string | null };
export type Thread = {
  query: string; mentions: number; episodes: number;
  first: ThreadEnd | null; last: ThreadEnd | null;
  months: { month: string; mentions: number; episodes: number; by_speaker: Record<string, number> }[];
  speakers: { name: string; mentions: number }[];
  peaks: { month: string; mentions: number; episodes: ThreadEpisode[] }[];
  episodes_by_month: Record<string, ThreadEpisode[]>;
  /* counted in episodes; the phrase itself excluded */
  related: { name: string; episodes: number }[];
  /* stretches of six months or more with no mention */
  quiet: { from: string; to: string; months: number }[];
  peak: { month: string; mentions: number; episodes: number } | null;
};
export const thread = (workspace: string, q: string) =>
  get<Thread>(`/api/${workspace}/thread`, { q }, 300);


export type LoreNode = {
  id: number; slug: string; kind: string; name: string; summary: string | null;
  kind_label?: string; hue?: number | null;
  degree: number; refs: number; episodes: number;
  /* the refs a reader wrote, apart from the derive's name matches; `refs` and `episodes` count both */
  authored?: number; authored_episodes?: number;
  first: string | null; last: string | null; by_year: Record<string, number>;
  authored_first?: string | null; authored_last?: string | null; authored_by_year?: Record<string, number>;
};
export type LoreEdge = {
  id: number; a: string; b: string; relation: string; weight: number;
  note: string | null; refs: number;
};
export type LoreCoverage = { read: number; of: number; first: string | null; last: string | null };
export type LoreKindEntry = { kind: string; label: string; hue: number | null; ord: number | null;
                              status: string; description: string | null; count: number };
export type LoreGraph = { nodes: LoreNode[]; edges: LoreEdge[]; kinds?: LoreKindEntry[]; coverage?: LoreCoverage };
export type LoreMoment = {
  role: string | null; quote: string | null; method: string | null;
  seconds: number | null; until: number | null;
  ref?: string; at?: string; action?: Action;
};
export type LoreEpisode = {
  external_id: string; title: string; date: string | null; moments: LoreMoment[];
};
export type LoreLink = { slug: string; name: string; kind: string; hue?: number | null;
                         relation?: string; direction?: "in" | "out"; weight?: number; note?: string | null };
export type LorePage = {
  slug: string; kind: string; kind_label?: string; hue?: number | null; name: string; aliases: string[];
  summary: string | null; body: string | null; links: string[];
  entity: string | null;
  episodes: LoreEpisode[];
  people: { name: string; role: string | null; quote: string | null }[];
  edges: LoreLink[]; backlinks: LoreLink[];
  first: string | null; last: string | null; updated_at: string | null;
};
export const loreGraph = (workspace: string) =>
  get<LoreGraph>(`/api/${workspace}/lore`, {}, 300);
export const lorePage = (workspace: string, slug: string) =>
  get<LorePage>(`/api/${workspace}/lore/${encodeURIComponent(slug)}`, {}, 300);
export const loreSearch = (workspace: string, q: string, limit = 12) =>
  get<{ q: string; hits: { slug: string; kind: string; name: string; summary: string | null }[] }>(
    `/api/${workspace}/lore/search`, { q, limit }, 300);

export type LoreMatch = { slug: string; kind: string; kind_label?: string | null; hue?: number | null; name: string;
                          summary: string | null; refs: number; episodes: number; first: string | null; last: string | null };
export const loreMatch = (workspace: string, q: string) =>
  get<{ q: string; hit: LoreMatch | null }>(`/api/${workspace}/lore/match`, { q }, 300);

export type LoreOfContent = {
  external_id: string;
  authored: number; derived: number;
  nodes: { slug: string; kind: string; kind_label?: string; hue?: number | null; name: string; summary: string | null;
           authored: number; derived: number;
           moments: { role: string | null; quote: string | null; seconds: number; until: number | null;
                      ref: string; at: string; action: Action }[] }[];
};
export const contentLore = (workspace: string, id: string) =>
  get<LoreOfContent>(`/api/${workspace}/content/${encodeURIComponent(id)}/lore`, {}, 300);

/* Members-only episodes are counted in `members_only` and never listed; the range is at most 62 days. */
export type RecapPoint = { text: string; t: number; ref: string; activities: string[]; heard: Person[] };
export type RecapEpisode = {
  external_id: string; title: string; published_at: string | null;
  duration: number | null; extent: number | null; extent_unit: string;
  summary: { version: string; line: string; points: RecapPoint[] } | null;
  cast: { name: string; minutes: number }[];
  activities: { start: number; end: number; activities: string[] }[];
};
export type Recap = { from: string; to: string; count: number; members_only: number; content: RecapEpisode[] };
export const summaries = (workspace: string, from: string, to: string) =>
  get<Recap>(`/api/${workspace}/summaries`, { from, to }, 600);

/* A day is `authored` when a reader wrote a ref on it, and false when only a phrase match found it. */
export type RunningThread = {
  slug: string; name: string; kind: string; kind_label?: string; hue?: number | null;
  eps_in: number; all_eps: number; first_seen: string | null; fresh: boolean; score: number;
  days: { date: string; authored: boolean }[];
  quote: { text: string; ref: string | null } | null;
};
export const loreRunning = (workspace: string, from: string, to: string, limit = 6, sponsors = false) =>
  get<{ from: string; to: string; count: number; nodes: RunningThread[] }>(
    `/api/${workspace}/lore/running`, { from, to, limit, sponsors: sponsors ? "true" : undefined }, 600);
