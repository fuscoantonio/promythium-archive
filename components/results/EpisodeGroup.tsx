import Link from "next/link";
import { anchorT, day, inHit, refSeconds, secEnd, secStart, type Group } from "@/lib/results";
import { CaptionsOnly, HitCard, LineCard, type Faces } from "./Cards";
import { Expandable } from "./Expandable";
import { LazyDetail } from "./LazyDetail";
import { Thumb, type DrawerItem } from "./Drawer";
import { ws } from "@/lib/href";

export function EpisodeGroup({ workspace, g, marks, mode, faces, who }: {
  workspace: string; g: Group; marks: string[]; mode: string; faces: Faces; who: string[];
}) {
  const firstT = g.hits[0] ? refSeconds(g.hits[0].ref) : g.lines[0] ? anchorT(g.lines[0]) : g.caps[0] ? refSeconds(g.caps[0].ref) : 0;
  const first = g.hits[0];
  const headItem: DrawerItem = {
    workspace, external_id: g.external_id, title: g.title, ref: `${g.external_id}@${firstT.toFixed(2)}`,
    seconds: firstT, chapter: first?.chapter ?? first?.section_title ?? null, span: null,
    reading: first?.reading ?? null, quote: null,
    heard: (first?.heard ?? []).map((p) => p.name), seen: (first?.seen ?? []).map((p) => p.name), faces,
    action: first?.action ?? g.lines[0]?.action ?? g.caps[0]!.action,
  };
  const parts: React.ReactNode[] = [];
  if (g.hits.length) parts.push(<span key="h"><b>{g.hits.length}</b> {g.hits.length === 1 ? "segment" : "segments"} of the show {g.hits.length === 1 ? "is" : "are"} about it</span>);
  if (g.lines.length) parts.push(<span key="l"><b>{g.lines.length}</b> spoken {g.lines.length === 1 ? "line" : "lines"}</span>);
  if (g.caps.length) parts.push(<span key="c">on screen <b>{g.caps.length}</b> {g.caps.length === 1 ? "time" : "times"}</span>);
  if (!g.hits.length && !g.lines.length && g.caps.length) parts.push(<span key="n">nobody says the words</span>);

  const items = [
    ...g.hits.map((h) => ({ t: refSeconds(h.ref), node: (
      <HitCard key={`h${h.ref}`} workspace={workspace} g={g} h={h} marks={marks} mode={mode} faces={faces}
               dim={who.length > 0 && !(h.heard ?? []).some((p) => who.includes(p.name)) && !(h.seen ?? []).some((p) => who.includes(p.name))} />) })),
    ...g.lines.filter((m) => !inHit(g, anchorT(m))).map((m) => ({ t: anchorT(m), node: (
      <LineCard key={`l${m.ref}`} workspace={workspace} g={g} m={m} marks={marks} mode={mode} />) })),
  ].sort((a, b) => a.t - b.t);

  return (
    <section className="rs-group" id={`ep-${g.external_id}`}>
      <div className="rs-ghead">
        <Thumb item={headItem} className="rs-gthumb" />
        <div>
          <h2 className="rs-gtitle">
            <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(g.external_id)}`}>{g.title}</Link>
          </h2>
          <div className="rs-gmeta">
            {g.date && <span>{day(g.date)}</span>}
            {g.hits[0]?.section_title && <span>from “{g.hits[0].chapter ?? g.hits[0].section_title}”</span>}
          </div>
          <p className="rs-gsum">
            {parts.map((p, i) => <span key={i}>{i > 0 && " · "}{p}</span>)}
          </p>
        </div>
        <LazyDetail
          workspace={workspace}
          externalId={g.external_id}
          sections={g.hits.map((h) => ({ id: h.ref, start: secStart(h), end: secEnd(h) }))}
          lines={g.lines.map(anchorT)}
          caps={g.caps.map((c) => refSeconds(c.ref))}
          faces={faces}
        />
      </div>
      {items.length > 0 ? (
        <Expandable shown={3} noun={g.hits.length ? "segments" : "lines"}>
          {items.map((it) => it.node)}
        </Expandable>
      ) : (
        <CaptionsOnly g={g} />
      )}
    </section>
  );
}
