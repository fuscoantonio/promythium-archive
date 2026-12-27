import Link from "next/link";
import { Suspense } from "react";
import { day, hitMonths, initials, people, speakers, type Group, type Source, SOURCES } from "@/lib/results";
import { Months } from "./Months";
import type { Faces } from "./Cards";
import { ws, home } from "@/lib/href";
import { FilterLink } from "./FilterLink";

export function Range({ workspace, q, groups, sources, active, who, faces, params, hasMore, pages = 1, mode = "words", readings }: {
  workspace: string;
  q: string;
  groups: Group[];                       // every group, before source/person filtering
  sources: Record<Source, { n: number; episodes: number }>;
  active: Set<Source>;
  who: string[];                         // the voices asked for, any of them
  faces: Faces;
  params: URLSearchParams;
  hasMore: boolean;
  pages?: number;                        // how many pages of each source are loaded
  mode?: string;
  readings: boolean;                     // whether the archive has summaries to match
}) {
  const withResults = groups.filter((g) => g.hits.length || g.lines.length || g.caps.length);
  const dates = withResults.map((g) => g.date ?? "").filter(Boolean).sort();
  const spoken = withResults.filter((g) => g.lines.length).length;
  const months = Object.fromEntries(hitMonths(withResults));
  const link = (edit: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    edit(p);
    p.delete("more");                    // a different filter is a new list, from its first page
    return `${home(workspace)}?${p}`;
  };
  const toggleSrc = (s: Source) => link((p) => {
    const next = new Set(active);
    if (next.has(s)) next.delete(s); else next.add(s);
    if (next.size === SOURCES.length) p.delete("src"); else p.set("src", SOURCES.filter((x) => next.has(x)).join(","));
  });
  const togglePerson = (name: string) => link((p) => {
    const next = who.includes(name) ? who.filter((w) => w !== name) : [...who, name];
    if (next.length) p.set("who", next.join(",")); else p.delete("who");
  });

  const labels: Record<Source, [string, string, (n: number) => string]> = {
    happened: ["What happened", "segments", (n) => `${n} episode${n === 1 ? "" : "s"} · the summary of each segment names it`],
    speech: ["Speech", "lines", (n) => `${n} episode${n === 1 ? "" : "s"} · someone said the words`],
    screen: ["On screen", "captions", (n) => `${n} episode${n === 1 ? "" : "s"} · read off the video`],
  };
  const shownSources = SOURCES.filter((s) => readings || s !== "happened");
  const folk = (readings ? people(withResults.flatMap((g) => g.hits)) : speakers(withResults.flatMap((g) => g.lines))).slice(0, 12);
  const [total, unit] = readings ? [sources.happened.n, "segments"] : [sources.speech.n, "lines"];

  return (
    <div className="rs-range">
      <p className="rs-answer">
        {withResults.length === 0 ? (
          <>Nothing in the archive carries <b>{q}</b>.</>
        ) : (
          <>
            {mode === "similar"
              ? <>Closest in meaning to <b>{q}</b>: <b>{withResults.length} episode{withResults.length === 1 ? "" : "s"}</b></>
              : <><b>{q}</b> comes up in <b>{withResults.length} episode{withResults.length === 1 ? "" : "s"}</b></>}
            {dates.length > 0 && (dates[0] === dates[dates.length - 1]
              ? <> on {day(dates[0])}</>
              : <> between {day(dates[0])} and {day(dates[dates.length - 1])}</>)}
            {mode !== "similar" && spoken > 0 && <>. The words are said out loud in {spoken} of them</>}
            {hasMore && <>. That is what {pages === 1 ? "fits on one page" : `the first ${pages} pages hold`}; there is more</>}.
          </>
        )}
        <small>
          {SOURCES.filter((s) => sources[s].n).map((s) => `${sources[s].n} ${labels[s][1]}`).join(" · ")}
        </small>
      </p>

      <div>
        <div className="rs-sources" role="group" aria-label="Where the words appear">
          {shownSources.map((s) => (
            <FilterLink key={s} className="rs-src" data-src={s} href={toggleSrc(s)} aria-current={(active.has(s)) ? "true" : undefined} scroll={false}
                  title={active.has(s) ? "Click to hide these" : "Click to show these"}>
              <span className="k">{labels[s][0]}</span>
              <span className="v num">{sources[s].n}<small>{labels[s][1]}</small></span>
              <span className="d">{sources[s].n ? labels[s][2](sources[s].episodes) : "nothing here"}</span>
            </FilterLink>
          ))}
          <div className="rs-src off" data-src="scenes" title="Picture search cannot see words. It is on its own tab for &quot;a man in a bucket hat&quot;.">
            <span className="k">Scenes</span>
            <span className="v">—</span>
            <span className="d">words are not a picture · <Link href={`${ws(workspace)}/scenes?q=${encodeURIComponent(q)}`}>try the picture search</Link></span>
          </div>
        </div>
        <Suspense fallback={<div className="rs-strip" aria-hidden="true"><div className="skeleton" style={{ height: 78, marginBottom: 0 }} /></div>}>
          <Months workspace={workspace} hits={months} episodes={withResults.length}
                  years={dates.length ? (dates[0].slice(0, 4) === dates[dates.length - 1].slice(0, 4) ? dates[0].slice(0, 4) : `${dates[0].slice(0, 4)}–${dates[dates.length - 1].slice(0, 4)}`) : ""}  action={{ href: `${ws(workspace)}/thread?q=${encodeURIComponent(q)}`, label: `“${q}” over the years` }} />
        </Suspense>
      </div>

      <aside className="rs-side">
        <h2>{readings ? "Seen and heard" : "Who says it"}</h2>
        {folk.length === 0 ? (
          <p className="faint" style={{ fontSize: 12.5 }}>Nobody is named in the matched {unit} yet.</p>
        ) : (
          <div className="rs-people">
            {folk.map((p) => {
              const seenOnly = p.heard === 0;
              return (
                <FilterLink key={p.name} className={`rs-person${seenOnly ? " seenonly" : ""}`} href={togglePerson(p.name)}
                      aria-current={who.includes(p.name) ? "true" : undefined} scroll={false}
                      title={seenOnly
                        ? `${p.name} is on camera in ${p.seen} of these segments and never speaks in them`
                        : `${p.name} speaks in ${p.heard} of ${total} ${unit}${p.seen ? `, on camera in ${p.seen}` : ""}`}>
                  {faces[p.name]
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img className="rs-face lg" src={faces[p.name]} alt="" />
                    : <span className="rs-face lg init">{initials(p.name)}</span>}
                  <span className="name">{p.name}</span>
                  {seenOnly ? <span className="tag">on screen only</span> : <span className="cnt num">{p.heard} of {total}</span>}
                </FilterLink>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
