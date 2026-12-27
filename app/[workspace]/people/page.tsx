import Link from "next/link";
import { rankBy, onScreenSilentIn, heardOffScreenIn } from "@/lib/channels";
import { capabilities, notables, people } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { day, nounFor } from "@/lib/results";
import { num } from "@/lib/format";
import { ws } from "@/lib/href";
import { Face, type Faces } from "@/components/results/Avatars";

export const metadata = { title: "People" };

const SORTS: [string, string][] = [["heard", "Most heard"], ["seen", "Most on camera"], ["episodes", "Most episodes"], ["name", "A–Z"]];
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default async function PeoplePage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const q = (sp.q ?? "").trim().toLowerCase();
  const sort = SORTS.some(([id]) => id === sp.sort) ? (sp.sort as string) : "heard";
  const all = sp.all === "1";
  const [caps, rows, faces, notes] = await Promise.all([
    capabilities(workspace), people(workspace), faceMap(workspace),
    notables(workspace).catch(() => null),
  ]);
  const noun = caps.nouns.many;

  const regulars = rows.filter((p) => p.in_gallery);
  let shown = (all ? rows : regulars).filter((p) => !q || p.name.toLowerCase().includes(q));
  shown = [...shown].sort((a, b) =>
    sort === "seen" ? b.seen_hours - a.seen_hours
    : sort === "episodes" ? Math.max(b.content_count, b.seen_content_count) - Math.max(a.content_count, a.seen_content_count)
    : sort === "name" ? a.name.localeCompare(b.name)
    : b.hours - a.hours);
  const peak = Math.max(1, ...shown.map((p) => Math.max(p.hours, p.seen_hours)));
  const href = (over: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q ?? "", sort, all: all ? "1" : "", ...over })) {
      if (v && !(k === "sort" && v === "heard")) p.set(k, v);
    }
    const s = p.toString();
    return `${ws(workspace)}/people${s ? `?${s}` : ""}`;
  };

  const seenSilent = rankBy(notes?.presence, onScreenSilentIn, 4);
  const heardUnseen = rankBy(notes?.presence, heardOffScreenIn, 4);
  const newest = (notes?.newest ?? []).slice(0, 4);
  const pairs = (notes?.pairs ?? []).slice(0, 4);

  return (
    <>
      {notes && (
        <div className="pl-facts">
          {pairs.length > 0 && (
            <div className="ld-fact">
              <span className="k">Most often together</span>
              {pairs.map((x) => (
                <span key={`${x.one}-${x.two}`} className="ld-pair">
                  <Face name={x.one} faces={faces} workspace={workspace} /><Face name={x.two} faces={faces} workspace={workspace} />
                  <b><span>{x.one}</span> &amp; <span>{x.two}</span></b> <i>{x.content_count} {nounFor(x.content_count, noun)}</i>
                </span>
              ))}
            </div>
          )}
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
          {newest.length > 0 && (
            <div className="ld-fact">
              <span className="k">Newest names</span>
              {newest.map((x) => (
                <Link prefetch={false} key={x.name} href={`${ws(workspace)}/p/${encodeURIComponent(x.name)}`}>
                  <Face name={x.name} faces={faces} workspace={workspace} link={false} /> <b>{x.name}</b> <i>since {day(x.first_published)}</i>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      <h1 className="sr-only">People</h1>
      <div className="sorts pl-bar" role="group" aria-label="Sort">
        <span className="label">Sort</span>
        {SORTS.map(([id, label]) => (
          <Link prefetch={false} key={id} className="chip" href={href({ sort: id })} aria-current={(id === sort) ? "true" : undefined}>{label}</Link>
        ))}
        <span className="label pl-gap">Show</span>
        <Link prefetch={false} className="chip" href={href({ all: "" })} aria-current={(!all) ? "true" : undefined}>Regulars <span className="hrs">{num(regulars.length)}</span></Link>
        <Link prefetch={false} className="chip" href={href({ all: "1" })} aria-current={(all) ? "true" : undefined}>Everyone <span className="hrs">{num(rows.length)}</span></Link>
        <form className="br-find" action={`${ws(workspace)}/people`} method="get">
          {sort !== "heard" && <input type="hidden" name="sort" value={sort} />}
          {all && <input type="hidden" name="all" value="1" />}
          <input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Find a name" aria-label="Find a name" />
        </form>
      </div>
      <div className="resultcount"><b>{num(shown.length)}</b> people{q && <> named like “{sp.q}”</>}</div>

      <ul className="pl-grid">
        {shown.map((p) => (
          <li key={p.name}>
            <Link prefetch={false} href={`${ws(workspace)}/p/${encodeURIComponent(p.name)}`} className="pl-tile">
              {faces[p.name]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img className="pl-face" src={faces[p.name]} alt="" loading="lazy" />
                : <span className="pl-face init">{initials(p.name)}</span>}
              <span className="pl-name">{p.name}</span>
              <span className="pl-nums">
                {/* "0h heard" and "never heard" are different claims */}
                {p.heard === false
                  ? <em className="pl-silent">never heard</em>
                  : <><b>{p.hours}</b>h heard</>}
                {p.seen_hours > 0 && <> · <b>{p.seen_hours}</b>h seen</>}
              </span>
              <span className="pl-eps">{p.content_count || p.seen_content_count} {nounFor(p.content_count || p.seen_content_count, noun)}</span>
              <span className="pl-bars" aria-hidden="true">
                {/* square root, not linear: next to the most heard a linear bar makes everyone else a sliver */}
                <i className="h" style={{ width: `${Math.round(100 * Math.sqrt(p.hours / peak))}%` }} />
                <i className="s" style={{ width: `${Math.round(100 * Math.sqrt(p.seen_hours / peak))}%` }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <div className="empty"><h2>Nobody by that name.</h2><p>Try fewer letters, or switch to Everyone.</p></div>}
      {!all && !q && (
        <p className="rs-endnote"><Link prefetch={false} className="rs-btn ghost" href={href({ all: "1" })}>Everyone the archive has named, {num(rows.length)} →</Link></p>
      )}
    </>
  );
}
