"use client";

import { useEffect, useRef, useState } from "react";
import type { ContentDetail } from "@/lib/api";
import { EpisodeBar } from "./EpisodeBar";
import { barHasContent } from "@/lib/results";
import { Avatars } from "./Avatars";

/* Fetched when the group scrolls into view: `/content/{id}` costs seconds, and a results page can hold forty episodes. */
export function LazyDetail({ workspace, externalId, sections, lines, caps, faces }: {
  workspace: string;
  externalId: string;
  sections: { id: string; start: number; end: number }[];
  lines: number[];
  caps: number[];
  faces: Record<string, string>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<ContentDetail | null | "failed">(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const load = () => {
      fetch(`/api/proxy/${workspace}/content/${encodeURIComponent(externalId)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: ContentDetail) => { if (live) setDetail(d); })
        .catch(() => { if (live) setDetail("failed"); });
    };
    if (!("IntersectionObserver" in window)) { load(); return () => { live = false; }; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: "400px 0px" });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [workspace, externalId]);

  if (detail === "failed") return <div ref={box} />;
  if (!detail) return <div ref={box} className="rs-epbar rs-epbar-wait" aria-hidden="true"><div className="skeleton" style={{ height: 34, marginBottom: 0 }} /></div>;

  const extent = detail.extent ?? 0;
  const speakers = detail.speakers.slice(0, 6);
  return (
    <div ref={box} className="rs-detail">
      {speakers.length > 0 && (
        <div className="rs-gcast">
          <Avatars names={speakers.map((s) => s.name)} faces={faces} workspace={workspace} />
          <span className="who">{speakers.map((s) => `${s.name} ${Math.round(s.minutes)}m`).join(" · ")}</span>
        </div>
      )}
      {barHasContent({ extent, chapters: detail.chapters, sections, lines, caps, acts: detail.activities }) && (
        <EpisodeBar
          extent={extent}
          chapters={detail.chapters.map((c) => ({ t: c.start_pos, title: c.title }))}
          sections={sections}
          lines={lines}
          caps={caps}
          acts={detail.activities}
        />
      )}
    </div>
  );
}
