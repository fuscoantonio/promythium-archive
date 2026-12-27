import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiError, capabilities, hasReadings, knownWorkspace, contentMonths, happenings, loreMatch, onscreen, people, search, VIA_LABEL, type SearchFilters, type Via } from "@/lib/api";
import { FilterBar } from "@/components/search/FilterBar";
import { group, joinPages, pagedOrder, terms, SOURCES, type Group, type Sort, type Source } from "@/lib/results";
import { faceMap } from "@/lib/faces";
import { Landing } from "@/components/Landing";
import { Search } from "@/components/Search";
import { Coverage } from "@/components/Coverage";
import { Range } from "@/components/results/Range";
import { FilterLink } from "@/components/results/FilterLink";
import { LoreCard } from "@/components/results/LoreCard";
import { EpisodeGroup } from "@/components/results/EpisodeGroup";
import { DrawerProvider } from "@/components/results/Drawer";
import type { Faces } from "@/components/results/Cards";
import { home, ws } from "@/lib/href";

const PAGE = { happened: 40, speech: 30, screen: 30 };
/* Nine more pages is as deep as the api pages (offset 900 at most). */
const MAX_MORE = 9;
/* A words miss this many words long is a described moment and falls back to similar; shorter misses are typos or invented names, where meaning would return noise. */
const FALLBACK_WORDS = 3;
const SUGGEST_ABOVE_WORDS = 3;

export async function generateMetadata({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<Metadata> {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const q = (sp.q ?? "").trim();
  if (q) return { title: `Search: ${q}`, robots: { index: false, follow: true } };
  return {
    description: "Search every word said in the archive, see who said it, and play the moment it happens.",
    alternates: { canonical: home(workspace) },
  };
}

export default async function SearchPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  await knownWorkspace(workspace);
  const { q } = parse(sp);
  const bar = (
    <>
      <h1 className="sr-only">{q ? `Search: ${q}` : "Search the archive"}</h1>
      <Suspense fallback={<div className="searchbar" />}>
        <Search workspace={workspace}
                filters={<Suspense fallback={<div className="sb-filters" aria-hidden="true" />}><Filters workspace={workspace} /></Suspense>} />
      </Suspense>
    </>
  );
  if (!q) {
    return (<>{bar}<Landing workspace={workspace} /></>);
  }

  // No key on the boundary: a new query or filter is a transition, and React keeps the results on screen instead of dropping back to the fallback.
  return (
    <>
      {bar}
      <Suspense fallback={<p className="rs-searching" aria-live="polite" aria-busy="true"><span className="spinner" aria-hidden="true" /> Searching the archive…</p>}>
        <Results workspace={workspace} sp={sp} />
      </Suspense>
    </>
  );
}

function parse(sp: Record<string, string | undefined>) {
  const q = (sp.q ?? "").trim();
  const mode = sp.mode === "similar" || sp.mode === "exact" ? sp.mode : "words";
  // comma-joined in the URL so a filtered view stays one shareable address
  const who = [...new Set((sp.who ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  const yr = (v?: string) => { const n = Number(v); return v && Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : undefined; };
  const from = yr(sp.from), to = yr(sp.to);
  const via: Via = who.length && (sp.via === "seen" || sp.via === "either") ? sp.via : "heard";
  const filters: SearchFilters = { who, from, to, via };
  const sort: Sort = sp.sort === "date" ? "date" : sp.sort === "oldest" ? "oldest" : "hits";
  const more = Math.min(MAX_MORE, Math.max(0, Math.floor(Number(sp.more) || 0)));
  const pages = more + 1;
  const keep = more > 0;
  const active = new Set<Source>((sp.src ? sp.src.split(",") : SOURCES).filter((s): s is Source => (SOURCES as string[]).includes(s)));
  if (!active.size) for (const s of SOURCES) active.add(s);

  return { q, mode, who, from, to, via, filters, sort, more, pages, keep, active };
}

async function Results({ workspace, sp }: { workspace: string; sp: Record<string, string | undefined> }) {
  const { q, mode, who, via, filters, sort, more, pages, keep, active, from, to } = parse(sp);
  const each = <T,>(page: (offset: number) => Promise<T>, size: number) =>
    Promise.all(Array.from({ length: pages }, (_, k) => page(k * size)));
  const ask = (m: string) => Promise.all([
    each((o) => happenings(workspace, q, m, filters, PAGE.happened, o, keep), PAGE.happened),
    // a line is spoken: under "on camera" the speech source has nothing honest to say
    via !== "seen" ? each((o) => search(workspace, q, m, filters, PAGE.speech, o, keep), PAGE.speech) : Promise.resolve(null),
    // the screen has no vector index and no speaker
    m !== "similar" && !who.length ? each((o) => onscreen(workspace, q, m, PAGE.screen, filters, o, keep), PAGE.screen) : Promise.resolve(null),
  ] as const);
  let secPages, saidPages, osPages, caps, faces, lore;
  let shownMode = mode;
  try {
    let found;
    [found, caps, faces, lore] = await Promise.all([
      ask(mode),
      capabilities(workspace),
      faceMap(workspace).catch((): Faces => ({})),
      // in this batch so the card arrives with the results; a failure is no card, never a failed search
      loreMatch(workspace, q).then((r) => r.hit).catch(() => null),
    ]);
    [secPages, saidPages, osPages] = found;
    const nothing = [secPages, saidPages, osPages].every((ps) => !ps || ps.every((p) => !p.results.length));
    if (mode === "words" && nothing && q.split(/\s+/).length >= FALLBACK_WORDS) {
      // a similar that cannot answer (no vectors yet) leaves the honest miss
      const alt = await ask("similar").catch(() => null);
      if (alt) { [secPages, saidPages, osPages] = alt; shownMode = "similar"; }
    }
  } catch (err) {
    return (<div className="err">{err instanceof ApiError ? err.message : "The archive is not answering. Try again in a moment."}</div>);
  }

  const firstPage = new Map<string, number>();
  const secJ = joinPages(secPages, firstPage);
  const sec = { ...secPages[0], results: secJ.results };
  const saidJ = saidPages ? joinPages(saidPages, firstPage) : null;
  const said = saidPages && saidJ ? { ...saidPages[0], results: saidJ.results } : null;
  const osJ = osPages ? joinPages(osPages, firstPage) : null;
  const os = osPages && osJ ? { ...osPages[0], results: osJ.results } : null;
  const secMore = secJ.more, saidMore = saidJ?.more, osMore = osJ?.more;
  const lines = said?.results ?? [];
  const all = group(sec.results, lines, os?.results ?? []);
  const sources: Record<Source, { n: number; episodes: number }> = {
    happened: { n: sec.results.length, episodes: new Set(sec.results.map((h) => h.external_id)).size },
    speech: { n: lines.length, episodes: new Set(lines.map((m) => m.external_id)).size },
    screen: { n: os?.results.length ?? 0, episodes: new Set((os?.results ?? []).map((c) => c.external_id)).size },
  };
  const hasMore = !!(secMore || saidMore || osMore);

  const visible = (gs: Group[]): Group[] => gs
    .map((g) => ({
      ...g,
      hits: active.has("happened") ? g.hits : [],
      lines: active.has("speech") ? g.lines : [],
      caps: active.has("screen") ? g.caps : [],
    }))
    .filter((g) => g.hits.length || g.lines.length || g.caps.length);
  const shown = visible(all);
  // the list as it stood with only the first k+1 pages loaded: what the reader
  // was looking at when they pressed "Show more" the k-th time
  const upTo = (k: number) => visible(group(
    joinPages(secPages.slice(0, k + 1), new Map()).results,
    saidPages ? joinPages(saidPages.slice(0, k + 1), new Map()).results : [],
    osPages ? joinPages(osPages.slice(0, k + 1), new Map()).results : []));
  const groups = pagedOrder(shown, sort, firstPage, pages, upTo);

  const marks = terms(q, shownMode);
  const fellBack = shownMode !== mode;
  const suggest = !fellBack && mode === "words" && q.split(/\s+/).length > SUGGEST_ABOVE_WORDS;
  const urlParams = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v) urlParams.set(k, v);
  // a different order or filter is a new list: it starts at the first page
  const sortLink = (s: Sort) => { const p = new URLSearchParams(urlParams.toString()); p.delete("more"); if (s === "hits") p.delete("sort"); else p.set("sort", s); return `${home(workspace)}?${p}`; };
  const describeLink = (() => { const p = new URLSearchParams(urlParams.toString()); p.delete("more"); p.delete("src"); p.set("mode", "similar"); return `${home(workspace)}?${p}`; })();
  const moreLink = (() => { const p = new URLSearchParams(urlParams.toString()); p.set("more", String(more + 1)); return `${home(workspace)}?${p}`; })();
  const readings = hasReadings(caps);
  const nh = groups.reduce((a, g) => a + g.hits.length, 0);
  const nl = groups.reduce((a, g) => a + g.lines.length, 0);
  const nc = groups.reduce((a, g) => a + g.caps.length, 0);

  return (
    <>
      <DrawerProvider>
        {lore && <LoreCard workspace={workspace} hit={lore} />}
        {fellBack && (
          <p className="rs-fallback">
            <b>Nothing has all these words.</b> Showing what&apos;s closest in meaning.
          </p>
        )}
        {suggest && (
          <p className="rs-suggest">
            If you didn&apos;t find what you were looking for,{" "}
            <FilterLink href={describeLink} scroll={false}>try it as a description</FilterLink>.
          </p>
        )}
        <Range workspace={workspace} q={q} groups={all} sources={sources} active={active} who={who}
               faces={faces} params={urlParams} hasMore={hasMore} pages={pages} mode={shownMode} readings={readings} />

        {(sec.indexing || said?.indexing || os?.indexing) ? (
          <div className="notice">
            <b>Search is catching up.</b> Some episodes were re-processed since the word indexes last ran,
            so their lines, segments or captions are missing from <b>words</b> and <b>exact</b> until it finishes.
          </div>
        ) : null}
        {readings && <Coverage coverage={sec.coverage} noun={caps.nouns.many} pass="the reading pass" />}

        <div className="rs-resulthead">
          <span className="count">
            <b>{groups.length}</b> episodes{who.length > 0 && <> with <b>{who.join(" or ")}</b>{via !== "heard" && <> {VIA_LABEL[via]}</>}</>}{(from || to) && <> in <b>{from && to && from !== to ? `${from}–${to}` : from ?? to}</b></>}{readings && <> · <b>{nh}</b> segments</>} · <b>{nl}</b> lines · <b>{nc}</b> captions
          </span>
          <span className="rs-sortrow">
            <span>Order by</span>
            <FilterLink href={sortLink("hits")} aria-current={(sort === "hits") ? "true" : undefined} scroll={false}>most mentions</FilterLink>
            <FilterLink href={sortLink("date")} aria-current={(sort === "date") ? "true" : undefined} scroll={false}>newest</FilterLink>
            <FilterLink href={sortLink("oldest")} aria-current={(sort === "oldest") ? "true" : undefined} scroll={false}>oldest</FilterLink>
          </span>
          <span className="rs-legend">
            <span><i className="l-ch" />chapter</span>
            {readings && <span><i className="l-sec" />segment whose summary matched</span>}
            <span><i className="l-line" />spoken line</span>
            <span><i className="l-cap" />on-screen caption</span>
          </span>
        </div>

        {groups.length === 0 ? (
          <div className="empty">
            <h2>Nothing matched.</h2>
            <ul>
              {shownMode === "exact" ? (
                <li><b>Exact</b> demands this precise wording. Try <b>words</b>.</li>
              ) : shownMode === "words" ? (
                <li>No line{readings && ", no summary"} and no caption carries all of these words. If you are describing the bit rather than naming something in it, try <b>description</b>.</li>
              ) : (
                <li><b>Description</b> works best when you describe the moment rather than quote it.</li>
              )}
              {who.length > 0 && <li>The <b>{who.join(", ")}</b> filter keeps only {via === "seen" ? "segments with" : "segments and lines with"} {who.length === 1 ? "them" : "one of them"} {via === "heard" ? "heard" : via === "seen" ? "on camera" : "heard or on camera"} in it.{via === "seen" && <> Spoken lines are not searched under <b>on camera</b>: a line is spoken.</>}</li>}
              {(from || to) && <li>The year filter keeps only episodes from {from && to ? `${from} to ${to}` : from ? `${from} on` : `up to ${to}`}.</li>}
              {active.size < SOURCES.length && <li>Some sources are hidden above.</li>}
            </ul>
          </div>
        ) : (
          groups.map((g) => (
            <EpisodeGroup key={g.external_id} workspace={workspace} g={g} marks={marks} mode={shownMode} faces={faces} who={who} />
          ))
        )}

        <p className="rs-endnote">
          {hasMore
            ? <>Showing the first {readings && <><b>{sec.results.length}</b> segments, </>}<b>{lines.length}</b> lines and <b>{os?.results.length ?? 0}</b> captions.{" "}
                {more < MAX_MORE
                  ? <FilterLink className="rs-showmore" href={moreLink} scroll={false}>Show more</FilterLink>
                  : <>That is as deep as a list goes; narrow it with a person or a source above.</>}</>
            : groups.length > 0 ? <>That is everything: <b>{nh + nl}</b> moments across {groups.length} episode{groups.length === 1 ? "" : "s"}.</> : null}
        </p>
      </DrawerProvider>
    </>
  );
}

async function Filters({ workspace }: { workspace: string }) {
  const [folk, months] = await Promise.all([
    people(workspace).catch(() => []),
    contentMonths(workspace).catch(() => []),
  ]);
  const roster = folk
    .filter((p) => p.in_gallery && p.heard !== false && p.hours > 0)
    .sort((a, b) => b.hours - a.hours)
    .map((p) => ({ name: p.name, face: p.face ?? null, hours: p.hours }));
  const ys = months.map((m) => Number(m.m.slice(0, 4))).filter((y) => y > 1900);
  const years: [number, number] = ys.length ? [Math.min(...ys), Math.max(...ys)] : [new Date().getFullYear(), new Date().getFullYear()];
  return <FilterBar roster={roster} years={years} />;
}
