import Link from "next/link";
import { seenIn, heardIn, onScreenSilentIn, seenAndHeardIn, heardOffScreenIn, hoursHeard } from "@/lib/channels";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiError, capabilities, person, personSections, stat, type Action, type PersonSection } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { day, excerpt, fmt, frameUrl, refSeconds, nounFor } from "@/lib/results";
import { Frame } from "@/components/results/Frame";
import { ReadingText } from "@/components/results/ReadingText";
import { DrawerProvider, PlayHere, Thumb, Arrow, type DrawerItem } from "@/components/results/Drawer";
import { Face, type Faces } from "@/components/results/Avatars";
import { Presence } from "@/components/Presence";
import { Words } from "@/components/Words";
import { ThreadCard, ThreadCardSkeleton } from "@/components/Thread";
import { Deferred, DeferredSkeleton } from "@/components/Deferred";
import { Suspense } from "react";
import { YearBars } from "@/components/YearBars";
import { ws, home } from "@/lib/href";

type Props = { params: Promise<{ workspace: string; name: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, name } = await params;
  const who = decodeURIComponent(name);
  const description = `Everything the archive knows about ${who}: when they appear, with whom, and what happened.`;
  // their own crops: the gallery is the top clusters and does not list everyone
  const crop = await person(workspace, who).then((p) => p.faces[0]).catch(() => undefined);
  return {
    title: who, description,
    alternates: { canonical: `${ws(workspace)}/p/${encodeURIComponent(who)}` },
    openGraph: { type: "profile", title: who, description, images: crop ? [{ url: crop }] : undefined },
    twitter: { card: crop ? "summary_large_image" : "summary" },
  };
}

const fallbackAction = (workspace: string, ref: string, at: string): Action =>
  ({ label: "Open", position: at, href: `${ws(workspace)}/m/${encodeURIComponent(ref)}`, external: false, provider: null });

export default async function PersonPage({ params }: Props) {
  const { workspace, name } = await params;
  const who = decodeURIComponent(name);
  let p, caps, gallery, most, theirs;
  const whoIs = JSON.stringify({ field: "who", op: "is", value: who });
  try {
    [p, caps, gallery, most, theirs] = await Promise.all([
      person(workspace, who, 24),
      capabilities(workspace),
      faceMap(workspace),
      // either may be absent before the term rollup is built
      stat(workspace, { metric: "term", by: "word", where: whoIs, limit: 10 }).catch(() => null),
      stat(workspace, { metric: "share", by: "word", where: whoIs, limit: 10 }).catch(() => null),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const faces: Faces = { ...gallery };
  if (p.faces[0]) faces[p.name] = p.faces[0];
  const onCamera = seenIn(p.presence);
  const silent = onScreenSilentIn(p.presence);
  const hours = hoursHeard(p.presence);
  // Scoped to the heard channels: `content_count` and `first_appearance` count
  // every channel with no floor, so one misidentified face can move the year.
  const spokenIn = heardIn(p.presence) || p.content_count;
  const spoke = p.bookends?.speech;
  const firstYear = (spoke?.first ?? p.first_appearance)?.published_at?.slice(0, 4);
  const lastYear = (spoke?.last ?? p.last_appearance)?.published_at?.slice(0, 4);
  const years = p.by_year.map((y) => ({ year: y.year, value: y.content_count }));
  const noun = caps.nouns.many;

  return (
    <DrawerProvider>
      <header className="pp-head">
        <div className="pp-faces">
          {p.faces.length ? p.faces.slice(0, 4).map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" />
          )) : <span className="rs-face lg init">{p.name.slice(0, 2).toUpperCase()}</span>}
        </div>
        <div>
          <h1>{p.name}</h1>
          <p className="pp-lede">
            <b>{hours}</b> hours spoken across <b>{spokenIn}</b> {nounFor(spokenIn, noun)}
            {firstYear && (firstYear === lastYear ? <>, in <b>{firstYear}</b></> : <>, from <b>{firstYear}</b> to <b>{lastYear}</b></>)}
            {onCamera > 0 && <>. On camera in <b>{onCamera}</b>{silent > 0 && <>, {silent} of them without a word</>}</>}.
          </p>
          <div className="rs-actions rs-actions-left">
            <Link prefetch={false} className="rs-btn" href={`${home(workspace)}?q=${encodeURIComponent(p.name)}`}>Search the archive for {p.name} <Arrow /></Link>
            <Link prefetch={false} className="rs-btn ghost" href={`${ws(workspace)}/people`}>← All people</Link>
          </div>
        </div>
      </header>

      {/* `bookends.speech`, because the sentence says "speaks": `first_appearance`
          is any channel with no floor. Falls back where a service lacks `bookends`. */}
      {(() => {
      const spoke = p.bookends?.speech;
      const firstWords = spoke?.first ?? p.first_appearance;
      const lastWords = spoke?.last ?? p.last_appearance;
      return firstWords && lastWords
        && firstWords.external_id !== lastWords.external_id && (
        <>
          <div className="ep-sub">Then and now <span className="note">The first time {p.name} speaks in the archive, and the latest. Each plays from that moment.</span></div>
          <div className="pp-thennow">
            {[{ k: "then", a: firstWords }, { k: "now", a: lastWords }].map(({ k, a }) => {
              // the api's action opens the source at that second; the `/m/`
              // fallback is only for content nothing can deep-link into
              const ref = a.ref ?? `${a.external_id}@${a.at.toFixed(2)}`;
              const item: DrawerItem = {
                workspace, external_id: a.external_id, title: a.title, ref, seconds: a.at,
                chapter: null, span: null, reading: null, quote: null, heard: [p.name], seen: [], faces,
                action: a.action ?? fallbackAction(workspace, ref, fmt(a.at)),
              };
              return (
                <article key={k} className={`pp-tn ${k}`}>
                  <Thumb item={item} />
                  <div className="pp-tnbody">
                    <span className="pp-tnk">{k === "then" ? "First words" : "Latest words"}</span>
                    <span className="rs-gmeta">{day(a.published_at)} · {fmt(a.at)}</span>
                    <Link prefetch={false} className="rs-gtitle" href={`${ws(workspace)}/w/${encodeURIComponent(a.external_id)}`}>{a.title}</Link>
                    <div className="rs-actions rs-actions-left"><PlayHere item={item} /></div>
                  </div>
                </article>
              );
            })}
          </div>
          {(() => {
            const seen = p.bookends?.face?.first;
            if (!seen || !firstWords) return null;
            const a = (seen.published_at || "").slice(0, 10);
            const b = (firstWords.published_at || "").slice(0, 10);
            if (!a || !b || a >= b) return null;
            return (
              <p className="pp-seenfirst">
                On camera before that, from{" "}
                <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(seen.external_id)}`}>
                  {seen.title}
                </Link>{" "}
                on {day(seen.published_at)}: {p.name} was in the archive before
                {" "}{p.name} was heard in it.
              </p>
            );
          })()}
        </>
      ); })()}

      <div className="pp-grid">
        <section>
          <h2 className="rs-h3">Appearances by year</h2>
          {years.length > 0 && <YearBars title={`${noun} with ${p.name}`} points={years} format={(n) => `${n}`} />}
          {(seenAndHeardIn(p.presence) + silent + heardOffScreenIn(p.presence)) > 0 && (
            <>
              <h2 className="rs-h3" style={{ marginTop: 22 }}>Seen and heard</h2>
              <Presence presence={p.presence} noun={noun} />
            </>
          )}
          {(most?.rows?.length || theirs?.rows?.length) ? (
            <>
              <h2 className="rs-h3" style={{ marginTop: 22 }}>In their own words</h2>
              <Words most={most ?? null} theirs={theirs ?? null} name={p.name} />
            </>
          ) : null}
        </section>
        <aside>
          <Suspense fallback={<ThreadCardSkeleton />}>
            <ThreadCard workspace={workspace} q={p.name} noun={noun} heading="Talked about" label={`“${p.name}” over the years`} />
          </Suspense>
          <h2 className="rs-h3" style={{ marginTop: 22 }}>Appears with</h2>
          {p.alongside.length === 0 ? <p className="faint">Nobody yet.</p> : (
            <div className="rs-people">
              {p.alongside.map((o) => (
                <Link prefetch={false} key={o.name} className="rs-person" href={`${ws(workspace)}/p/${encodeURIComponent(o.name)}`}
                      title={`${o.name} · ${o.content_count} ${nounFor(o.content_count, noun)} together`}>
                  {faces[o.name]
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img className="rs-face lg" src={faces[o.name]} alt="" />
                    : <span className="rs-face lg init">{o.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>}
                  <span className="name">{o.name}</span>
                  <span className="cnt num">{o.content_count} {nounFor(o.content_count, noun)}</span>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Streamed, not awaited: ranking these costs seconds. */}
      <Deferred fallback={<><div className="ep-sub">What happened with {p.name}</div><DeferredSkeleton rows={4} label={`Loading what happened with ${p.name}`} /></>}>
        <PersonSections workspace={workspace} who={who} faces={faces} hasMoments={p.moments.length > 0} />
      </Deferred>

      {p.moments.length > 0 && (
        <>
          <div className="ep-sub">Longest turns <span className="note">The moments {p.name} held the floor longest, as they were said.</span></div>
          <div className="rs-group">
            {p.moments.map((m) => {
              const t = refSeconds(m.ref);
              const item: DrawerItem = {
                workspace, external_id: m.external_id, title: m.title, ref: m.ref, seconds: t, chapter: null, span: null,
                reading: null, quote: { who: p.name, text: m.text, at: m.at }, heard: [p.name], seen: [], faces, action: m.action,
              };
              return (
                <article key={m.ref} className="rs-hit spoken">
                  <Thumb item={item} />
                  <div className="rs-hbody">
                    <div className="rs-eyebrow">
                      <Link prefetch={false} className="rs-chap" href={`${ws(workspace)}/w/${encodeURIComponent(m.external_id)}`}>{m.title}</Link>
                      <span>{day(m.date)}</span>
                      <span className="rs-span num">{m.at} · {fmt(m.extent)} long</span>
                    </div>
                    <blockquote className="rs-quote">
                      <span className="rs-who"><Face name={p.name} faces={faces} workspace={workspace} /></span>
                      <span className="rs-said">“{excerpt(m.text, 420)}”</span>
                      <a className="rs-at" href={m.action.href} target={m.action.external ? "_blank" : undefined} rel="noopener">{m.at}</a>
                    </blockquote>
                    <div className="rs-hfoot">
                      <div className="rs-actions">
                        <PlayHere item={item} />
                        <a className="rs-btn" href={m.action.href} target={m.action.external ? "_blank" : undefined} rel="noopener">{m.action.provider ?? m.action.label} <Arrow /></a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      {/* The "nothing settled" notice lives in the streamed half: only it knows
          whether the ranking came back empty. */}
    </DrawerProvider>
  );
}

async function PersonSections({ workspace, who, faces, hasMoments }: {
  workspace: string; who: string; faces: Faces; hasMoments: boolean;
}) {
  const { sections } = await personSections(workspace, who).catch(() => ({ sections: [] }));
  if (sections.length === 0) {
    return hasMoments ? null : (
      <div className="empty"><h2>No settled turns yet.</h2><p>Speech is attributed to this person, but none has cleared review.</p></div>
    );
  }
  const sectionItem = (s: PersonSection): DrawerItem => ({
    workspace, external_id: s.external_id, title: s.title ?? s.external_id, ref: s.ref, seconds: s.start ?? refSeconds(s.ref),
    chapter: s.section_title, span: `${s.at} – ${s.until}`, reading: s.reading, quote: null,
    heard: [who], seen: [], faces, action: s.action ?? fallbackAction(workspace, s.ref, s.at),
  });
  return (
    <>
          <div className="ep-sub">What happened with {who} <span className="note">The segments they are most part of, by how much of the segment is theirs, the oldest first among equals. Every one plays from its start.</span></div>
          <div className="rs-group">
            {sections.map((s) => {
              const item = sectionItem(s);
              return (
                <article key={s.ref} className="rs-hit" id={`hit-${s.ref}`}>
                  <Thumb item={item} />
                  <div className="rs-hbody">
                    <div className="rs-eyebrow">
                      <Link prefetch={false} className="rs-chap" href={`${ws(workspace)}/w/${encodeURIComponent(s.external_id)}`}>{s.title}</Link>
                      <span>{s.date ? day(s.date) : ""}</span>
                      <span className="rs-span num">{s.at} – {s.until}{s.share ? ` · ${Math.round(s.share * 100)}% theirs` : ""}</span>
                    </div>
                    {s.section_title && <div className="pp-chapter">{s.section_title}</div>}
                    {s.reading && <p className="rs-reading"><ReadingText text={excerpt(s.reading, 320)} item={item} /></p>}
                    <div className="rs-hfoot">
                      <div className="rs-actions">
                        <PlayHere item={item} />
                        {s.action && <a className="rs-btn" href={s.action.href} target={s.action.external ? "_blank" : undefined} rel="noopener">{s.action.provider ?? s.action.label} <Arrow /></a>}
                        <Link prefetch={false} className="rs-btn ghost" href={`${ws(workspace)}/w/${encodeURIComponent(s.external_id)}`}>In episode →</Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
    </>
  );
}
