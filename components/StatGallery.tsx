import Link from "next/link";
import { Suspense } from "react";
import { stat, type Stat } from "@/lib/api";
import { StatChart, fmtUnit } from "./StatChart";
import { ws } from "@/lib/href";
import { STARTER_WORDS } from "@/lib/site";

/* Written in the builder's own language, so anything here is something a visitor could have built. */
type Q = { title: string; spec: Record<string, string> };

const where = (word: string) => JSON.stringify({ field: "what", op: "is", value: word });

export function questions(): Q[] {
  return [
    { title: "Who talks the most", spec: { metric: "speech", by: "speaker", shape: "leaderboard", limit: "8" } },
    { title: "Who turns up the most", spec: { metric: "recordings", by: "speaker", shape: "leaderboard", limit: "8" } },
    { title: "Hours of talk, by year", spec: { metric: "speech", by: "year", shape: "line" } },
    { title: "Episodes per year", spec: { metric: "recordings", by: "year", shape: "bar" } },
    ...STARTER_WORDS.slice(0, 3).map((w, i): Q => i % 2
      ? { title: `Who says “${w}”`, spec: { metric: "term", by: "speaker", shape: "leaderboard", limit: "8", where: where(w) } }
      : { title: `“${w}” over the years`, spec: { metric: "term", by: "year", shape: "bar", where: where(w) } }),
    { title: "Most words in one episode", spec: { metric: "turns", by: "content", shape: "leaderboard", limit: "8" } },
  ];
}

async function Card({ workspace, q }: { workspace: string; q: Q }) {
  let out: Stat | null = null;
  try { out = await stat(workspace, q.spec); } catch { out = null; }
  const href = `${ws(workspace)}/stats?${new URLSearchParams(q.spec)}`;
  const peak = out?.rows.length ? out.rows.reduce((a, b) => (b.n > a.n ? b : a), out.rows[0]) : null;
  return (
    <li>
      <Link className="st-card" href={href} prefetch={false}>
        <span className="st-card-title">{q.title}</span>
        {out && peak ? (
          <>
            <span className="st-card-peak">
              <b>{peak.label}</b> {fmtUnit(peak.n, out.unit)}
            </span>
            <span className="st-card-viz">
              <StatChart rows={out.rows} unit={out.unit} by={out.spec.by} shape={out.spec.shape}
                         total={out.total} workspace={workspace} faces={{}} compact />
            </span>
          </>
        ) : (
          <span className="st-card-peak"><i>{out ? "nothing yet" : "not answering"}</i></span>
        )}
      </Link>
    </li>
  );
}

export function CardSkeleton({ title }: { title?: string }) {
  return (
    <li aria-hidden="true">
      <div className="st-card st-card-wait">
        {title ? <span className="st-card-title">{title}</span> : <span className="skeleton st-sk-title" />}
        <span className="skeleton st-sk-peak" />
        <span className="skeleton st-sk-viz" />
      </div>
    </li>
  );
}

export function StatGallery({ workspace }: { workspace: string }) {
  return (
    <ul className="st-gallery">
      {questions().map((q) => (
        <Suspense key={q.title} fallback={<CardSkeleton title={q.title} />}>
          <Card workspace={workspace} q={q} />
        </Suspense>
      ))}
    </ul>
  );
}
