"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { home } from "@/lib/href";

export function SpeakerChips({ workspace, chips, active }: {
  workspace: string; chips: { name: string; hours: number }[]; active: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  if (!chips.length) return null;
  const pick = (name: string) => {
    const next = new URLSearchParams(params.toString());
    if (name === active) next.delete("speaker");
    else next.set("speaker", name);
    router.push(`${home(workspace)}?${next}`);
  };
  return (
    <div className="filters">
      <span className="label">Said by</span>
      {chips.slice(0, 24).map((p) => (
        <button key={p.name} className="chip" type="button"
                aria-pressed={p.name === active} onClick={() => pick(p.name)}>
          {p.name} <span className="hrs">{p.hours}h</span>
        </button>
      ))}
    </div>
  );
}
