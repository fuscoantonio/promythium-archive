import Link from "next/link";
import type { Scene } from "@/lib/api";
import { Thumb, type DrawerItem } from "@/components/results/Drawer";
import type { Faces } from "@/components/results/Avatars";
import { day } from "@/lib/results";
import { ws } from "@/lib/href";

/* No directive of its own, so the server page and the picture search in the browser both render it.
   Needs a DrawerProvider above it. */

type Group = { external_id: string; title: string; date: string | null; frames: Scene[] };

export function byEpisode(results: Scene[]): Group[] {
  const groups = new Map<string, Group>();
  for (const r of results) {
    const g = groups.get(r.external_id) ?? { external_id: r.external_id, title: r.title, date: r.published_at, frames: [] };
    g.frames.push(r);
    groups.set(r.external_id, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, frames: [...g.frames].sort((a, b) => a.seconds - b.seconds) }))
    .sort((a, b) => Math.max(...b.frames.map((f) => f.score)) - Math.max(...a.frames.map((f) => f.score)));
}

export function SceneGroups({ workspace, results, faces, person }: {
  workspace: string; results: Scene[]; faces: Faces; person: string | null;
}) {
  const item = (g: Group, f: Scene): DrawerItem => ({
    workspace, external_id: g.external_id, title: g.title, ref: f.ref, seconds: f.seconds,
    chapter: null, span: null, reading: null, quote: null, heard: [], seen: person ? [person] : [],
    faces, action: f.action,
  });
  return (
    <>
      {byEpisode(results).map((g) => (
        <section key={g.external_id} className="sc-group">
          <div className="sc-ghead">
            <h2 className="rs-gtitle">
              <Link href={`${ws(workspace)}/w/${encodeURIComponent(g.external_id)}`}>{g.title}</Link>
            </h2>
            <span className="sc-gmeta">
              {g.date && <span>{day(g.date)}</span>}
              <span>{g.frames.length} {g.frames.length === 1 ? "frame" : "frames"}</span>
            </span>
          </div>
          <ul className="sc-strip">
            {g.frames.map((f) => (
              <li key={f.ref} className="sc-cell">
                <Thumb item={item(g, f)} className="sc-thumb" />
                {/* a sibling of the thumb: the thumb is a button, and a link inside a button is not a link */}
                <Link className="sc-like" href={`${ws(workspace)}/scenes?${new URLSearchParams({ like: f.ref })}`}
                      aria-label={`More like the frame at ${f.at}`}>
                  More like this
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
