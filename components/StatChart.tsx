import Link from "next/link";
import type { StatRow } from "@/lib/api";
import { Face, type Faces } from "./results/Avatars";
import { ws } from "@/lib/href";

const W = 600;

export const fmtUnit = (n: number, unit: string) =>
  unit === "h" ? `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString("en-GB")}h`
  : unit === "%" ? `${n.toFixed(n < 10 ? 1 : 0)}%`
  : Math.round(n).toLocaleString("en-GB");

export function Bars({ rows, unit, compact = false }: {
  rows: StatRow[]; unit: string; compact?: boolean;
}) {
  const H = compact ? 110 : 180;
  const pad = compact ? 0 : 16;
  const peak = Math.max(1, ...rows.map((r) => r.n));
  const top = rows.reduce((a, b) => (b.n > a.n ? b : a), rows[0]);
  const slot = W / rows.length;
  const gap = Math.min(10, slot * 0.18);
  const bw = Math.max(2, slot - gap);
  const every = compact ? rows.length : Math.ceil(rows.length / 12);
  return (
    <svg className={`st-svg${compact ? " compact" : ""}`} viewBox={`0 0 ${W} ${H + pad + (compact ? 26 : 18)}`} role="img"
         aria-label={rows.map((r) => `${r.label}: ${fmtUnit(r.n, unit)}`).join(". ")}>
      {!compact && [0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={0} x2={W} y1={pad + H - f * H} y2={pad + H - f * H} className="st-grid" />
      ))}
      {rows.map((r, i) => {
        const h = Math.max(r.n > 0 ? 1.5 : 0, (r.n / peak) * H);
        const x = i * slot + gap / 2;
        const y = pad + H - h;
        return (
          <g key={r.key} className={r === top ? "st-bar peak" : "st-bar"}>
            <rect x={x} y={y} width={bw} height={h} rx={Math.min(3, bw / 2)} />
            {!compact && (r === top || slot > 40) && (
              <text x={x + bw / 2} y={y - 5} className="st-val">{fmtUnit(r.n, unit)}</text>
            )}
            <title>{`${r.label}: ${fmtUnit(r.n, unit)}`}</title>
          </g>
        );
      })}
      <line x1={0} x2={W} y1={pad + H} y2={pad + H} className="st-axis" />
      {rows.map((r, i) => (
        (i % every === 0 || i === rows.length - 1) && (
          <text key={r.key} x={compact ? (i === 0 ? 0 : i === rows.length - 1 ? W : i * slot + slot / 2) : i * slot + slot / 2}
                y={pad + H + (compact ? 22 : 14)}
                className={`st-tick${compact && i === 0 ? " start" : compact && i === rows.length - 1 ? " end" : ""}`}>{r.label}</text>
        )
      ))}
    </svg>
  );
}

export function Line({ rows, unit, compact = false }: {
  rows: StatRow[]; unit: string; compact?: boolean;
}) {
  const H = compact ? 110 : 180;
  const pad = compact ? 6 : 18;
  const peak = Math.max(1, ...rows.map((r) => r.n));
  const top = rows.reduce((a, b) => (b.n > a.n ? b : a), rows[0]);
  const step = rows.length > 1 ? W / (rows.length - 1) : 0;
  const pt = (r: StatRow, i: number) => [i * step, pad + H - (r.n / peak) * H] as const;
  const pts = rows.map(pt);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${path} L${W} ${pad + H} L0 ${pad + H} Z`;
  const every = compact ? rows.length : Math.ceil(rows.length / 12);
  return (
    <svg className={`st-svg${compact ? " compact" : ""}`} viewBox={`-6 0 ${W + 12} ${H + pad + (compact ? 26 : 18)}`} role="img"
         aria-label={rows.map((r) => `${r.label}: ${fmtUnit(r.n, unit)}`).join(". ")}>
      {!compact && [0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={0} x2={W} y1={pad + H - f * H} y2={pad + H - f * H} className="st-grid" />
      ))}
      <path d={area} className="st-area" />
      <path d={path} className="st-line" />
      {rows.map((r, i) => {
        const [x, y] = pts[i];
        return (
          <g key={r.key} className={r === top ? "st-dot peak" : "st-dot"}>
            <circle cx={x} cy={y} r={compact ? 2.5 : 4} />
            {!compact && (r === top || i === rows.length - 1) && (
              <text x={x} y={y - 9} className={`st-val${i === rows.length - 1 && r !== top ? " end" : ""}`}>{fmtUnit(r.n, unit)}</text>
            )}
            <title>{`${r.label}: ${fmtUnit(r.n, unit)}`}</title>
          </g>
        );
      })}
      <line x1={0} x2={W} y1={pad + H} y2={pad + H} className="st-axis" />
      {rows.map((r, i) => (
        (i % every === 0 || i === rows.length - 1) && (
          <text key={r.key} x={pts[i][0]} y={pad + H + (compact ? 22 : 14)}
                className={`st-tick${i === rows.length - 1 ? " end" : i === 0 ? " start" : ""}`}>{r.label}</text>
        )
      ))}
    </svg>
  );
}

export function Board({ rows, unit, by, total, workspace, faces, compact = false }: {
  rows: StatRow[]; unit: string; by: string; total: number;
  workspace: string; faces: Faces; compact?: boolean;
}) {
  const shown = compact ? rows.slice(0, 5) : rows;
  const peak = Math.max(1, ...rows.map((r) => r.n));
  const label = (r: StatRow) =>
    compact ? <span>{r.label}</span>
    : by === "speaker"
      ? <Link prefetch={false} href={`${ws(workspace)}/p/${encodeURIComponent(r.label)}`}>{r.label}</Link>
      : by === "content"
        ? <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(r.key)}`}>{r.label}</Link>
        : <span>{r.label}</span>;
  return (
    <ol className={`st-board${compact ? " compact" : ""}`}>
      {shown.map((r, i) => (
        <li key={r.key}>
          <span className="st-rank">{i + 1}</span>
          {by === "speaker" && !compact && <Face name={r.label} faces={faces} workspace={workspace} />}
          <span className="st-who">{label(r)}</span>
          <span className="st-meter" aria-hidden="true">
            <span style={{ width: `${Math.max(1.5, (r.n / peak) * 100)}%` }} />
          </span>
          <b>{fmtUnit(r.n, unit)}</b>
          {!compact && total > 0 && <i>{((r.n / total) * 100).toFixed(r.n / total < 0.1 ? 1 : 0)}%</i>}
        </li>
      ))}
    </ol>
  );
}

export function StatChart({ rows, unit, by, shape, total, workspace, faces, compact = false }: {
  rows: StatRow[]; unit: string; by: string; shape: string; total: number;
  workspace: string; faces: Faces; compact?: boolean;
}) {
  if (!rows.length) return null;
  if (by === "year") {
    return shape === "line"
      ? <Line rows={rows} unit={unit} compact={compact} />
      : <Bars rows={rows} unit={unit} compact={compact} />;
  }
  if (shape === "bar" && !compact) {
    return <Bars rows={rows} unit={unit} />;
  }
  return <Board rows={rows} unit={unit} by={by} total={total} workspace={workspace} faces={faces} compact={compact} />;
}
