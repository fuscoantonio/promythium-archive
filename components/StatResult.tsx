import { stat, type Stat, type StatRow } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { SeriesChart } from "./SeriesChart";
import { StatChart, fmtUnit } from "./StatChart";
import type { Faces } from "./results/Avatars";

export function facts(out: Stat): string[] {
  const rows = out.rows;
  if (!rows.length) return [];
  const u = out.unit;
  const total = out.total || rows.reduce((a, r) => a + r.n, 0);
  const peak = rows.reduce((a, b) => (b.n > a.n ? b : a), rows[0]);
  const got: string[] = [];
  const share = (n: number) => `${((n / total) * 100).toFixed(n / total < 0.1 ? 1 : 0)}%`;
  if (out.dims.by === "year" && !out.series) {
    got.push(`Most in ${peak.label}: ${fmtUnit(peak.n, u)}, ${share(peak.n)} of the total.`);
    const first = rows[0], last = rows[rows.length - 1];
    if (rows.length > 2 && first.n > 0 && last !== first) {
      const ratio = last.n / first.n;
      got.push(ratio >= 1.5 ? `${last.label} runs ${ratio.toFixed(ratio < 3 ? 1 : 0)}× ${first.label}.`
        : ratio <= 0.67 ? `${last.label} is down to ${share(last.n)} of the total, from ${share(first.n)} in ${first.label}.`
        : `${first.label} and ${last.label} are close: ${fmtUnit(first.n, u)} against ${fmtUnit(last.n, u)}.`);
    }
  } else if (!out.series) {
    got.push(`${peak.label} leads with ${fmtUnit(peak.n, u)}, ${share(peak.n)} of the total.`);
    if (rows.length >= 3) {
      const top3 = rows.slice(0, 3).reduce((a, r) => a + r.n, 0);
      got.push(`The top three hold ${share(top3)}.`);
    }
    if (rows.length >= 2 && rows[1].n > 0) {
      const gap = rows[0].n / rows[1].n;
      if (gap >= 1.5) got.push(`${gap.toFixed(gap < 3 ? 1 : 0)}× the runner-up, ${rows[1].label}.`);
    }
  } else {
    const lead = out.series[0];
    got.push(`${lead.label} carries ${share(lead.n)} across every ${out.dims.by}; the biggest cell is ${peak.label} · ${peak.series_label} at ${fmtUnit(peak.n, u)}.`);
  }
  return got;
}

export async function StatResult({ workspace, spec }: {
  workspace: string; spec: Record<string, string>;
}) {
  let out: Stat;
  try {
    out = await stat(workspace, spec);
  } catch (e) {
    /* the server names the part of the spec it refused, which the visitor
       can act on */
    const why = e instanceof Error ? e.message : "that stat could not be built";
    return <p className="hint st-refused">{why}</p>;
  }
  if (!out.rows.length) {
    return <p className="hint st-refused">Nothing matches that. Try a different word.</p>;
  }
  const faces: Faces = (out.dims.by === "person" || out.spec.by === "speaker") ? await faceMap(workspace) : {};
  const said = facts(out);
  return (
    <section className="st-answer">
      <div className="st-headline">
        <b>{fmtUnit(out.total, out.unit)}</b>
        <span>{out.label}</span>
      </div>
      {said.length > 0 && <p className="st-facts">{said.join(" ")}</p>}
      {out.series?.length ? (
        <SeriesChart rows={out.rows} series={out.series}
                     shape={out.spec.shape} fmt={(n) => fmtUnit(n, out.unit)}
                     axisName={out.dims.by}
                     seriesName={out.dims.split ?? ""} />
      ) : (
        <StatChart rows={out.rows as StatRow[]} unit={out.unit} by={out.spec.by}
                   shape={out.spec.shape} total={out.total} workspace={workspace} faces={faces} />
      )}
    </section>
  );
}
