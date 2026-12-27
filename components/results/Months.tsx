import { contentMonths } from "@/lib/api";
import { ArchiveStrip } from "./ArchiveStrip";

/* Behind its own Suspense boundary: the month counts page through the whole content list, and nothing
   else on the page needs them. */
export async function Months({ workspace, hits, episodes, years, caption, action }: {
  workspace: string;
  hits: Record<string, number>;
  episodes: number;
  years: string;
  caption?: string;
  action?: { href: string; label: string };
}) {
  const archive = await contentMonths(workspace).catch(() => []);
  if (!archive.length) return null;
  const total = archive.reduce((a, b) => a + b.n, 0);
  return (
    <ArchiveStrip archive={archive} hits={hits} action={action}
                  note={caption ?? `${episodes} of ${total} episodes${years ? ` · ${years}` : ""}`} />
  );
}
