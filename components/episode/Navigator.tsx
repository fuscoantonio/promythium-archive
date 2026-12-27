"use client";

import { useEffect, useRef, useState } from "react";
import type { ContentHit, Lane } from "@/lib/api";
import { fmt } from "@/lib/results";

export function Navigator({
  extent, chapters, heard, q, setQ, who, setWho, hits, found, cursor, step, at,
  chapterAt, sections, sectionMatches, target,
}: {
  extent: number;
  chapters: { start_pos: number; title: string }[];
  heard: Lane[];
  q: string;
  setQ: (v: string) => void;
  who: string[];
  setWho: (v: string[]) => void;
  hits: ContentHit[];
  /** occurrences, not lines: a line can say the word twice */
  found: number;
  cursor: number | null;
  step: (by: number) => void;
  at: number;
  chapterAt: (t: number) => string | null;
  sections: number;
  sectionMatches: number;
  /** `start` puts it at the top of the viewport, for a chapter; everything else is centred. */
  target: (t: number, at?: "center" | "start") => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** seconds under the pointer on the strip, or null when it is not over it */
  const [hover, setHover] = useState<number | null>(null);
  const lanes = heard.filter((l) => who.includes(l.name));
  const steps = found ? "occurrence" : lanes.length ? "turn" : "chapter";
  const label = who.length === 0 ? "Anyone speaking"
    : who.length === 1 ? who[0]
    : `${who[0]} +${who.length - 1}`;
  const toggle = (name: string) =>
    setWho(who.includes(name) ? who.filter((n) => n !== name) : [...who, name]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if (e.key === "/" && !typing) { e.preventDefault(); box.current?.focus(); }
      if (e.key === "Escape" && typing) box.current?.blur();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pct = (t: number) => `${Math.max(0, Math.min(100, (100 * t) / (extent || 1)))}%`;

  return (
    <div className="ep-nav">
      <div className="ep-nav-row">
        <span className="ep-nav-at">
          <b className="tc">{fmt(at)}</b>
          <span className="ch">{chapterAt(at) ?? "—"}</span>
        </span>

        <label className="ep-nav-find">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M11 11l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input ref={box} value={q} onChange={(e) => setQ(e.target.value)}
                 placeholder="Find in this episode"
                 aria-label="Find in this episode"
                 title="Type to find the letters anywhere in the words, like your browser's find. Press / to come back here."
                 onKeyDown={(e) => {
                   if (e.key !== "Enter") return;
                   e.preventDefault();
                   step(e.shiftKey ? -1 : 1);
                 }} />
          {q.trim().length > 0 && (
            <button type="button" aria-label="Clear" onClick={() => setQ("")}>×</button>
          )}
        </label>

        <span className="ep-nav-count">
          {q.trim().length < 2
            ? `${sections} sections`
            : (found === 0 ? "nothing found"
               : cursor === null ? `${found} found`
               : `${cursor + 1} of ${found} found`)
              + (sectionMatches > 0 ? ` · ${sectionMatches} sections` : "")}
        </span>

        <span className="ep-nav-steps">
          <button type="button" onClick={() => step(-1)}
                  title={`Previous ${steps} (Shift+Enter, or N)`}>↑</button>
          <button type="button" onClick={() => step(1)}
                  title={`Next ${steps} (Enter, or n)`}>↓</button>
          <span className="ep-nav-steps-lab" aria-hidden="true">{steps}</span>
        </span>

        <span className="ep-nav-people">
          <button type="button" className={`ep-nav-pick${who.length ? " on" : ""}`}
                  aria-expanded={open} onClick={() => setOpen(!open)}
                  title="Show only these voices">
            {label} ▾
          </button>
          {open && (
            <span className="ep-nav-panel" role="group" aria-label="Voices to show">
              {heard.map((l) => (
                <label key={l.name}>
                  <input type="checkbox" checked={who.includes(l.name)}
                         onChange={() => toggle(l.name)} />
                  <b>{l.name}</b>
                  <i>{Math.round(l.seconds / 60)}m</i>
                </label>
              ))}
              {who.length > 0 && (
                <button type="button" className="ep-nav-clear" onClick={() => setWho([])}>
                  Show everyone
                </button>
              )}
            </span>
          )}
        </span>
        <select className="ep-nav-ch" aria-label="Jump to a chapter" value=""
                onChange={(e) => { if (e.target.value) target(Number(e.target.value), "start"); }}>
          <option value="">Jump to a chapter…</option>
          {chapters.map((c) => (
            <option key={c.start_pos} value={c.start_pos}>{fmt(c.start_pos)} · {c.title}</option>
          ))}
        </select>
      </div>

      {extent > 0 && (
        <div className="ep-strip-wrap">
        {hover !== null && (
          /* clamped so the label stays inside the bar at both ends */
          <span className="ep-strip-tip" aria-hidden="true"
                style={{ left: `${Math.min(88, Math.max(2, (100 * hover) / extent))}%` }}>
            <b>{fmt(hover)}</b>
            {chapterAt(hover) && <span>{chapterAt(hover)}</span>}
          </span>
        )}
        <div className="ep-strip" role="group" aria-label="Move through the episode"
             onMouseMove={(e) => {
               const r = e.currentTarget.getBoundingClientRect();
               setHover(Math.max(0, Math.min(extent, ((e.clientX - r.left) / r.width) * extent)));
             }}
             onMouseLeave={() => setHover(null)}
             onClick={(e) => {
               const r = e.currentTarget.getBoundingClientRect();
               target(Math.max(0, Math.min(extent, ((e.clientX - r.left) / r.width) * extent)), "center");
             }}>
          {hover !== null && <i className="ep-strip-hover" style={{ left: pct(hover) }} />}
          {lanes.flatMap((l) => l.spans).map(([a, b], k) => (
            <i key={`s${k}`} className="ep-strip-said"
               style={{ left: pct(a), width: `${Math.max(0.15, (100 * (b - a)) / extent)}%` }} />
          ))}
          {chapters.map((c) => (
            <i key={c.start_pos} className="ep-strip-ch" title={c.title} style={{ left: pct(c.start_pos) }} />
          ))}
          {hits.map((h, i) => (
            <i key={`h${h.t}-${i}`} className={`ep-strip-hit${cursor !== null && i === cursor ? " on" : ""}`}
               title={`${h.at}${h.who ? ` · ${h.who}` : ""}`} style={{ left: pct(h.t) }} />
          ))}
          <i className="ep-strip-at" style={{ left: pct(at) }} />
        </div>
        </div>
      )}
    </div>
  );
}
