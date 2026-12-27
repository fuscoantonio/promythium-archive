import Link from "next/link";
import { initials } from "@/lib/results";
import { ws } from "@/lib/href";

export type Faces = Record<string, string>;   // name -> one crop URL

export function Face({ name, faces, workspace, cls = "sm", link = true }: {
  name: string; faces: Faces; workspace: string; cls?: string; link?: boolean;
}) {
  const pic = faces[name]
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className={`rs-face ${cls}`} src={faces[name]} alt="" />
    : <span className={`rs-face ${cls} init`}>{initials(name)}</span>;
  // Inside a row that is already a link to the same person the face is not a second link: an anchor inside an
  // anchor is invalid HTML, and the browser splits them.
  if (!link) return <span className="rs-face-wrap">{pic}</span>;
  return (
    <Link prefetch={false} className="rs-face-link" href={`${ws(workspace)}/p/${encodeURIComponent(name)}`}
          data-name={name} aria-label={name}>
      {pic}
    </Link>
  );
}

export function Avatars({ names, faces, workspace, cls = "" }: {
  names: string[]; faces: Faces; workspace: string; cls?: string;
}) {
  if (!names.length) return null;
  return (
    <span className={`rs-stack ${cls}`}>
      {names.slice(0, 6).map((n) => <Face key={n} name={n} faces={faces} workspace={workspace} />)}
      {names.length > 6 && (
        <span className="rs-face-link" data-name={names.slice(6).join(", ")}>
          <span className="rs-face sm init">+{names.length - 6}</span>
        </span>
      )}
    </span>
  );
}
