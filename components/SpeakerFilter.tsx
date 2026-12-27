import { Suspense } from "react";
import { speakers } from "@/lib/api";
import { SpeakerChips } from "./SpeakerChips";

/* Fetches its own data, so the page streams instead of blocking results on
   the filter. */
async function Chips({ workspace, active }: {
  workspace: string; active: string;
}) {
  const chips = await speakers(workspace).catch(() => []);
  return <SpeakerChips workspace={workspace} chips={chips} active={active} />;
}

export function SpeakerFilter({ workspace, active }: {
  workspace: string; active: string;
}) {
  return (
    <Suspense fallback={<div className="filters" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} className="skeleton" style={{ display: "inline-block", height: 28, width: 84, margin: "0 6px 0 0", borderRadius: 14 }} />)}</div>}>
      <Chips workspace={workspace} active={active} />
    </Suspense>
  );
}
