import type { Stat } from "@/lib/api";

type Row = { key: string; label: string; n: number; said?: number; of?: number };

function List({ title, rows, unit, name }:
               { title: string; rows: Row[]; unit: "count" | "share"; name: string }) {
  if (!rows.length) return null;
  const top = Math.max(...rows.map((r) => r.n)) || 1;
  return (
    <div className="pp-wordlist">
      <h3>{title}</h3>
      <ol>
        {rows.slice(0, 10).map((r) => (
          <li key={r.key}>
            <span className="w">{r.label}</span>
            <span className="bar" aria-hidden="true"><i style={{ inlineSize: `${Math.max(3, (r.n / top) * 100)}%` }} /></span>
            <span className="num faint" title={unit === "share"
              ? (r.said != null && r.of != null
                  ? `${name} said it ${r.said} of the ${r.of} times anyone did` : undefined)
              : `${name} said \u201c${r.label}\u201d ${Math.round(r.n).toLocaleString()} times`}>
              {unit === "count" ? `${Math.round(r.n).toLocaleString()}×` : `${Math.round(r.n * 100)}%`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Words({ most, theirs, name }: { most: Stat | null; theirs: Stat | null; name: string }) {
  const a = (most?.rows ?? []) as Row[];
  const b = (theirs?.rows ?? []) as Row[];
  if (!a.length && !b.length) return null;
  return (
    <div className="pp-words">
      <List title="Says most" rows={a} unit="count" name={name} />
      <List title="Says like nobody else" rows={b} unit="share" name={name} />
      {(most?.stale || theirs?.stale) && (
        <p className="hint">Counted as of {String((most ?? theirs)?.as_of ?? "").slice(0, 10)}; the archive has moved since.</p>
      )}
    </div>
  );
}
