import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { thread, capabilities, ApiError } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { Search } from "@/components/Search";
import { DrawerProvider, PlayHere, type DrawerItem } from "@/components/results/Drawer";
import { Face } from "@/components/results/Avatars";
import { ThreadChart, ThreadSpeakers, ThreadTimeline, ThreadCard, ThreadCardSkeleton, monthName } from "@/components/Thread";
import { Marked } from "@/components/results/Cards";
import { STARTER_WORDS } from "@/lib/site";
import { day, nounFor } from "@/lib/results";
import { home, ws } from "@/lib/href";

type Props = { params: Promise<{ workspace: string }>; searchParams: Promise<{ q?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: q ? `“${q}” over the years` : "Threads" };
}

export default async function ThreadPage({ params, searchParams }: Props) {
  const { workspace } = await params;
  const { q } = await searchParams;
  const bar = <Suspense fallback={<div className="searchbar" />}><Search workspace={workspace} /></Suspense>;
  if (!q || q.trim().length < 2) {
    const caps = await capabilities(workspace).catch(() => null);
    const noun = caps?.nouns.many ?? "episodes";
    return (
      <>
        {bar}
        <header className="th-head th-index-head">
          <div className="ep-sub" style={{ marginTop: 0 }}>Threads</div>
          <h1 className="th-title">One thing, over the years</h1>
          <p className="th-lede">A thread is every time something was said, laid out over the life of the show: who said it first, when it peaked, when it went quiet, and who owns it. Type any name, bit or phrase above to read its own.</p>
        </header>
        {STARTER_WORDS.length > 0 && <div className="ep-sub">Some examples</div>}
        <div className="th-index">
          {STARTER_WORDS.map((q) => (
            <div key={q} className="th-index-item">
              <Suspense fallback={<ThreadCardSkeleton />}>
                <ThreadCard workspace={workspace} q={q} noun={noun} label={`“${q}”`} />
              </Suspense>
            </div>
          ))}
        </div>
      </>
    );
  }
  let t, caps, faces;
  try {
    [t, caps, faces] = await Promise.all([
      thread(workspace, q), capabilities(workspace), faceMap(workspace),
    ]);
  } catch (err) {
    return (<>{bar}<div className="err">{err instanceof ApiError ? err.message : "The archive is not answering. Try again in a moment."}</div></>);
  }
  const noun = caps.nouns.many;
  if (!t.mentions || !t.first || !t.last) {
    return (<>{bar}<h1 className="th-title">“{t.query}”</h1><p className="faint">Nobody has said that yet, as far as the transcripts go. <Link prefetch={false} href={`${home(workspace)}?q=${encodeURIComponent(t.query)}`}>Search for it instead</Link>.</p></>);
  }
  const first = t.first, last = t.last;
  const lead = t.speakers.find((s) => s.name !== "?" && s.name !== "~other");
  const share = lead ? Math.round((lead.mentions / t.mentions) * 100) : 0;
  const longest = t.quiet.length ? t.quiet.reduce((a, b) => (b.months > a.months ? b : a)) : null;
  const endItem = (e: typeof first): DrawerItem => ({
    workspace, external_id: e.external_id, title: e.title ?? e.external_id, ref: e.ref, seconds: e.seconds,
    chapter: null, span: null, reading: null, quote: e.text ? { who: e.who, text: e.text, at: e.at } : null,
    heard: e.who ? [e.who] : [], seen: [], faces, action: e.action,
  });

  return (
    <>
      {bar}
      <DrawerProvider>
        <header className="th-head">
          <div className="ep-sub" style={{ marginTop: 0 }}>Over the years</div>
          <h1 className="th-title">“{t.query}”</h1>
          <p className="th-story">
            First said {first.who ? <>by <b>{first.who}</b> </> : null}on <b>{day(first.date ?? "")}</b>{first.title ? <>, in <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(first.external_id)}`}>{first.title}</Link></> : null}.
            {" "}<b>{t.mentions.toLocaleString()}</b> lines across <b>{t.episodes}</b> {nounFor(t.episodes, noun)}
            {t.peak ? <>, peaking in <a href={`#m-${t.peak.month}`}><b>{monthName(t.peak.month)}</b></a> with {t.peak.mentions} lines</> : null}.
            {longest ? <> Quiet for <b>{longest.months} months</b> from {monthName(longest.from)}, back in {monthName(longest.to)}.</> : null}
            {lead ? <> Mostly <b>{lead.name}</b>&rsquo;s: {share}% of the lines.</> : null}
            {" "}Last heard <b>{day(last.date ?? "")}</b>.
          </p>
        </header>

        <ThreadChart t={t} />

        <div className="th-grid">
          <section>
            <h2 className="rs-h3">Who says it</h2>
            <ThreadSpeakers t={t} workspace={workspace} faces={faces} />
          </section>
          <section>
            <h2 className="rs-h3">Comes up with</h2>
            {t.related.length === 0 ? <p className="faint">No other name in these lines.</p> : (
              <ul className="th-related">
                {t.related.map((r) => (
                  <li key={r.name}>
                    <Link prefetch={false} href={`${ws(workspace)}/thread?q=${encodeURIComponent(r.name)}`} className="th-chip">
                      <Face name={r.name} faces={faces} workspace={workspace} link={false} /> <b>{r.name}</b> <span className="num faint">{r.episodes} {nounFor(r.episodes, noun)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="th-ends">
          {[{ k: "First time", e: first }, { k: "Latest", e: last }].map(({ k, e }) => (
            <div key={k} className="th-end">
              <span className="pp-tnk">{k}</span>
              <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(e.external_id)}`} className="th-end-title">{e.title}</Link>
              <span className="faint num">{day(e.date ?? "")} · {e.at}</span>
              {e.text && <p className="th-quote">{e.who ? <><Face name={e.who} faces={faces} workspace={workspace} link={true} /> <Link prefetch={false} href={`${ws(workspace)}/p/${encodeURIComponent(e.who)}`}><b>{e.who}:</b></Link> </> : null}<Marked text={e.text} marks={[t.query]} mode="phrase" /></p>}
              <PlayHere item={endItem(e)} />
            </div>
          ))}
        </div>

        <h2 className="rs-h3">The whole story, month by month</h2>
        <ThreadTimeline t={t} workspace={workspace} faces={faces} noun={noun} />
        <p className="hint">Counted from the transcripts, exact spelling, across {noun} the word index has read. <Link prefetch={false} href={`${home(workspace)}?q=${encodeURIComponent(t.query)}`}>Search for “{t.query}” instead</Link>.</p>
      </DrawerProvider>
    </>
  );
}
