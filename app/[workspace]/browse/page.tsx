import Link from "next/link";
import { Suspense } from "react";
import { allContent, capabilities, catalogueHeard, people, VIA_LABEL, type CatalogueRow, type Via } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { day, fmt, frameUrl, thumbUrls, seriesOf, SERIES_NAMES } from "@/lib/results";
import { num } from "@/lib/format";
import { ws } from "@/lib/href";
import { Frame } from "@/components/results/Frame";
import { LazyDetail } from "@/components/results/LazyDetail";
import { VoicesFilter } from "@/components/search/FilterBar";
import type { Faces } from "@/components/results/Avatars";

const SORTS: [string, string][] = [["recent", "Newest"], ["oldest", "Oldest"], ["longest", "Longest"], ["title", "A–Z"]];
const PER = 36;

export default async function EpisodesPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const q = (sp.q ?? "").trim();
  const series = sp.series ?? "";
  const who = [...new Set((sp.who ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  const via: Via = who.length && (sp.via === "seen" || sp.via === "either") ? sp.via : "heard";
  const yr = (v?: string) => { const n = Number(v); return v && Number.isInteger(n) && n > 1900 ? n : undefined; };
  // legacy `year=` links read as a one-year range
  const from = yr(sp.from) ?? yr(sp.year), to = yr(sp.to) ?? yr(sp.year);
  const sort = SORTS.some(([id]) => id === sp.sort) ? (sp.sort as string) : "recent";
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const [caps, every, faces, presence, folk] = await Promise.all([
    capabilities(workspace),
    allContent(workspace).catch((): CatalogueRow[] => []),
    faceMap(workspace),
    catalogueHeard(workspace).catch(() => ({ heard: {} as Record<string, string[]>, seen: {} as Record<string, string[]> })),
    people(workspace).catch(() => []),
  ]);
  const noun = caps.nouns.many;
  const roster = folk
    .filter((p) => p.in_gallery && p.heard !== false && p.hours > 0)
    .sort((a, b) => b.hours - a.hours)
    .map((p) => ({ name: p.name, face: p.face ?? null, hours: p.hours }));

  const bySeries = new Map<string, number>();
  const byYear = new Map<number, number>();
  for (const c of every) {
    bySeries.set(seriesOf(c.title), (bySeries.get(seriesOf(c.title)) ?? 0) + 1);
    const y = yr(c.published_at?.slice(0, 4));
    if (y) byYear.set(y, (byYear.get(y) ?? 0) + 1);
  }
  const years = [...byYear.entries()].sort((a, b) => a[0] - b[0]);
  const peak = Math.max(1, ...years.map(([, n]) => n));

  const ql = q.toLowerCase();
  const inRange = (c: CatalogueRow) => {
    if (!from && !to) return true;
    const y = yr(c.published_at?.slice(0, 4));
    return !!y && (!from || y >= from) && (!to || y <= to);
  };
  // ALL of the chosen, not any (unlike search): "with A and B" means both are in the episode.
  // `?? {}`: an older api sends no `seen`, which must read as nobody.
  const heardAll = presence.heard ?? {}, seenAll = presence.seen ?? {};
  const namesIn = (c: CatalogueRow) => [
    ...(via !== "seen" ? heardAll[c.external_id] ?? [] : []),
    ...(via !== "heard" ? seenAll[c.external_id] ?? [] : []),
  ];
  const withVoice = (c: CatalogueRow) => { if (!who.length) return true; const there = new Set(namesIn(c)); return who.every((n) => there.has(n)); };
  let rows = every.filter((c) =>
    (!series || seriesOf(c.title) === series)
    && inRange(c) && withVoice(c)
    && (!ql || c.title.toLowerCase().includes(ql)));
  rows = rows.sort((a, b) =>
    sort === "oldest" ? (a.published_at ?? "").localeCompare(b.published_at ?? "")
    : sort === "longest" ? (b.duration ?? 0) - (a.duration ?? 0)
    : sort === "title" ? a.title.localeCompare(b.title)
    : (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  const shown = rows.slice(page * PER, page * PER + PER);
  const hours = rows.reduce((a, c) => a + (c.duration ?? 0), 0) / 3600;
  const filtered = !!(series || from || to || who.length || q);

  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | undefined> = { q, series, from, to, who: who.join(","), via: who.length && via !== "heard" ? via : undefined, sort, page };
    for (const [k, v] of Object.entries({ ...base, ...over })) {
      if (v !== undefined && v !== "" && v !== 0 && !(k === "sort" && v === "recent")) p.set(k, String(v));
    }
    const s = p.toString();
    return `${ws(workspace)}/browse${s ? `?${s}` : ""}`;
  };
  const yearHref = (y: number) => {
    if (from === y && to === y) return href({ from: undefined, to: undefined, page: 0 });
    if (!from && !to) return href({ from: y, to: y, page: 0 });
    return href({ from: Math.min(from ?? y, y), to: Math.max(to ?? y, y), page: 0 });
  };
  const yearOn = (y: number) => (from !== undefined || to !== undefined) && (from ?? -Infinity) <= y && y <= (to ?? Infinity);
  const rangeLabel = from && to ? (from === to ? String(from) : `${from}–${to}`) : from ? `${from} on` : to ? `up to ${to}` : "";

  return (
    <>
      <div className="br-filters">
        <h1 className="sr-only">Episodes</h1>
        <div className="br-top">
          <form className="br-find" action={`${ws(workspace)}/browse`} method="get" role="search">
            {series && <input type="hidden" name="series" value={series} />}
            {from && <input type="hidden" name="from" value={from} />}
            {to && <input type="hidden" name="to" value={to} />}
            {who.length > 0 && <input type="hidden" name="who" value={who.join(",")} />}
            {who.length > 0 && via !== "heard" && <input type="hidden" name="via" value={via} />}
            {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
            <input type="search" name="q" defaultValue={q} placeholder="Filter by title" aria-label="Filter by title" />
          </form>
          {/* useSearchParams needs its own boundary, or the whole route falls
              back to client rendering */}
          {roster.length > 0 && (
            <Suspense fallback={<span className="sb-ctl" aria-hidden="true" />}>
              <VoicesFilter roster={roster} />
            </Suspense>
          )}
          {filtered && <Link prefetch={false} className="sb-clear" href={href({ series: "", from: undefined, to: undefined, who: "", q: "", page: 0 })}>clear filters</Link>}
        </div>
        {bySeries.size > 1 && (
          <div className="sorts" role="group" aria-label="Show">
            <span className="label">Show</span>
            <Link prefetch={false} className="chip" href={href({ series: "", page: 0 })} aria-current={(!series) ? "true" : undefined}>All <span className="hrs">{num(every.length)}</span></Link>
            {SERIES_NAMES.filter((n) => bySeries.get(n)).map((n) => (
              <Link prefetch={false} key={n} className="chip" href={href({ series: n === series ? "" : n, page: 0 })} aria-current={(n === series) ? "true" : undefined}>
                {n} <span className="hrs">{num(bySeries.get(n) ?? 0)}</span>
              </Link>
            ))}
          </div>
        )}
        <div className="br-years" role="group" aria-label="Years">
          {years.map(([y, n]) => (
            <Link prefetch={false} key={y} className={`br-year${yearOn(y) ? " on" : ""}`} href={yearHref(y)}
                  title={yearOn(y) ? (from === to ? `Only ${y}, click to show every year` : `${rangeLabel}, click to widen or narrow`) : from || to ? `Widen the range to reach ${y}` : `${n} ${noun} in ${y}, click to show only ${y}`}>
              <span className="bar" aria-hidden="true"><i style={{ height: `${Math.max(6, Math.round(100 * n / peak))}%` }} /></span>
              <span className="y">{y}</span>
              <span className="n">{n}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="resultcount br-count">
        <span>
          <b>{num(rows.length)}</b> {noun}
          {series && <> from <b>{series}</b></>}
          {who.length > 0 && <> with <b>{who.join(" and ")}</b>{via !== "heard" && <> {VIA_LABEL[via]}</>}</>}
          {rangeLabel && <> in <b>{rangeLabel}</b></>}
          {q && <> titled “{q}”</>}
          {rows.length > 0 && <> · <b>{num(Math.round(hours))}</b> hours</>}
        </span>
        <span className="sorts" role="group" aria-label="Sort">
          <span className="label">Sort</span>
          {SORTS.map(([id, label]) => (
            <Link prefetch={false} key={id} className="chip" href={href({ sort: id, page: 0 })} aria-current={(id === sort) ? "true" : undefined}>{label}</Link>
          ))}
        </span>
      </div>

      <ul className="br-grid">
        {shown.map((c) => (
          <li key={c.external_id}>
            <Link prefetch={false} className="ld-thumb" href={`${ws(workspace)}/w/${encodeURIComponent(c.external_id)}`}>
              <Frame srcs={[...thumbUrls(c.external_id), frameUrl(workspace, c.external_id, (c.duration ?? 0) * 0.12)]} />
              {c.duration ? <span className="rs-tc">{fmt(c.duration)}</span> : null}
              {!c.searchable && <span className="br-queued">not transcribed yet</span>}
            </Link>
            <div className="ld-body">
              <h2 className="rs-gtitle"><Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(c.external_id)}`}>{c.title}</Link></h2>
              <div className="rs-gmeta">
                {c.published_at && <span>{day(c.published_at)}</span>}
                {seriesOf(c.title) && <span>{seriesOf(c.title)}</span>}
              </div>
              {c.searchable && <LazyDetail workspace={workspace} externalId={c.external_id} sections={[]} lines={[]} caps={[]} faces={faces} />}
            </div>
          </li>
        ))}
      </ul>
      {rows.length === 0 && (
        <div className="empty">
          <h2>Nothing here.</h2>
          <p>No {noun} match these filters.{who.length > 1 && <> Every one of <b>{who.join(", ")}</b> has to be in the same episode; take one away to widen it.</>}{who.length > 0 && <> People count only where they were {via === "heard" ? "heard" : via === "seen" ? "on camera" : "heard or on camera"} for a while and the name is settled.</>}</p>
        </div>
      )}

      <div className="pager">
        {page > 0 && <Link prefetch={false} className="ghost" href={href({ page: page - 1 })}>← Previous</Link>}
        {rows.length > PER && <span className="faint">{page * PER + 1}–{Math.min(rows.length, (page + 1) * PER)} of {num(rows.length)}</span>}
        {(page + 1) * PER < rows.length && <Link prefetch={false} className="ghost" href={href({ page: page + 1 })}>Next →</Link>}
      </div>
    </>
  );
}
