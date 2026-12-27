"use client";

import type { MouseEvent, ReactNode } from "react";
import { useDrawer, type DrawerItem } from "@/components/results/Drawer";
import { fmt } from "@/lib/results";

/* Stays a real link to the moment page, so a new tab, a middle click and a page without JavaScript
   still work. */
export function RecapMoment({ href, workspace, externalId, title, point, faces, children }: {
  href: string; workspace: string; externalId: string; title: string;
  point: { t: number; ref: string; text: string; heard?: { name: string }[] };
  faces: Record<string, string>; children: ReactNode;
}) {
  const { open } = useDrawer();
  const item: DrawerItem = {
    workspace, external_id: externalId, title, ref: point.ref, seconds: point.t,
    chapter: null, span: null, reading: point.text, quote: null,
    heard: (point.heard ?? []).map((h) => h.name), seen: [], faces,
    action: { label: `Watch at ${fmt(point.t)}`, position: fmt(point.t), external: true, provider: "youtube",
              href: `https://youtu.be/${encodeURIComponent(externalId)}?t=${Math.floor(point.t)}` },
  };
  const onClick = (ev: MouseEvent<HTMLAnchorElement>) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    open(item);
  };
  return <a href={href} onClick={onClick}>{children}</a>;
}
