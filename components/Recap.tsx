import Link from "next/link";
import type { ReactNode } from "react";
import type { RecapEpisode, RunningThread } from "@/lib/api";
import { Activities } from "@/components/Activities";
import { Face, type Faces } from "@/components/results/Avatars";
import { Frame } from "@/components/results/Frame";
import { EpisodeBar } from "@/components/results/EpisodeBar";
import { barHasContent, fmt, frameUrl, seriesOf, thumbUrls } from "@/lib/results";
import { num, showLength } from "@/lib/format";
import { addDays, dayMonth, dayShort, keepPoint, plainQuote, threadName, weekday } from "@/lib/recap";
import { home, ws } from "@/lib/href";
import { Text } from "@/components/Skeletons";
import { RecapMoment } from "@/components/RecapMoment";

/* Server components, all in the HTML: the deck's script only moves between them. */

const secondsOf = (ref: string | null | undefined): number | null => {
  const n = Number((ref ?? "").split("@").pop());
  return ref && Number.isFinite(n) ? n : null;
};

const daysOf = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

/* A show left out by the Show filter is drawn faint and links nowhere, so the strip still says the day aired. */
export function DayStrip({ from, to, all, slideOf }: { from: string; to: string; all: RecapEpisode[]; slideOf: Map<string, number> }) {
  const days = daysOf(from, to);
  const dense = days.length > 10;
  const longest = Math.max(1, ...all.map((e) => e.duration ?? 0));
  return (
    <div className={`rc-strip${dense ? " dense" : ""}`} style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
      {days.map((d, i) => {
        const eps = all.filter((e) => (e.published_at ?? "").slice(0, 10) === d);
        const label = dense ? (weekday(d) === "Mon" || i === 0 ? dayMonth(d) : "") : `${weekday(d)} ${Number(d.slice(8, 10))}`;
        return (
          <div key={d} className={`rc-day${eps.length ? "" : " none"}`}>
            <span className="dl">{label}</span>
            <span className="bay">
              {eps.map((e) => {
                const at = slideOf.get(e.external_id);
                const style = { height: `${Math.max(18, Math.round(((e.duration ?? 0) / longest) * 100))}%` };
                const title = [seriesOf(e.title), dayShort(d), fmt(e.duration ?? 0)].filter(Boolean).join(" · ");
                return at === undefined
                  ? <span key={e.external_id} className="bar off" style={style} title={title} />
                  : <a key={e.external_id} href={`#s${at}`} className="bar" style={style} title={title} aria-label={`${e.title}, ${dayShort(d)}`} />;
              })}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* Dots: solid where a reader wrote a ref that day, dashed where only a phrase match found it. */
export function ThreadRow({ workspace, t, from, to, compact = false, cover = false }: {
  workspace: string; t: RunningThread; from: string; to: string; compact?: boolean;
  cover?: boolean;
}) {
  const marks = new Map(t.days.map((d) => [d.date, d.authored]));
  const days = daysOf(from, to);
  const at = secondsOf(t.quote?.ref);
  const first = t.first_seen ? t.first_seen.slice(0, 10) : null;
  return (
    <li className={`rc-thread${compact ? " compact" : ""}${cover ? " cover" : ""}`}>
      <div className="top">
        <Link prefetch={false} className="name" href={`${ws(workspace)}/lore/${encodeURIComponent(t.slug)}`}>{threadName(t.name)}</Link>
        {t.fresh && <span className="rc-new">new</span>}
        <span className="kind">{t.kind_label ?? t.kind}</span>
      </div>
      {!cover && <span className="rc-dots" role="img" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
            aria-label={`Comes up on ${t.days.length} of ${days.length} days`}>
        {days.map((d) => {
          const m = marks.get(d);
          return <i key={d} className={m === undefined ? "" : m ? "on" : "phrase"} title={dayShort(d)} />;
        })}
      </span>}
      {!compact && t.quote?.text && (
        <p className="q">
          “{plainQuote(t.quote.text)}”
          {t.quote.ref && at !== null && <> <Link prefetch={false} className="rs-time" href={`${ws(workspace)}/m/${encodeURIComponent(t.quote.ref)}`}>{fmt(at)}</Link></>}
        </p>
      )}
      {!compact && !cover && (
        <div className="meta">
          {t.eps_in} episodes here
          {first && (t.fresh ? <> · first seen {dayMonth(first)}</> : <> · {t.all_eps} in all since {dayMonth(first)} {first.slice(0, 4)}</>)}
        </div>
      )}
    </li>
  );
}

/* "#309" off a title, for the slide's show line; none when it has none. */
const numberOf = (title: string) => { const m = /#\s?(\d+)/.exec(title); return m ? `#${m[1]}` : ""; };

export function EpisodeSlide({ workspace, e, faces, who, what, skip, index, of }: {
  workspace: string; e: RecapEpisode; faces: Faces; who: string[]; what: string[]; skip: boolean;
  index: number; of: number;
}) {
  const date = (e.published_at ?? "").slice(0, 10);
  const extent = e.extent ?? e.duration ?? 0;
  const points = e.summary?.points ?? [];
  const kept = points.filter((p) => keepPoint(p, who, what, skip));
  const narrowed = who.length > 0 || what.length > 0;
  const left = points.length - kept.length;
  const href = `${ws(workspace)}/w/${encodeURIComponent(e.external_id)}`;
  return (
    <article className="dk-slide" id={`s${index}`} aria-roledescription="slide" aria-label={`Episode ${index - 1} of ${of}: ${e.title}`}>
      <div className="dk-ep">
        <div className="dk-ep-l">
          <Link prefetch={false} className="ld-thumb dk-thumb" href={href} aria-label={e.title}>
            <Frame srcs={[...thumbUrls(e.external_id), frameUrl(workspace, e.external_id, (e.duration ?? 0) * 0.12)]} />
            {e.duration ? <span className="rs-tc">{fmt(e.duration)}</span> : null}
          </Link>
          <div className="rs-gmeta">
            <span>{[seriesOf(e.title), numberOf(e.title)].filter(Boolean).join(" ")}</span>
            {date && <span>{dayShort(date)}</span>}
          </div>
          <h2 className="rs-gtitle"><Link prefetch={false} href={href}>{e.title}</Link></h2>
          {e.cast.length > 0 && (
            <div className="rs-gcast">
              <span className="rs-stack">{e.cast.slice(0, 5).map((s) => <Face key={s.name} name={s.name} faces={faces} workspace={workspace} />)}</span>
              <span className="who">{e.cast.slice(0, 4).map((s) => `${s.name} ${Math.round(s.minutes)}m`).join(" · ")}</span>
            </div>
          )}
          {barHasContent({ extent, chapters: [], sections: [], lines: [], caps: [], acts: e.activities }) && (
            <div className="dk-band">
              <EpisodeBar extent={extent} chapters={[]} sections={[]} lines={[]} caps={[]} acts={e.activities} />
            </div>
          )}
        </div>
        <div className="dk-ep-r">
          {e.summary
            ? <p className="rc-line">{e.summary.line}</p>
            : <p className="rc-line faint">No summary of this episode yet.</p>}
          {kept.length > 0 && (
            <ol className="dk-moments">
              {kept.map((p) => (
                <li key={p.ref}>
                  <RecapMoment href={`${ws(workspace)}/m/${encodeURIComponent(p.ref)}`} workspace={workspace}
                               externalId={e.external_id} title={e.title} point={p} faces={faces}>
                    <span className="fr">
                      <Frame src={frameUrl(workspace, e.external_id, p.t)} />
                      <span className="ts">{fmt(p.t)}</span>
                    </span>
                    <span className="body">
                      <span className="tx">{p.text}</span>
                      {(p.activities ?? []).length > 0 && <span className="tags"><Activities labels={p.activities} /></span>}
                    </span>
                  </RecapMoment>
                </li>
              ))}
            </ol>
          )}
          {points.length > 0 && kept.length === 0 && narrowed && (
            <p className="rc-none">Nothing in this episode matches {who.length ? <b>{who.join(" and ")}</b> : null}{who.length && what.length ? " with " : null}{what.length ? <b>{what.join(" or ")}</b> : null}.</p>
          )}
          {kept.length > 0 && left > 0 && (
            <p className="rc-left">{`${left} more ${left === 1 ? "point" : "points"} left out by the filters`}</p>
          )}
        </div>
      </div>
    </article>
  );
}

export function CoverSlide({ workspace, eyebrow, eps, from, to, all, threads }: {
  workspace: string; eyebrow: string; eps: RecapEpisode[]; from: string; to: string; all: RecapEpisode[];
  threads: ReactNode;
}) {
  const secs = eps.reduce((a, e) => a + (e.duration ?? 0), 0);
  const slideOf = new Map(eps.map((e, i) => [e.external_id, i + 2]));
  // three by two: more would shrink every picture past reading
  const tiles = eps.length > 6 ? eps.slice(0, 5) : eps;
  return (
    <article className="dk-slide" id="s1" aria-roledescription="slide" aria-label={eyebrow}>
      <div className="dk-cover">
        <div className="dk-cover-l">
          <p className="dk-eyebrow">{eyebrow}</p>
          <h2 className="dk-big">
            {eps.length === 0
              ? "No episode in these days."
              : <><em>{`${num(eps.length)} episode${eps.length === 1 ? "" : "s"}`}</em>{`, ${showLength(secs)} of show.`}</>}
          </h2>
          <p className="dk-sub">{`${dayShort(from)} to ${dayShort(to)}.`}</p>
          {all.length > 0 && <DayStrip from={from} to={to} all={all} slideOf={slideOf} />}
          {eps.length > 0 && (
            <ul className="dk-mosaic">
              {tiles.map((e, i) => (
                <li key={e.external_id}>
                  <a href={`#s${i + 2}`} aria-label={e.title}>
                    <Frame srcs={[...thumbUrls(e.external_id), frameUrl(workspace, e.external_id, (e.duration ?? 0) * 0.12)]} />
                    <span className="d">{dayShort((e.published_at ?? "").slice(0, 10))}</span>
                  </a>
                </li>
              ))}
              {eps.length > 6 && (
                <li><a className="more" href="#s7">{`+${eps.length - 5} more`}</a></li>
              )}
            </ul>
          )}
          {eps.length > 0 && <a className="rs-btn primary dk-start" href="#s2">Start the recap →</a>}
        </div>
        <div className="dk-cover-r">{threads}</div>
      </div>
    </article>
  );
}

export function EndSlide({ workspace, eyebrow, eps, moments, index }: {
  workspace: string; eyebrow: string; eps: number; moments: number; index: number;
}) {
  return (
    <article className="dk-slide" id={`s${index}`} aria-roledescription="slide" aria-label={eyebrow}>
      <div className="dk-end">
        <p className="dk-eyebrow">{eyebrow}</p>
        <h2 className="dk-big">{`${num(eps)} episode${eps === 1 ? "" : "s"}, ${num(moments)} moment${moments === 1 ? "" : "s"}.`}</h2>
        <p className="dk-acts">
          <a className="rs-btn" href="#s1">Back to the start</a>
          <Link prefetch={false} className="rs-btn" href={`${ws(workspace)}/browse`}>All episodes</Link>
          <Link prefetch={false} className="rs-btn primary" href={home(workspace)}>Search the archive</Link>
        </p>
      </div>
    </article>
  );
}

export function ThreadsSkeleton({ n, compact = false, cover = false }: { n: number; compact?: boolean; cover?: boolean }) {
  return (
    <ul className="rc-threads" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className={`rc-thread${compact ? " compact" : ""}${cover ? " cover" : ""}`}>
          <div className="top"><span className="name"><Text w={compact ? 180 : "70%"} /></span></div>
          {!cover && <span className="rc-dots"><Text w="100%" /></span>}
          {!compact && <p className="q"><Text w="100%" /><Text w="80%" /></p>}
        </li>
      ))}
    </ul>
  );
}
