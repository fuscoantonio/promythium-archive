"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Face, type Faces } from "@/components/results/Avatars";
import { Frame } from "@/components/results/Frame";
import { fmt, frameUrl } from "@/lib/results";
import type { Line } from "@/lib/api";
import { type Block, blockText, foldRuns, onlyVoices } from "@/lib/fold";
import { landing } from "@/lib/steps";

export const WINDOW = 600;                 // seconds per request
const FRAME_EVERY = 120;            // seconds between margin keyframes, at most
const NEAR_EDGE = 900;              // px from an end before the next window is asked for
/* Fraction of the viewport height that counts as "here". A jump aligns to the
   same fraction, so the reading position and the jump target name the same turn. */
const READING_MARK = 0.5;

type Win = { start: number; lines: Line[] };

const text = blockText;

export function Transcript({
  workspace, externalId, extent, chapters, faces, colourOf, initial,
  seekTo, onReading, query, highlight = [], onlyThem = false,
  windowStart = 0, startAt = 0, currentAt = null, currentNth = 0,
}: {
  workspace: string;
  externalId: string;
  extent: number;
  chapters: { start_pos: number; title: string }[];
  faces: Faces;
  colourOf: (name: string | null) => string | undefined;
  initial: Line[];
  /** An object rather than a number so asking for the same time twice still moves. */
  seekTo: { t: number; at?: "center" | "start" } | null;
  onReading?: (t: number) => void;
  query?: string;
  highlight?: string[];
  onlyThem?: boolean;
  windowStart?: number;
  startAt?: number;
  currentAt?: number | null;
  currentNth?: number;
}) {
  const [wins, setWins] = useState<Win[]>([{ start: windowStart, lines: initial }]);
  const [busy, setBusy] = useState<"up" | "down" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState(startAt);
  const [pending, setPending] = useState<{ t: number; at: "center" | "start" } | null>(
    startAt > 0 ? { t: startAt, at: "center" } : null);
  const pane = useRef<HTMLDivElement>(null);
  const inflight = useRef<Set<number>>(new Set());
  /** page height and scroll caught just before a window is added, so a window
   *  added above can be compensated rather than shoving the reader down */
  const beforeGrow = useRef<{ h: number; y: number; first: number } | null>(null);

  const first = wins[0]?.start ?? 0;
  const last = (wins[wins.length - 1]?.start ?? 0) + WINDOW;

  const load = useCallback(async (start: number, where: "up" | "down") => {
    const from = Math.max(0, Math.round(start));
    if (inflight.current.has(from)) return;
    inflight.current.add(from);
    setBusy(where);
    setError(null);
    try {
      const res = await fetch(
        `/api/proxy/${workspace}/content/${encodeURIComponent(externalId)}/transcript`
        + `?start=${from}&window=${WINDOW}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      beforeGrow.current = {
        h: document.documentElement.scrollHeight, y: window.scrollY,
        first: Number(pane.current?.querySelector("[data-t]")?.getAttribute("data-t") ?? Infinity),
      };
      setWins((cur) => {
        if (cur.some((w) => w.start === from)) return cur;
        return [...cur, { start: from, lines: body.lines as Line[] }]
          .sort((a, b) => a.start - b.start);
      });
    } catch {
      setError("That part of the transcript did not load.");
    } finally {
      inflight.current.delete(from);
      setBusy(null);
    }
  }, [workspace, externalId]);

  /* A window prepended above grows the page over the reader, who is shoved down;
     the edge loader then keeps asking for the window above and walks to the
     start of the episode. So the scroll is moved by the growth, in a layout
     effect so the correction lands in the same frame as the growth. */
  useLayoutEffect(() => {
    const was = beforeGrow.current;
    beforeGrow.current = null;
    if (!was) return;
    const first = Number(pane.current?.querySelector("[data-t]")?.getAttribute("data-t") ?? Infinity);
    if (first >= was.first) return;
    const grew = document.documentElement.scrollHeight - was.h;
    if (grew > 0) window.scrollTo(0, was.y + grew);
  }, [wins]);

  useEffect(() => {
    if (seekTo === null) return;
    const to = seekTo.t;
    setAt(to);
    /* The windows are not cleared here: an empty transcript has no height, the
       browser clamps the scroll to the top, and the edge loader then asks for
       the windows the episode starts with. */
    /* The windows must stay contiguous, so a jump far from what is loaded
       replaces them and a jump into or beside them keeps them. */
    const from = Math.max(0, Math.floor(to / WINDOW) * WINDOW);
    setWins((cur) => (cur.some((w) => Math.abs(w.start - from) <= WINDOW) ? cur : []));
    setPending({ t: to, at: seekTo.at ?? "center" });
    load(from, "down");
  }, [seekTo, load]);

  /* Instant, not smooth: windows still arriving above and below move the
     layout under a smooth scroll's animation. */
  useEffect(() => {
    if (pending === null || !pane.current) return;
    const rows = [...pane.current.querySelectorAll<HTMLElement>("[data-t]")];
    /* No fallback to the first row: if the target's turn is not rendered yet,
       `pending` is kept and this runs again on every `wins` change. */
    /* The line holding the occurrence beats the turn (in a long turn the words
       can be a screen away from its start), but only when this jump is to that
       occurrence; the mark carries its own time so the two can be compared. */
    const occ = [...pane.current.querySelectorAll<HTMLElement>("mark[data-occ]")]
      .find((e) => Math.abs(Number(e.dataset.occ) - pending.t) < 0.5);
    if (occ) {
      occ.scrollIntoView({ block: pending.at, behavior: "auto" });
      setPending(null);
      return;
    }
    const from = Math.max(0, Math.floor(pending.t / WINDOW) * WINDOW);
    const k = landing(rows.map((r) => Number(r.dataset.t)), pending.t,
                      first === 0, wins.some((w) => w.start === from));
    if (k === null) return;
    /* Windows are never trimmed to bound the DOM: removing them collapses the
       page, the browser clamps the scroll, and the jump ends at the top. */
    /* A `start` jump lands on the chapter card, found by its own time: `landing`
       picks the last turn at or before the target, while a card sits on the
       first block at or after its start. */
    const card = pending.at !== "start" ? null
      : [...pane.current.querySelectorAll<HTMLElement>("[data-scene]")]
          .map((e) => ({ e, d: Math.abs(Number(e.dataset.scene) - pending.t) }))
          .filter((c) => c.d < WINDOW / 2)
          .sort((a, c) => a.d - c.d)[0]?.e ?? null;
    (card ?? rows[k]).scrollIntoView({ block: pending.at, behavior: "auto" });
    setPending(null);
  }, [pending, wins, first]);

  useEffect(() => {
    const onScroll = () => {
      const el = pane.current;
      if (!el || busy) return;
      /* While a jump is in flight the scroll position is wherever the browser
         clamped it, so neither the edge loader nor the clock may act on it. */
      if (pending !== null) return;
      const box = el.getBoundingClientRect();
      const viewH = window.innerHeight || 800;
      if (box.bottom - viewH < NEAR_EDGE && last < extent) load(last, "down");
      if (box.top > -NEAR_EDGE && first > 0) load(Math.max(0, first - WINDOW), "up");
      const rows = el.querySelectorAll<HTMLElement>("[data-t]");
      let seen = 0;
      for (const r of rows) {
        if (r.getBoundingClientRect().top > viewH * READING_MARK) break;
        seen = Number(r.dataset.t);
      }
      setAt(seen);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [busy, first, last, extent, load, pending]);

  useEffect(() => { onReading?.(at); }, [at, onReading]);

  /* Raw lines, not `turns()` first: merging twice gives every piece the first
     line's time, so an occurrence in a later line has no piece to anchor to. */
  const rows = useMemo(() => wins.flatMap((w) => w.lines), [wins]);
  const chosen = useMemo(() => new Set(highlight), [highlight]);

  const blocks = useMemo(() => {
    const out = foldRuns(rows);
    return onlyThem && chosen.size ? onlyVoices(out, chosen) : out;
  }, [rows, onlyThem, chosen]);
  /* The query as one contiguous literal, like a browser's find: split into
     words it lit up "on" inside "tonight". */
  const marks = useMemo(() => {
    const q = (query ?? "").trim();
    if (q.length < 2) return null;
    return new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  }, [query]);


  /* An occurrence is a line's time and a turn folds several lines, so the turn
     holding it is the last one starting at or before it. */
  const hereAt = useMemo(() => {
    if (currentAt === null) return null;
    let best: number | null = null;
    for (const b of blocks) if (b.t <= currentAt + 0.5) best = b.t; else break;
    return best;
  }, [blocks, currentAt]);

  const chapterAt = useCallback((t: number) => {
    let title: string | null = null;
    for (const c of chapters) if (c.start_pos <= t + 0.5) title = c.title; else break;
    return title;
  }, [chapters]);

  const stepTo = (t: number) => {
    const el = pane.current?.querySelector<HTMLElement>(`[data-t="${t}"]`);
    if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <section className="ep-read">
      <div className="ep-sub">
        Every word, in order
        <span className="note">
          Turns as they were spoken, a shot from every chapter, and the words nobody has put a name to
          set apart rather than guessed at. Scroll to keep reading; click the map above to jump.
        </span>
      </div>

      <div className="ep-turns" ref={pane}>
        {busy === "up" && <div className="ep-more"><span className="skeleton skeleton-fit">&nbsp;</span></div>}
        {blocks.length === 0 && <p className="faint">Nothing transcribed here.</p>}
        {blocks.map((b, i) => {
          const prev = blocks[i - 1];
          const chapter = chapterAt(b.t);
          const newChapter = chapter !== (prev ? chapterAt(prev.t) : null);
          const hit = marks ? marks.test(text(b)) : false;
          return (
            <div key={`${b.t}-${i}`}>
              {newChapter && chapter && (
                <div className="ep-scene" data-scene={b.t}>
                  <span className="ep-scene-shot">
                    <Frame src={frameUrl(workspace, externalId, b.t)} />
                  </span>
                  <span className="ep-scene-lab">
                    <span className="tc">{b.at}</span>
                    {/* h2: the episode's title is the h1 */}
                    <h2>{chapter}</h2>
                  </span>
                </div>
              )}
              <div className={`ep-turn${hit ? " hit" : ""}${b.who ? "" : " nameless"}`
                              + `${b.who && chosen.has(b.who) ? " following" : ""}`
                              + `${hereAt !== null && b.t === hereAt ? " here" : ""}`}
                   data-t={b.t}>
                <div className="ep-when">
                  {b.action ? (
                    <a className="tc" href={b.action.href}
                       target={b.action.external ? "_blank" : undefined}
                       rel={b.action.external ? "noopener" : undefined}
                       title={b.action.label}>{b.at}</a>
                  ) : <span className="tc">{b.at}</span>}
                </div>
                <div className="ep-said">
                  {b.who && (
                    <div className="ep-byline">
                      <Face name={b.who} faces={faces} workspace={workspace} cls="sm" />
                      <b style={{ color: colourOf(b.who) }}>
                        {b.who}
                        {b.who_verified === false && (
                          <span className="unsure" title="Matched by voice. Nobody has confirmed it.">?</span>
                        )}
                      </b>
                    </div>
                  )}
                  <p className="ep-words">
                    {b.pieces.map((p, k) => (
                      <span key={k}
                            className={p.named ? undefined : "ep-unnamed"}
                            title={p.named ? undefined : "Nobody has put a name to this run."}>
                        {mark(p.text, marks,
                              currentAt !== null && Math.abs(p.t - currentAt) < 0.5
                                ? currentNth : -1,
                              p.t)}{k < b.pieces.length - 1 ? " " : ""}
                      </span>
                    ))}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        {busy === "down" && <div className="ep-more"><span className="skeleton skeleton-fit">&nbsp;</span></div>}
        {error && <div className="err">{error}</div>}
        {!error && last >= extent && rows.length > 0 && (
          <p className="ep-end faint">That is the end of the episode.</p>
        )}
      </div>
    </section>
  );
}

/** `on` is which match on this line the reader is standing on, counted from 0,
 *  or -1 for none. Only that one is filled. */
function mark(text: string, rx: RegExp | null, on: number = -1, at: number = -1) {
  if (!rx) return text;
  const parts = text.split(new RegExp(rx.source, "gi"));
  if (parts.length < 2) return text;
  let seen = -1;
  return parts.map((p, i) => {
    if (i % 2 === 0) return p;
    seen += 1;
    // `data-occ` is the time, not a flag: a jump compares it with its own target.
    return seen === on
      ? <mark key={i} data-occ={at}>{p}</mark>
      : <mark key={i}>{p}</mark>;
  });
}
