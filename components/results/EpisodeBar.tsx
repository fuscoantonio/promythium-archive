"use client";

import { fmt } from "@/lib/results";
import { useTip } from "./useTip";
import { actClass } from "@/lib/activities";

export function EpisodeBar({ extent, chapters, sections, lines, caps, acts = [] }: {
  extent: number;
  chapters: { t: number; title: string }[];
  sections: { id: string; start: number; end: number }[];
  lines: number[];
  caps: number[];
  acts?: { start: number; end: number; activities: string[] }[];
}) {
  // keyed on the marks drawn, so a bar re-rendered with new data drops a tip about the old
  const [tip, setTip, bar] = useTip(`${extent}|${chapters.length}|${sections.map((s) => s.id).join(",")}|${lines.length}|${caps.length}`);
  if (!extent) return null;
  const W = 1000, x = (t: number) => (t / extent) * W;
  const chapterAt = (t: number) => { let c: string | null = null; for (const ch of chapters) if (ch.t <= t) c = ch.title; return c; };
  const secAt = (t: number) => sections.find((s) => t >= s.start && t < s.end);
  const actAt = (t: number) => acts.find((a) => t >= a.start && t < a.end);
  // right under the chapters when there are no captions: an empty row between
  // them reads as a gap with no meaning
  const bandY = caps.length ? 35 : 26;
  const H = acts.length ? bandY + 6 : 34;

  return (
    <div className="rs-epbar" ref={bar} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" style={{ height: H }}
           onMouseMove={(e) => {
             const r = e.currentTarget.getBoundingClientRect();
             const t = ((e.clientX - r.left) / r.width) * extent;
             const c = chapterAt(t), s = secAt(t), a = actAt(t);
             setTip({ x: e.clientX, y: e.clientY, text: `${fmt(t)}${c ? ` · ${c}` : ""}${a ? ` · ${a.activities.join(", ")}` : ""}${s ? " · a segment that matched, click to open" : ""}` });
           }}>
        {chapters.map((c, i) => {
          const end = chapters[i + 1]?.t ?? extent;
          return <rect key={c.t} className={`ch${i % 2 ? " alt" : ""}`} x={x(c.t)} y={10} width={Math.max(0.5, x(end) - x(c.t))} height={14} />;
        })}
        {!chapters.length && <rect className="ch" x={0} y={10} width={W} height={14} />}
        {sections.map((s) => (
          <rect key={s.id} className="sec" x={x(s.start)} y={10} width={Math.max(2, x(s.end) - x(s.start))} height={14}
                onClick={() => {
                  const el = document.getElementById(`hit-${s.id}`);
                  if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("rs-flash"); setTimeout(() => el.classList.remove("rs-flash"), 1400); }
                }} />
        ))}
        {lines.map((t, i) => <rect key={`l${i}`} className="line" x={x(t)} y={1} width={2.5} height={7} />)}
        {caps.map((t, i) => <rect key={`c${i}`} className="cap" x={x(t)} y={27} width={2.5} height={6} />)}
        {acts.map((a) => (
          <rect key={`a${a.start}`} className={`a ${actClass(a.activities[0] ?? "")}`} x={x(a.start)} y={bandY}
                width={Math.max(1, x(a.end) - x(a.start) - 1)} height={6} />
        ))}
      </svg>
      <div className="lab">
        <span>0:00</span>
        <span>{chapters.length ? `${chapters.length} chapters` : ""}</span>
        <span>{fmt(extent)}</span>
      </div>
      {tip && <div className="rs-tip" style={{ left: tip.x + 12, top: tip.y - 44 }}>{tip.text}</div>}
    </div>
  );
}
