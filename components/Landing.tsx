import { showLength } from "@/lib/format";
import Link from "next/link";
import { rankBy, onScreenSilentIn, heardOffScreenIn } from "@/lib/channels";
import { Suspense } from "react";
import {
  allContent, capabilities, content, contentList, contentSections, contentSummary, loreRunning, notables, summaries,
  type ContentDetail, type ContentSection, type ContentSummary, hasReadings,
} from "@/lib/api";
import { day, excerpt, fmt, frameUrl, thumbUrls, thisWeek, teaserState, TEASER_COPY, nounFor } from "@/lib/results";
import { Face, type Faces } from "@/components/results/Avatars";
import { faceMap } from "@/lib/faces";
import { LatestSkeleton, WeekSkeleton } from "@/components/Skeletons";
import { Frame } from "@/components/results/Frame";
import { ReadingText } from "@/components/results/ReadingText";
import { Months } from "@/components/results/Months";
import { ws, home } from "@/lib/href";
import { anchorDay, dayMonth, periodOf, threadName, weekName } from "@/lib/recap";

/* Every block streams behind its own Suspense. Identical fetches across blocks are deduplicated by
   the request, so splitting costs no extra round trips. */

export function Landing({ workspace }: { workspace: string }) {
  return (
    <>
      <Suspense fallback={<><div className="ep-sub">Latest episodes</div><LatestSkeleton /></>}>
        <Latest workspace={workspace} />
      </Suspense>
      <Suspense fallback={<RecapWeekSkeleton />}>
        <RecapWeek workspace={workspace} />
      </Suspense>
      {/* sized like the block it stands for, so its arrival does not push the columns below down */}
      <Suspense fallback={<><div className="ep-sub">This week, years ago</div><WeekSkeleton /></>}>
        <ThisWeek workspace={workspace} />
      </Suspense>
      <Suspense fallback={<><div className="ep-sub">The archive over time</div><div className="rs-strip" aria-hidden="true"><span className="skeleton skeleton-fit" style={{ aspectRatio: "1140 / 104", width: "100%" }} /><div className="cap"><span className="skeleton skeleton-fit" style={{ width: 260 }}>&nbsp;</span></div></div></>}>
        <OverTime workspace={workspace} />
      </Suspense>
      <div style={{ height: 40 }} />
    </>
  );
}

async function Latest({ workspace }: { workspace: string }) {
  const [caps, recent, faces] = await Promise.all([
    capabilities(workspace), contentList(workspace, undefined, "recent", 6, 0), faceMap(workspace),
  ]);
  const noun = caps.nouns.many;
  const details = await Promise.all(recent.content.map(async (w) => {
    const [d, secs, sum] = await Promise.all([
      content(workspace, w.external_id).catch((): ContentDetail | null => null),
      contentSections(workspace, w.external_id).catch((): { sections: ContentSection[] } => ({ sections: [] })),
      contentSummary(workspace, w.external_id).catch((): ContentSummary | null => null),
    ]);
    const first = secs.sections.find((s) => s.reading);
    return { w, d, sum, teaser: first?.reading ?? null };
  }));
  return (
    <>
      <div className="ep-sub">Latest {noun}</div>
      <ul className="ld-latest">
        {details.map(({ w, d, sum, teaser }) => (
          <li key={w.external_id}>
            <Link prefetch={false} className="ld-thumb" href={`${ws(workspace)}/w/${encodeURIComponent(w.external_id)}`} aria-label={w.title}>
              <Frame srcs={[...thumbUrls(w.external_id), frameUrl(workspace, w.external_id, (w.duration ?? 0) * 0.12)]} />
              {w.duration ? <span className="rs-tc">{fmt(w.duration)}</span> : null}
            </Link>
            <div className="ld-body">
              <h2 className="rs-gtitle"><Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(w.external_id)}`}>{w.title}</Link></h2>
              <div className="rs-gmeta">
                {w.published_at && <span>{day(w.published_at)}</span>}
                {w.chapters ? <span><b>{w.chapters}</b> chapters</span> : null}
              </div>
              {sum
                ? <p className="ld-teaser ld-line">{sum.line}</p>
                : teaser
                ? <p className="ld-teaser"><ReadingText text={excerpt(teaser, 230)} /></p>
                : d && d.chapters.length > 0
                  ? <p className="ld-teaser ld-chapters">{d.chapters.slice(0, 6).map((c) => c.title).join(" · ")}{d.chapters.length > 6 ? " · …" : ""}</p>
                  : <p className="ld-teaser faint">{TEASER_COPY[teaserState(w.segments)]}</p>}
              {d && d.speakers.length > 0 && (
                <div className="rs-gcast">
                  <span className="rs-stack">{d.speakers.slice(0, 5).map((s) => <Face key={s.name} name={s.name} faces={faces} workspace={workspace} />)}</span>
                  <span className="who">{d.speakers.slice(0, 4).map((s) => `${s.name} ${Math.round(s.minutes)}m`).join(" · ")}</span>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="rs-endnote" style={{ padding: "10px 0 26px" }}>
        <Link prefetch={false} className="rs-btn" href={`${ws(workspace)}/browse`}>All {caps.stats.catalogued.toLocaleString("en-US")} {noun} →</Link>
      </p>
    </>
  );
}

async function RecapWeek({ workspace }: { workspace: string }) {
  const caps = await capabilities(workspace).catch(() => null);
  if (!caps || !hasReadings(caps)) return null;
  const every = await allContent(workspace).catch((): Awaited<ReturnType<typeof allContent>> => []);
  const today = new Date().toISOString().slice(0, 10);
  const per = periodOf({}, anchorDay(every.map((c) => c.published_at), today));
  const name = weekName(per.from, today);
  const which = name.startsWith("Week of") ? `the w${name.slice(1)}` : name.toLowerCase();
  const [recap, running] = await Promise.all([
    summaries(workspace, per.from, per.to).catch(() => null),
    loreRunning(workspace, per.from, per.to, 4).catch(() => null),
  ]);
  if (!recap || recap.content.length === 0) return null;
  const length = showLength(recap.content.reduce((a, e) => a + (e.duration ?? 0), 0));
  const n = recap.content.length;
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const recapHref = `${ws(workspace)}/recap`;
  return (
    <section className="rc-teaser" aria-labelledby="rc-home-h">
      <div className="rc-teaser-l">
        <p className="rc-teaser-eye">Recap <span>{which}</span></p>
        <h2 id="rc-home-h" className="rc-teaser-big"><b>{`${n} episode${n === 1 ? "" : "s"}`}</b>{`, ${length}`}</h2>
        <p className="rc-teaser-dates">{`${dayMonth(per.from)} to ${dayMonth(per.to)}`}</p>
        {running && running.nodes.length > 0 && (
          <ul className="rc-teaser-threads" aria-label={`Running ${which}`}>
            {running.nodes.map((t) => (
              <li key={t.slug}>
                <Link prefetch={false} href={`${ws(workspace)}/lore/${encodeURIComponent(t.slug)}`}>
                  {t.fresh && <span className="new">New</span>}{threadName(t.name)}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link prefetch={false} className="rs-btn primary rc-teaser-go" href={recapHref}>Open the recap →</Link>
      </div>
      <ol className="rc-teaser-strip" aria-label="The episodes, each opening its slide">
        {recap.content.map((e, i) => {
          const d = new Date(`${(e.published_at ?? "").slice(0, 10)}T12:00:00Z`);
          return (
            <li key={e.external_id}>
              {/* slide 1 is the opening, so an episode is slide i + 2 */}
              <Link prefetch={false} href={`${recapHref}#s${i + 2}`} aria-label={e.title}>
                <Frame srcs={[...thumbUrls(e.external_id), frameUrl(workspace, e.external_id, (e.duration ?? 0) * 0.12)]} />
                <span className="day">{Number.isNaN(d.getTime()) ? "" : `${DOW[d.getUTCDay()]} ${d.getUTCDate()}`}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RecapWeekSkeleton() {
  return (
    <section className="rc-teaser" aria-hidden="true">
      <div className="rc-teaser-l">
        <span className="skeleton skeleton-fit" style={{ width: 120 }}>&nbsp;</span>
        <span className="skeleton skeleton-fit" style={{ width: 280, height: 36 }}>&nbsp;</span>
        <span className="skeleton skeleton-fit" style={{ width: 160 }}>&nbsp;</span>
      </div>
      <ol className="rc-teaser-strip">{Array.from({ length: 6 }, (_, i) => <li key={i}><span className="skeleton" style={{ display: "block", aspectRatio: "16 / 9" }} /></li>)}</ol>
    </section>
  );
}

async function ThisWeek({ workspace }: { workspace: string }) {
  const every = await allContent(workspace).catch((): Awaited<ReturnType<typeof allContent>> => []);
  const anniversaries = thisWeek(every.filter((c) => c.searchable), new Date());
  if (anniversaries.length === 0) return null;
  return (
    <>
          <div className="ep-sub">This week, years ago <span className="note">What the show was doing on these days in earlier years.</span></div>
      <ul className="ld-week">
        {anniversaries.map((w) => (
          <li key={w.external_id}>
            <Link prefetch={false} className="ld-thumb" href={`${ws(workspace)}/w/${encodeURIComponent(w.external_id)}`} aria-label={w.title}>
              <Frame srcs={[...thumbUrls(w.external_id), frameUrl(workspace, w.external_id, (w.duration ?? 0) * 0.12)]} />
              <span className="ld-ago">{w.years} {w.years === 1 ? "year" : "years"} ago</span>
            </Link>
            <div className="ld-wbody">
              <span className="rs-gmeta">{day(w.published_at)}</span>
              <Link prefetch={false} className="ld-wtitle" href={`${ws(workspace)}/w/${encodeURIComponent(w.external_id)}`}>{w.title}</Link>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export async function Knows({ workspace }: { workspace: string }) {
  const [caps, notes, faces] = await Promise.all([capabilities(workspace), notables(workspace).catch(() => null), faceMap(workspace)]);
  if (!notes) return null;
  const noun = caps.nouns.many;
  const seenSilent = rankBy(notes.presence, onScreenSilentIn, 3);
  const heardUnseen = rankBy(notes.presence, heardOffScreenIn, 3);
  const pairs = (notes.pairs ?? []).slice(0, 3);
  const fullest = notes.fullest?.[0];
  const newest = (notes.newest ?? []).slice(0, 3);
  return (
    <section>
      <div className="ep-sub" style={{ marginTop: 0 }}>What the archive knows</div>
      <div className="ld-facts">
        {seenSilent.length > 0 && (
          <div className="ld-fact">
            <span className="k">On camera, not heard</span>
            {seenSilent.map((x) => (
              <Link prefetch={false} key={x.name} href={`${ws(workspace)}/p/${encodeURIComponent(x.name)}`}>
                <Face name={x.name} faces={faces} workspace={workspace} link={false} /> <b>{x.name}</b> <i>in {x.contents} {nounFor(x.contents, noun)}</i>
              </Link>
            ))}
          </div>
        )}
        {heardUnseen.length > 0 && (
          <div className="ld-fact">
            <span className="k">Heard, not on camera</span>
            {heardUnseen.map((x) => (
              <Link prefetch={false} key={x.name} href={`${ws(workspace)}/p/${encodeURIComponent(x.name)}`}>
                <Face name={x.name} faces={faces} workspace={workspace} link={false} /> <b>{x.name}</b> <i>in {x.contents} {nounFor(x.contents, noun)}</i>
              </Link>
            ))}
          </div>
        )}
        {pairs.length > 0 && (
          <div className="ld-fact">
            <span className="k">Most often in an episode together</span>
            {pairs.map((x) => (
              <span key={`${x.one}-${x.two}`} className="ld-pair">
                <Face name={x.one} faces={faces} workspace={workspace} /><Face name={x.two} faces={faces} workspace={workspace} />
                <b><span>{x.one}</span> &amp; <span>{x.two}</span></b> <i>{x.content_count} {nounFor(x.content_count, noun)}</i>
              </span>
            ))}
          </div>
        )}
        {fullest && (
          <div className="ld-fact">
            <span className="k">The fullest room</span>
            <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(fullest.external_id)}`}><b>{fullest.title}</b> <i>{fullest.voices} named voices</i></Link>
          </div>
        )}
        {newest.length > 0 && (
          <div className="ld-fact">
            <span className="k">Newest names</span>
            {newest.map((x) => (
              <Link prefetch={false} key={x.name} href={`${ws(workspace)}/p/${encodeURIComponent(x.name)}`}>
                <Face name={x.name} faces={faces} workspace={workspace} link={false} /> <b>{x.name}</b> <i>since {day(x.first_published)} · {x.content_count} {nounFor(x.content_count, noun)}</i>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

async function OverTime({ workspace }: { workspace: string }) {
  const caps = await capabilities(workspace);
  const noun = caps.nouns.many;
  const one = caps.nouns.one;
  return (
    <>
      <div className="ep-sub">The archive over time <span className="note">One bar per month since the first {one}.</span></div>
      <Months workspace={workspace} hits={{}} episodes={caps.stats.content_count} years="" caption={`${caps.stats.content_count.toLocaleString("en-US")} ${noun} searchable · ${caps.stats.extent.value.toLocaleString("en-US")} ${caps.stats.extent.unit}`} />
    </>
  );
}
