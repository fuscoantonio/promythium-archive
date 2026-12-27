import { actClass } from "@/lib/activities";

export function Activities({ labels }: { labels?: string[] | null }) {
  if (!labels || !labels.length) return null;
  return (
    <span className="acts-l">
      {labels.map((l) => <span key={l} className={`act ${actClass(l)}`}>{l}</span>)}
    </span>
  );
}
