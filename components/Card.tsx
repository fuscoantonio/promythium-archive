import Link from "next/link";
import type { Line, Moment } from "@/lib/api";
import { Player } from "./Player";
import { CopyLink } from "./CopyLink";
import { ws } from "@/lib/href";

export function turns(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    /* A run nobody has attributed is one voice too: the model emits a segment per breath, so requiring
       a name to merge shredded unattributed speech into a row per breath. */
    const same = prev && prev.who === line.who
      && (prev.who !== null || prev.who_verified === line.who_verified);
    if (same) {
      prev.text += ` ${line.text}`;
      prev.anchor = prev.anchor || line.anchor;
      prev.until = line.t;
    } else out.push({ ...line });
  }
  return out;
}

const escapeRx = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* Under `similar` nothing is marked: the hit can share no words at all. Under `exact` the phrase is
   one unit, so its words are not marked separately. */
function Marked({ text, query, mode }: { text: string; query?: string; mode?: string }) {
  if (!query || mode === "similar" || !mode) return <>{text}</>;
  const pattern =
    mode === "exact"
      ? escapeRx(query.trim())
      : (query.toLowerCase().match(/[\p{L}\p{N}']{3,}/gu) ?? []).map(escapeRx).join("|");
  if (!pattern) return <>{text}</>;
  const rx = new RegExp(`(${mode === "exact" ? pattern : `\\b(?:${pattern})\\b`})`, "gi");
  return (
    <>
      {text.split(rx).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}

export function Card({ workspace, moment, query, mode, showScore = true }: {
  workspace: string; moment: Moment; query?: string; mode?: string; showScore?: boolean;
}) {
  return (
    <article className="card">
      <div className="card-head">
        {moment.chapter && <span className="chapter">{moment.chapter}</span>}
        <Link prefetch={false} className="ep" href={`${ws(workspace)}/w/${encodeURIComponent(moment.external_id)}`}>
          {moment.title}
        </Link>
        <span className="date">{(moment.date ?? "").slice(0, 10)}</span>
        {showScore && moment.score !== undefined && (
          <span className="score">{moment.score.toFixed(3)}</span>
        )}
      </div>
      <div className="transcript">
        {turns(moment.lines).map((t, i) => (
          <div key={i} className={`turn${t.anchor ? " match" : ""}`}>
            {t.action ? (
              <a className="tc" href={t.action.href}
                 target={t.action.external ? "_blank" : undefined}
                 rel={t.action.external ? "noopener" : undefined}>{t.at}</a>
            ) : (
              <span className="tc">{t.at}</span>
            )}
            {t.who ? (
              <span className={`who${t.who_verified === false ? " guessed" : ""}`}
                    title={t.who_verified === false
                      ? "Matched by voice. No one has confirmed it."
                      : undefined}>
                {t.who}
                {t.who_verified === false && <span className="unsure">?</span>}
              </span>
            ) : (
              <span className="who unknown">unattributed</span>
            )}
            <div className="said"><Marked text={t.text} query={query} mode={mode} /></div>
          </div>
        ))}
      </div>
      <div className="card-foot">
        <Link prefetch={false} className="ref" href={`${ws(workspace)}/m/${encodeURIComponent(moment.ref)}`}
              title="A permanent address for this moment">
          {moment.ref}
        </Link>
        <CopyLink path={`${ws(workspace)}/m/${encodeURIComponent(moment.ref)}`} />
        <Player action={moment.action} />
      </div>
    </article>
  );
}
