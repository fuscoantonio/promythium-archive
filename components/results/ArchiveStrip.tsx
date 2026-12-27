"use client";

import { monthLabel, monthRange } from "@/lib/results";
import { useTip } from "./useTip";

/* Both bars count episodes on ONE scale, so the mark can never read as more than the archive. A dot
   above each hit month keeps a one-episode month visible against a thirty-episode one. */
export function ArchiveStrip({ archive, hits, note, action }: {
  archive: { m: string; n: number }[];
  hits: Record<string, number>;
  note: string;
  action?: { href: string; label: string };
}) {
  const [tip, setTip, strip] = useTip(`${archive.length}|${Object.keys(hits).join(",")}`);
  if (!archive.length) return null;
  const months = monthRange(archive[0].m, archive[archive.length - 1].m);
  const first = months[0].slice(0, 4), last = months[months.length - 1].slice(0, 4);
  const years = first === last ? first : `${first} → ${last}`;
  const have = Object.fromEntries(archive.map((a) => [a.m, a.n]));
  const maxN = Math.max(1, ...archive.map((a) => a.n));
  const W = 1140, H = 104, base = 82, bw = W / months.length;

  return (
    <div className="rs-strip" ref={strip} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
           aria-label="Episodes per month across the archive, with the months that hold a result marked">
        <line className="axis" x1="0" y1={base + 0.5} x2={W} y2={base + 0.5} />
        {months.map((k, i) => {
          const n = have[k] ?? 0, hn = hits[k] ?? 0, x = i * bw;
          const h = (n / maxN) * 68, hh = Math.max(2, (hn / maxN) * 68);
          const label = `${monthLabel(k)} · ${n} episode${n === 1 ? "" : "s"}${hn ? ` · ${hn} with a result` : ""}`;
          const show = (e: React.MouseEvent) => setTip({ x: e.clientX, y: e.clientY, text: label });
          return (
            <g key={k} onMouseMove={show}>
              {/* a hit-testable column, so a thin month is still hoverable */}
              <rect x={x} y={0} width={bw} height={base} fill="transparent" />
              {n > 0 && <rect className="bar" x={x + 0.8} y={base - h} width={Math.max(0.6, bw - 1.6)} height={h} />}
              {hn > 0 && (
                <>
                  <rect className="bar on" x={x + 0.8} y={base - hh} width={Math.max(0.6, bw - 1.6)} height={hh} />
                  <circle className="dot" cx={x + bw / 2} cy={base - h - 7} r={2.6} />
                </>
              )}
              {(k.endsWith("-01") || i === 0) && (
                <text className="yr" x={x + 2} y={H - 6}>{k.slice(0, 4)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="cap">
        <span>The whole archive, <b>{years}</b>, one bar per month.{Object.keys(hits).length > 0 && <> Highlighted: months with an episode in these results.</>}</span>
        <span>{note}{action && <> · <a className="rs-strip-go" href={action.href}>{action.label} →</a></>}</span>
      </div>
      {tip && (
        <div className="rs-tip" style={{ left: Math.min(tip.x + 12, (typeof window !== "undefined" ? window.innerWidth : 9999) - 260), top: tip.y - 44 }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}
