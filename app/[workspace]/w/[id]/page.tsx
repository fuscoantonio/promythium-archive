import Link from "next/link";
import type { Metadata } from "next";
import { ws } from "@/lib/href";
import { frameUrl } from "@/lib/results";
import { notFound } from "next/navigation";
import { ApiError, capabilities, content, contentPresence, contentSections, transcript, contentFind, type ContentHit, type Line } from "@/lib/api";
import { day, fmt } from "@/lib/results";
import { DrawerProvider, Thumb } from "@/components/results/Drawer";
import { EpisodeBody } from "@/components/episode/EpisodeBody";
import { Deferred, DeferredSkeleton } from "@/components/Deferred";
import type { Faces } from "@/components/results/Avatars";
import { faceMap } from "@/lib/faces";
import { home } from "@/lib/href";

type Props = {
  params: Promise<{ workspace: string; id: string }>;
  searchParams?: Promise<Record<string, string | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, id } = await params;
  const [w, caps] = await Promise.all([
    content(workspace, id).catch(() => null),
    capabilities(workspace).catch(() => null),
  ]);
  if (!w) return { title: "Not found" };
  const who = w.speakers.slice(0, 4).map((s) => s.name).join(", ");
  const frame = frameUrl(workspace, id, 60);
  return {
    title: w.title,
    description: `${w.extent_shown} · ${who || "no named voices yet"}`,
    alternates: { canonical: `${ws(workspace)}/w/${encodeURIComponent(id)}` },
    openGraph: { type: "article", title: w.title, siteName: caps?.workspace.name,
                 description: `${w.extent_shown} · ${who || "no named voices yet"}`,
                 images: [{ url: frame, width: 1280, height: 720 }] },
    twitter: { card: "summary_large_image", images: [frame] },
  };
}

export default async function WorkPage({ params, searchParams }: Props) {
  const [{ workspace, id }, sp] = await Promise.all([
    params, searchParams ?? Promise.resolve({} as Record<string, string | undefined>)]);
  const q0 = (sp?.q ?? "").trim();
  // `?t=`: the server renders the window that holds it, so the page arrives there rather than at 0:00
  const t0 = Math.max(0, Number(sp?.t ?? 0) || 0);
  const who0 = (sp?.who ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  // only what the masthead needs; the rest belongs to the body and streams in behind Deferred
  let w, secs, faces;
  try {
    [w, secs, faces] = await Promise.all([
      content(workspace, id),
      contentSections(workspace, id),
      faceMap(workspace).catch((): Faces => ({})),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const extent = w.extent ?? 0;
  const top = w.speakers[0];
  const first = secs.sections[0];

  return (
    <DrawerProvider>
      <header className="ep-head">
        <Thumb item={{
          workspace, external_id: w.external_id, title: w.title, ref: `${w.external_id}@0.00`, seconds: extent * 0.12,
          chapter: null, span: null, reading: first?.reading ?? null, quote: null,
          heard: first?.heard.map((p) => p.name) ?? [], seen: first?.seen.map((p) => p.name) ?? [], faces, action: w.action,
        }} className="ep-thumb" />
        <div>
          <h1>{w.title}</h1>
          <div className="rs-gmeta">
            {w.published_at && <span>{day(w.published_at)}</span>}
            {extent > 0 && <span className="num">{fmt(extent)}</span>}
            <span><b>{w.chapters.length}</b> chapters</span>
            <span><b>{w.speakers.length}</b> named voices</span>
          </div>
          {top && extent > 0 && (
            <p className="ep-lede">
              <b>{top.name}</b> speaks for <b>{Math.round(top.minutes)} of {Math.round(extent / 60)} minutes</b>
              {w.speakers.length > 1 && <>; {w.speakers.slice(1, 4).map((s) => `${s.name} ${Math.round(s.minutes)}`).join(", ")} minutes</>}
              {w.appears.analysed && w.appears.people.length > 0 && (
                <>. On camera: {w.appears.people.slice(0, 5).map((p) => p.name).join(", ")}</>
              )}.
            </p>
          )}
          <div className="rs-actions rs-actions-left">
            <a className="rs-btn" href={w.action.href} target={w.action.external ? "_blank" : undefined} rel="noopener">{w.action.label} ↗</a>
            <Link prefetch={false} className="rs-btn ghost" href={`${home(workspace)}`}>← Back to search</Link>
          </div>
        </div>
      </header>

      <Deferred fallback={<DeferredSkeleton rows={6} label={`Loading ${w.title}`} />}>
        <Body workspace={workspace} id={id} w={w} extent={extent} sections={secs.sections}
              faces={faces} q0={q0} t0={t0} who0={who0} />
      </Deferred>

    </DrawerProvider>
  );
}

/* Its own component so the header does not wait for these reads. The first transcript window and the counted
   occurrences are rendered here on the server, so the page arrives with words rather than "0 of 0". */
async function Body({ workspace, id, w, extent, sections, faces, q0, t0, who0 }: {
  workspace: string; id: string; w: Awaited<ReturnType<typeof content>>; extent: number;
  sections: Awaited<ReturnType<typeof contentSections>>["sections"]; faces: Faces;
  q0: string; t0: number; who0: string[];
}) {
  const [pres, first600, found] = await Promise.all([
    contentPresence(workspace, id),
    transcript(workspace, id, Math.floor(t0 / 600) * 600)
      .catch(() => ({ lines: [] as Line[] })),
    q0.length >= 2
      ? contentFind(workspace, id, q0).catch(() => ({ hits: [] as ContentHit[] }))
      : Promise.resolve({ hits: [] as ContentHit[] }),
  ]);
  return (
    <EpisodeBody
      workspace={workspace} externalId={w.external_id} title={w.title} extent={extent}
      chapters={w.chapters.map((c) => ({ start_pos: c.start_pos, title: c.title }))}
      sections={sections} heard={pres.heard} seen={pres.seen} faces={faces} action={w.action}
      lines={first600.lines} initialQ={q0} initialHits={found.hits}
      initialAt={t0} windowStart={Math.floor(t0 / 600) * 600} initialWho={who0}
    />
  );
}
