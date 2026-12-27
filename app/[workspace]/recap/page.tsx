import Link from "next/link";
import { DrawerProvider } from "@/components/results/Drawer";
import { Suspense } from "react";
import { allContent, loreRunning, people, summaries, type CatalogueRow, type Recap } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { seriesOf, SERIES_NAMES } from "@/lib/results";
import { ws } from "@/lib/href";
import { actClass } from "@/lib/activities";
import { VoicesFilter } from "@/components/search/FilterBar";
import { CoverSlide, EndSlide, EpisodeSlide, ThreadRow, ThreadsSkeleton } from "@/components/Recap";
import { Deck } from "@/components/Deck";
import { Text } from "@/components/Skeletons";
import {
  anchorDay, dayShort, heardCounts, keepPoint, labelCounts, mondayOf, periodOf, weekName, type Period,
} from "@/lib/recap";

export const metadata = { title: "Recap" };

/* Every filter is in the URL: `period` (the week by default, `month`, or
   `dates` with `from` and `to`), `series`, `who`, `what`, and `skip=0` to keep
   the super chats. People and labels narrow the points, not the episodes. */
type SP = Record<string, string | undefined>;
const list = (v?: string) => [...new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
const TOP_PEOPLE = 8;

export default async function RecapPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<SP>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const every = await allContent(workspace).catch((): CatalogueRow[] => []);
  const today = new Date().toISOString().slice(0, 10);
  const anchor = anchorDay(every.map((c) => c.published_at), today);
  const per = periodOf(sp, anchor);
  const week = weekName(mondayOf(anchor), today);
  const state = {
    series: sp.series ?? "",
    who: list(sp.who),
    what: list(sp.what),
    skip: sp.skip !== "0",
  };
  const href = (over: SP) => {
    const base: SP = {
      period: per.kind === "week" ? undefined : per.kind,
      from: per.kind === "dates" ? per.from : undefined, to: per.kind === "dates" ? per.to : undefined,
      series: state.series, who: state.who.join(","), what: state.what.join(","), skip: state.skip ? undefined : "0",
    };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `${ws(workspace)}/recap${s ? `?${s}` : ""}`;
  };
  return (
    <DrawerProvider>
    <div className="rc">
      <h1 className="sr-only">Recap</h1>
      <div className="rc-criteria">
        <div className="sorts" role="group" aria-label="Period">
          <span className="label">Period</span>
          <Link prefetch={false} className="chip" href={href({ period: "", from: "", to: "" })} aria-current={per.kind === "week" ? "true" : undefined}>{week}</Link>
          <Link prefetch={false} className="chip" href={href({ period: "month", from: "", to: "" })} aria-current={per.kind === "month" ? "true" : undefined}>Last month</Link>
          <Link prefetch={false} className="chip" href={href({ period: "dates", from: per.from, to: per.to })} aria-current={per.kind === "dates" ? "true" : undefined}>Pick dates</Link>
          {per.kind === "dates" && (
            <form className="rc-dates" action={`${ws(workspace)}/recap`} method="get">
              <input type="hidden" name="period" value="dates" />
              {state.series && <input type="hidden" name="series" value={state.series} />}
              {state.who.length > 0 && <input type="hidden" name="who" value={state.who.join(",")} />}
              {state.what.length > 0 && <input type="hidden" name="what" value={state.what.join(",")} />}
              {!state.skip && <input type="hidden" name="skip" value="0" />}
              <input type="date" name="from" defaultValue={per.from} aria-label="From" required />
              <span className="faint">to</span>
              <input type="date" name="to" defaultValue={per.to} aria-label="To" required />
              <button type="submit" className="rs-btn">Show</button>
            </form>
          )}
        </div>
        {per.note && <p className="rc-note">{per.note}</p>}
      </div>
      <Suspense key={`${per.from}:${per.to}`} fallback={<RecapSkeleton />}>
        <Body workspace={workspace} per={per} week={week} state={state} href={href} />
      </Suspense>
    </div>
    </DrawerProvider>
  );
}

async function Body({ workspace, per, week, state, href }: {
  workspace: string; per: Period; week: string;
  state: { series: string; who: string[]; what: string[]; skip: boolean };
  href: (over: SP) => string;
}) {
  const [recap, faces, folk] = await Promise.all([
    summaries(workspace, per.from, per.to).catch((): Recap | null => null),
    faceMap(workspace),
    people(workspace).catch(() => []),
  ]);
  if (!recap) {
    return <div className="empty"><h2>The recap could not be read.</h2><p>The archive did not answer. Try again in a moment.</p></div>;
  }
  const { series, who, what, skip } = state;
  const all = recap.content;
  const eps = all.filter((e) => !series || seriesOf(e.title) === series);
  const points = eps.flatMap((e) => e.summary?.points ?? []).filter((p) => keepPoint(p, [], [], skip));
  // each row counts under the other filters, so a chip says what picking it would leave
  const folkCounts = heardCounts(points.filter((p) => keepPoint(p, [], what, skip)));
  const labels = labelCounts(points.filter((p) => keepPoint(p, who, [], skip)));
  const top = folkCounts.slice(0, TOP_PEOPLE);
  for (const n of who) if (!top.some(([k]) => k === n)) top.push([n, folkCounts.find(([k]) => k === n)?.[1] ?? 0]);
  const heardHere = new Set(folkCounts.map(([n]) => n));
  const roster = folk.filter((p) => heardHere.has(p.name))
    .sort((a, b) => b.hours - a.hours)
    .map((p) => ({ name: p.name, face: p.face ?? null, hours: p.hours }));
  const bySeries = new Map<string, number>();
  for (const e of all) bySeries.set(seriesOf(e.title), (bySeries.get(seriesOf(e.title)) ?? 0) + 1);
  const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]).join(",");
  const heading = per.kind === "week" ? `Running ${week.startsWith("Week of") ? "that week" : week.toLowerCase()}`
    : per.kind === "month" ? "Running this month" : "Running through these days";
  const eyebrow = per.kind === "week" ? "The week" : per.kind === "month" ? "The month" : "These days";
  const closing = per.kind === "week" ? "That's the week" : per.kind === "month" ? "That's the month" : "That's these days";

  // open by itself when a filter is set, so a shared view shows what narrows it
  const active = (series ? 1 : 0) + who.length + what.length + (skip ? 0 : 1);
  return (
    <>
      <details className="rc-more" open={active > 0}>
        <summary>More filters{active > 0 ? <span className="on">{`${active} on`}</span> : null}</summary>
      <div className="rc-criteria rc-narrow">
        {bySeries.size > 1 && (
          <div className="sorts" role="group" aria-label="Show">
            <span className="label">Show</span>
            <Link prefetch={false} className="chip" href={href({ series: "" })} aria-current={!series ? "true" : undefined}>All <span className="hrs">{all.length}</span></Link>
            {SERIES_NAMES.filter((n) => bySeries.get(n)).map((n) => (
              <Link prefetch={false} key={n} className="chip" href={href({ series: n === series ? "" : n })} aria-current={n === series ? "true" : undefined}>
                {n} <span className="hrs">{bySeries.get(n)}</span>
              </Link>
            ))}
          </div>
        )}
        {top.length > 0 && (
          <div className="sorts" role="group" aria-label="With">
            <span className="label">With</span>
            <Link prefetch={false} className="chip" href={href({ who: "" })} aria-current={!who.length ? "true" : undefined}>Anyone</Link>
            {top.map(([n, c]) => (
              <Link prefetch={false} key={n} className="chip" href={href({ who: toggle(who, n) })} aria-current={who.includes(n) ? "true" : undefined}>
                {n} <span className="hrs">{c}</span>
              </Link>
            ))}
            {roster.length > top.length && (
              <Suspense fallback={<span className="sb-ctl" aria-hidden="true" />}>
                <VoicesFilter roster={roster} channels={false} label="Someone else" none="" />
              </Suspense>
            )}
          </div>
        )}
        {labels.length > 0 && (
          <div className="sorts" role="group" aria-label="What happens">
            <span className="label">What happens</span>
            <Link prefetch={false} className="act-chip" href={href({ what: "" })} aria-current={!what.length ? "true" : undefined}>Anything</Link>
            {labels.map(([l, c]) => (
              <Link prefetch={false} key={l} className={`act-chip ${actClass(l)}`} href={href({ what: toggle(what, l) })} aria-current={what.includes(l) ? "true" : undefined}>
                {l} <span className="n">{c}</span>
              </Link>
            ))}
          </div>
        )}
        <div className="sorts">
          <Link prefetch={false} className="rc-skip" href={href({ skip: skip ? "0" : "" })} role="switch" aria-checked={skip}>
            <span className="box" aria-hidden="true">{skip ? "✓" : ""}</span> Skip ad reads and super chats
          </Link>
        </div>
      </div>
      </details>

      <Deck n={eps.length + 2} label={`Recap, ${dayShort(per.from)} to ${dayShort(per.to)}`}>
        <CoverSlide workspace={workspace} eyebrow={eyebrow} eps={eps} from={per.from} to={per.to} all={all}
                    threads={(
                      <section className="dk-threads" aria-labelledby="rc-threads-h">
                        <h3 id="rc-threads-h" className="ep-sub">{heading}</h3>
                        <Suspense fallback={<ThreadsSkeleton n={4} cover />}>
                          <Threads workspace={workspace} per={per} sponsors={!skip} />
                        </Suspense>
                      </section>
                    )} />
        {eps.map((e, i) => (
          <EpisodeSlide key={e.external_id} workspace={workspace} e={e} faces={faces} who={who} what={what} skip={skip}
                        index={i + 2} of={eps.length} />
        ))}
        <EndSlide workspace={workspace} eyebrow={closing} eps={eps.length} index={eps.length + 2}
                  moments={eps.reduce((a, e) => a + (e.summary?.points ?? []).filter((p) => keepPoint(p, who, what, skip)).length, 0)} />
      </Deck>
    </>
  );
}

async function Threads({ workspace, per, sponsors }: { workspace: string; per: Period; sponsors: boolean }) {
  const running = await loreRunning(workspace, per.from, per.to, 6, sponsors).catch(() => null);
  if (!running || !running.nodes.length) return <p className="faint rc-quiet">Nothing in the lore runs through these days yet.</p>;
  return (
    <ul className="rc-threads">
      {running.nodes.map((t) => <ThreadRow key={t.slug} workspace={workspace} t={t} from={per.from} to={per.to} cover />)}
    </ul>
  );
}

function RecapSkeleton() {
  return (
    <div aria-busy="true">
      <div className="rc-criteria rc-narrow">
        {[5, 9, 4].map((n, i) => (
          <div key={i} className="sorts" aria-hidden="true">
            <span className="label"><Text w={60} /></span>
            {Array.from({ length: n }, (_, j) => <span key={j} className="chip"><Text w={48} /></span>)}
          </div>
        ))}
      </div>
      {/* the deck's own frame, so nothing moves when the slides land */}
      <div className="dk" aria-hidden="true">
        <div className="dk-bar" />
        <div className="dk-track">
          <div className="dk-slide">
            <div className="dk-cover">
              <div className="dk-cover-l">
                <p className="dk-eyebrow"><Text w={80} /></p>
                <h2 className="dk-big"><Text w="80%" /><Text w="50%" /></h2>
                <p className="dk-sub"><Text w={200} /></p>
              </div>
              <div className="dk-cover-r"><ThreadsSkeleton n={4} cover /></div>
            </div>
          </div>
        </div>
        <div className="dk-count" />
      </div>
    </div>
  );
}
