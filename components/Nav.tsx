"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Progress } from "./Progress";
import { ws, home } from "@/lib/href";
import { shouldRun } from "@/lib/once";

/* Derived, not a hand-written table: a table drifts the moment the api renames
   a section. */
const pathFor = (id: string) => (id === "search" ? "" : id);

/* A detail route belongs to the section it came from. */
const SECTION_OF: Record<string, string> = { w: "browse", p: "people", m: "search" };

/* The api advertises these as sections; the site folds them into one search page. */
const FOLDED = new Set(["happened", "onscreen"]);
const LABEL: Record<string, string> = { search: "Search" };
/* Not prefetched: the nav is in every viewport, so a prefetch rendered these
   slow pages for every visitor. */
const COSTLY_TAB = new Set(["stats", "scenes"]);
const ORDER = ["search", "browse", "people", "recap", "thread", "lore", "scenes", "stats"];
const rank = (id: string) => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };
/* Sections the site composes itself, not capabilities the api advertises. */
const SITE_SECTIONS: { id: string; label: string; count?: number; needs?: "readings" | "lore" }[] = [
  { id: "recap", label: "Recap", needs: "readings" },
  { id: "thread", label: "Threads" },
  { id: "lore", label: "Lore", needs: "lore" },
];

export function Nav({ workspace, sections, has }: {
  workspace: string;
  has: { readings: boolean; lore: boolean };
  sections: { id: string; label: string; count?: number }[];
}) {
  const pathname = usePathname();
  const here = (ws(workspace) ? pathname.replace(ws(workspace), "") : pathname).replace(/^\//, "").split("/")[0];

  /* usePathname only moves once the next page has rendered, so the click marks
     its own target in the meantime. */
  const [going, setGoing] = useState<string | null>(null);
  useEffect(() => setGoing(null), [pathname]);
  /* If the navigation never arrives nothing else clears `going`, so it frees
     itself after the longest a section can take (the read timeout). */
  useEffect(() => {
    if (going === null) return;
    const t = setTimeout(() => setGoing(null), 25_000);
    return () => clearTimeout(t);
  }, [going]);
  const active = going ?? SECTION_OF[here] ?? here;

  return (
    <>
    <nav className="wrap nav" aria-label="Sections">
      {[...sections.filter((s) => !FOLDED.has(s.id)), ...SITE_SECTIONS.filter((s) => !s.needs || has[s.needs])].sort((a, b) => rank(a.id) - rank(b.id)).map((s) => {
        const target = pathFor(s.id);
        const href = target ? `${ws(workspace)}/${target}` : home(workspace);
        /* Compared on the href, not `target === here`, since a detail route
           maps to its section. A different tab still goes through while one is
           pending, so a slow page can always be left. */
        const live = shouldRun(href, pathname, going === target);
        return (
          <Link key={s.id} href={href} prefetch={COSTLY_TAB.has(s.id) ? false : undefined}
                aria-disabled={live ? undefined : true}
                onClick={(e) => {
                  if (!live) { e.preventDefault(); return; }
                  setGoing(target);
                }}
                aria-current={target === active ? "page" : undefined}>
            {LABEL[s.id] ?? s.label}
          </Link>
        );
      })}
    </nav>
    <Progress busy={going !== null} />
    </>
  );
}
