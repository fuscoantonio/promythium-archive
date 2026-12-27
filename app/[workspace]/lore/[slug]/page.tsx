import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lorePage, loreGraph, ApiError, type LoreEpisode, type LoreMoment } from "@/lib/api";
import { bodyParts, isAuthored } from "@/lib/brain";
import { NearbyChips } from "@/components/Brain";
import { DrawerProvider, PlayHere, type DrawerItem } from "@/components/results/Drawer";
import { ReadingText } from "@/components/results/ReadingText";
import { day, fmt as fmtAt, frameUrl, momentSeconds } from "@/lib/results";
import { ws } from "@/lib/href";

type Props = { params: Promise<{ workspace: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, slug } = await params;
  const page = await lorePage(workspace, slug).catch(() => null);
  if (!page) return { title: "Not in the lore" };
  const first = page.episodes.slice().reverse().flatMap((e) =>
    e.moments.filter((m) => isAuthored(m) && m.seconds !== null).map((m) => ({ e, m })))[0];
  const image = first ? frameUrl(workspace, first.e.external_id, first.m.seconds as number) : undefined;
  const canonical = `${ws(workspace)}/lore/${encodeURIComponent(slug)}`;
  return {
    title: page.name, description: page.summary ?? undefined,
    alternates: { canonical },
    openGraph: { type: "article", title: page.name, description: page.summary ?? undefined, url: canonical,
                 images: image ? [{ url: image }] : undefined },
  };
}

/* Authored refs and derived ones are shown apart: mixing them would make a phrase match look like a
   quote a reader stands behind. */
export default async function BrainNodePage({ params }: Props) {
  const { workspace, slug } = await params;
  let page, graph;
  try {
    [page, graph] = await Promise.all([lorePage(workspace, slug), loreGraph(workspace).catch(() => null)]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    return (<><div className="err">{err instanceof ApiError ? err.message : "The archive is not answering. Try again in a moment."}</div></>);
  }
  const known = new Set((graph?.nodes ?? []).map((n) => n.slug));
  const nameOf = new Map((graph?.nodes ?? []).map((n) => [n.slug, n.name] as const));
  const parts = bodyParts(page.body, known, (s) => nameOf.get(s));
  const authored = page.episodes
    .map((e) => ({ ...e, moments: e.moments.filter((m) => isAuthored(m)) }))
    .filter((e) => e.moments.length > 0);
  const derived = page.episodes
    .map((e) => ({ ...e, moments: e.moments.filter((m) => !isAuthored(m)) }))
    .filter((e) => e.moments.length > 0);
  const derivedCount = derived.reduce((n, e) => n + e.moments.length, 0);

  /* An authored quote is lifted from a READING with its own `(t=…)` citations, so it renders as a reading;
     a derived moment's quote is what somebody said. */
  const item = (e: LoreEpisode, m: LoreMoment): DrawerItem | null => {
    const seconds = momentSeconds(m);
    if (!m.ref || !m.action || seconds === null) return null;
    const authored = isAuthored(m);
    return {
      workspace, external_id: e.external_id, title: e.title ?? e.external_id, ref: m.ref, seconds,
      chapter: null, span: null, reading: authored ? m.quote : null,
      quote: m.quote && !authored ? { who: null, text: m.quote, at: m.at ?? "" } : null,
      heard: [], seen: [], faces: {}, action: m.action,
    };
  };

  const Moments = ({ episodes, kind }: { episodes: typeof authored; kind: "authored" | "derived" }) => (
    <ol className="br-eps">
      {episodes.map((e) => (
        <li key={`${kind}-${e.external_id}`} className="br-ep">
          <div className="br-ephead">
            <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(e.external_id)}`}>{e.title}</Link>
            <span className="faint num">{day(e.date ?? "")}</span>
          </div>
          {e.moments.map((m, i) => {
            const it = item(e, m);
            return (
              <div key={i} className="br-mom">
                {m.role && <span className="br-role" data-role={m.role}>{m.role}</span>}
                {m.quote && <blockquote>{it ? <ReadingText text={m.quote} item={it} /> : <ReadingText text={m.quote} />}</blockquote>}
                <div className="bd-mact">
                  {it ? <PlayHere item={it} /> : <span className="faint">no timestamp</span>}
                  {it ? <span className="faint num">{fmtAt(it.seconds)}</span> : m.at && <span className="faint num">{m.at}</span>}
                </div>
              </div>
            );
          })}
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <DrawerProvider>
        <header className="th-head">
          <div className="ep-sub" style={{ marginTop: 0 }}>
            <Link prefetch={false} href={`${ws(workspace)}/lore`}>Lore</Link> · {page.kind_label ?? page.kind}
          </div>
          <h1 className="th-title">{page.name}</h1>
          {page.summary && <p className="th-lede">{page.summary}</p>}
          <p className="faint num">
            {page.episodes.length.toLocaleString()} episodes
            {page.first ? ` · ${day(page.first)} → ${day(page.last ?? page.first)}` : ""}
            {page.entity ? <> · also a person here: <Link prefetch={false} href={`${ws(workspace)}/p/${encodeURIComponent(page.entity)}`}>{page.entity}</Link></> : null}
          </p>
          {page.aliases.length > 0 && <p className="faint">Also called: {page.aliases.join(", ")}.</p>}
        </header>

        {parts.length > 0 && (
          <p className="br-body">
            {parts.map((p, i) => ("slug" in p
              ? <Link key={i} prefetch={false} href={`${ws(workspace)}/lore/${encodeURIComponent(p.slug)}`}>{p.label}</Link>
              : <span key={i}>{p.text}</span>))}
          </p>
        )}

        <div className="th-grid">
          <section>
            <h2 className="rs-h3">Connected to</h2>
            <NearbyChips workspace={workspace} items={page.edges} />
          </section>
          <section>
            <h2 className="rs-h3">Mentioned by</h2>
            <NearbyChips workspace={workspace} items={page.backlinks} />
          </section>
        </div>

        <h2 className="rs-h3">Where it happens</h2>
        {authored.length === 0 ? <p className="faint">No moment written down yet.</p> : <Moments episodes={authored} kind="authored" />}

        {derivedCount > 0 && (
          <>
            <h2 className="rs-h3">Where the words turn up</h2>
            <p className="hint">{derivedCount.toLocaleString()} more moments found by matching the name against what people say. Matched automatically, so they are rougher.</p>
            <Moments episodes={derived.slice(0, 12)} kind="derived" />
          </>
        )}
      </DrawerProvider>
    </>
  );
}
