type Point = { year: string; value: number };

const W = 260;
const H = 64;
const GAP = 2;
const CAP = 4;

/* Rounded at the data end only: a rect with rx rounds the baseline too, detaching the bar from its axis. */
function bar(x: number, y: number, w: number, h: number) {
  // h/2, not h: clamping to the full height turns a short bar into a semicircle, which reads as a dot
  const r = Math.min(CAP, w / 2, h / 2);
  return `M${x} ${H} V${y + r} a${r} ${r} 0 0 1 ${r} ${-r} h${w - 2 * r}`
    + ` a${r} ${r} 0 0 1 ${r} ${r} V${H} Z`;
}

export function YearBars({ title, note, points, format }: {
  title: string;
  note?: string;
  points: Point[];
  format: (n: number) => string;
}) {
  const peak = Math.max(...points.map((p) => p.value), 1);
  const slot = W / points.length;
  const width = Math.max(2, slot - GAP);
  const last = points[points.length - 1];
  const top = points.reduce((a, b) => (b.value > a.value ? b : a), points[0]);

  return (
    <figure className="viz">
      <figcaption>
        <span className="viz-title">{title}</span>
        <span className="viz-now">{format(last.value)}<i> in {last.year}</i></span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 14}`} role="img"
           aria-label={`${title}. ${points.map((p) => `${p.year}: ${format(p.value)}`).join(". ")}`}>
        <line x1="0" y1={H} x2={W} y2={H} className="viz-axis" />
        {points.map((p, i) => {
          const h = (p.value / peak) * (H - 6);
          return (
            <path key={p.year} d={bar(i * slot, H - h, width, h)}
                  className={`viz-bar${p === top ? " peak" : ""}`}>
              <title>{`${p.year}: ${format(p.value)}`}</title>
            </path>
          );
        })}
        <text x="0" y={H + 12} className="viz-tick">{points[0].year}</text>
        <text x={W} y={H + 12} className="viz-tick end">{last.year}</text>
      </svg>
      {note && <p className="viz-note">{note}</p>}
    </figure>
  );
}
