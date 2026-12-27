import Link from "next/link";
import type { LoreMatch } from "@/lib/api";
import { kindColour } from "@/lib/brain";
import { day } from "@/lib/results";
import { ws } from "@/lib/href";

/* "First" is the first appearance in the archive, not the origin: episodes were deleted and cut. */
export function LoreCard({ workspace, hit }: { workspace: string; hit: LoreMatch }) {
  const span = hit.first && hit.last && hit.first.slice(0, 7) !== hit.last.slice(0, 7)
    ? <> between <b>{day(hit.first)}</b> and <b>{day(hit.last)}</b></>
    : hit.first ? <> on <b>{day(hit.first)}</b></> : null;
  return (
    <aside className="rs-lore" style={{ ["--kc" as string]: kindColour(hit, 1, 52) }} aria-label={`About ${hit.name}`}>
      <span className="rs-lore-kind">{hit.kind_label || hit.kind}</span>
      <Link className="rs-lore-name" href={`${ws(workspace)}/lore/${encodeURIComponent(hit.slug)}`}>{hit.name}</Link>
      {hit.summary && <p className="rs-lore-sum">{hit.summary}</p>}
      {hit.episodes > 0 && (
        <p className="rs-lore-when">
          Comes up in <b>{`${hit.episodes} episode${hit.episodes === 1 ? "" : "s"}`}</b>{span}.
        </p>
      )}
      <Link className="rs-lore-more" href={`${ws(workspace)}/lore/${encodeURIComponent(hit.slug)}`}>Everything about it →</Link>
    </aside>
  );
}
