"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Action, Line } from "@/lib/api";
import { fmt, frameUrl, youtubeAt } from "@/lib/results";
import { ws } from "@/lib/href";
import { turns } from "@/components/Card";
import { foldRuns } from "@/lib/fold";
import { Face } from "./Avatars";
import { Frame } from "./Frame";
import { ReadingText } from "./ReadingText";

export type DrawerItem = {
  workspace: string;
  external_id: string;
  title: string;
  ref: string;
  seconds: number;
  chapter: string | null;
  span: string | null;           // "1:35:00 – 1:41:45", when the item is a segment
  reading: string | null;
  quote: { who: string | null; who_verified?: boolean | null; text: string; at: string } | null;
  heard: string[];
  seen: string[];
  faces: Record<string, string>;
  action: Action;
};

type Ctx = { open: (item: DrawerItem) => void };
const DrawerContext = createContext<Ctx>({ open: () => {} });
export const useDrawer = () => useContext(DrawerContext);

/* The bottom sheet: resting heights as a share of the screen, the flick speed that closes it in px
   per ms, and how far under half height a slow drag must go to close it. */
export const SHEET_QUERY = "(max-width: 700px)";
export const SHEET_FRACTION = { half: 0.62, full: 1 } as const;
export const SHEET_FLICK = 0.9;
export const SHEET_DISMISS = 0.6;

const YOUTUBE = /(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/;
function embedFor(action: Action, seconds: number): string | null {
  if (!action.external) return null;
  const id = action.href.match(YOUTUBE)?.[1];
  if (!id) return null;
  return `https://www.youtube-nocookie.com/embed/${id}?start=${Math.max(0, Math.floor(seconds))}&rel=0&autoplay=1`;
}

export function DrawerProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<DrawerItem | null>(null);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    try { const w = Number(localStorage.getItem("rs-drawer-w")); if (w >= 360) setWidth(w); } catch {}
  }, []);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    setResizing(true);
    const move = (ev: PointerEvent) => {
      const w = Math.min(window.innerWidth * 0.92, Math.max(360, window.innerWidth - ev.clientX));
      setWidth(w);
    };
    const up = () => {
      setResizing(false);
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      setWidth((w) => { try { if (w) localStorage.setItem("rs-drawer-w", String(Math.round(w))); } catch {} return w; });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  /* Which of side drawer and bottom sheet shows is CSS; this keeps the sheet's height. Dragged from its
     grab strip only, never the content, so the gesture never fights the scroll inside it. */
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = matchMedia(SHEET_QUERY);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [snap, setSnap] = useState<"half" | "full">("half");
  const [dragH, setDragH] = useState<number | null>(null);

  /* Opening adds one history entry so the phone's Back closes the drawer. Next copies its own state
     into the entry, so popping it restores the page without a reload. */
  const pushed = useRef(false);
  const open = useCallback((it: DrawerItem) => {
    setItem(it);
    setLines(null);
    setPlaying(false);
    setCopied(false);
    setSnap("half");
    setDragH(null);
    if (!pushed.current) {
      history.pushState({ rsDrawer: true }, "");
      pushed.current = true;
    }
  }, []);
  const shut = useCallback(() => {
    // the history entry is popped and popstate below does the closing, so
    // Back and the close button leave the history in the same state
    if (pushed.current) history.back();
    else setItem(null);
  }, []);
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      setItem(null);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  const heightOf = (s: "half" | "full") => (typeof window === "undefined" ? 0 : window.innerHeight * SHEET_FRACTION[s]);
  const startSheetDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const from = e.clientY, fromH = dragH ?? heightOf(snap);
    let last = { y: from, t: e.timeStamp }, velocity = 0, h = fromH;
    const move = (ev: PointerEvent) => {
      h = Math.min(heightOf("full"), Math.max(0, fromH + (from - ev.clientY)));
      const dt = ev.timeStamp - last.t;
      if (dt > 0) velocity = (ev.clientY - last.y) / dt;     // px per ms, down is positive
      last = { y: ev.clientY, t: ev.timeStamp };
      setDragH(h);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      setDragH(null);
      if (Math.abs(last.y - from) < 4) { setSnap((s) => (s === "half" ? "full" : "half")); return; }
      const half = heightOf("half");
      if (velocity > SHEET_FLICK || h < half * SHEET_DISMISS) { shut(); return; }
      if (velocity < -SHEET_FLICK) { setSnap("full"); return; }
      setSnap(Math.abs(h - half) <= Math.abs(h - heightOf("full")) ? "half" : "full");
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  const sheetH = narrow ? (dragH ?? heightOf(snap)) : null;

  useEffect(() => {
    if (!item) return;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") shut(); };
    addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    let live = true;
    fetch(`/api/proxy/${item.workspace}/moment/${encodeURIComponent(item.ref)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => { if (live && m) setLines(m.lines as Line[]); })
      .catch(() => {});
    return () => {
      live = false;
      removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [item, shut]);

  const embed = item ? embedFor(item.action, item.seconds) : null;
  const pathname = usePathname();
  const episodeHref = item ? `${ws(item.workspace)}/w/${encodeURIComponent(item.external_id)}` : "";
  const onEpisode = !!item && decodeURIComponent(pathname ?? "") === decodeURIComponent(episodeHref);
  const permalink = item ? `${ws(item.workspace)}/m/${encodeURIComponent(item.ref)}` : "";
  // the system share sheet where there is one (phones); read after mount so
  // the server render and the first client render agree
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"); }, []);

  return (
    <DrawerContext.Provider value={{ open }}>
      {children}
      {item && (
        <>
          <div className="rs-backdrop" onClick={shut} />
          <aside className={`rs-drawer${resizing ? " resizing" : ""}${dragH !== null ? " dragging" : ""}`} role="dialog"
                 aria-modal="true" aria-label="Moment" data-snap={narrow ? snap : undefined}
                 style={{ ...(width ? { "--rs-drawer-w": `${Math.round(width)}px` } : {}),
                          ...(sheetH !== null ? { "--rs-sheet-h": `${Math.round(sheetH)}px` } : {}) } as React.CSSProperties}>
            <div className="rs-drawer-handle" role="separator" aria-orientation="vertical" aria-label="Resize"
                 title="Drag to resize" onPointerDown={startResize} />
            <div className="rs-sheet-grab" role="button" tabIndex={0} aria-label="Resize or close"
                 onPointerDown={startSheetDrag}
                 onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSnap((s) => (s === "half" ? "full" : "half")); } }}>
              <span />
            </div>
            {/* beside the scroll region, not inside it, so it stays put like the handle */}
            <button ref={close} type="button" className="rs-close" aria-label="Close" onClick={shut}>×</button>
            <div className="rs-drawer-inner">
              <div className="rs-player">
                {playing && embed ? (
                  <iframe src={embed} title={item.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={frameUrl(item.workspace, item.external_id, item.seconds)} alt="" />
                    <span className="rs-tc">{fmt(item.seconds)}</span>
                    {embed ? (
                      <button type="button" className="rs-bigplay" onClick={() => setPlaying(true)}>
                        <span><PlayGlyph /> Play from {fmt(item.seconds)}</span>
                      </button>
                    ) : (
                      <a className="rs-bigplay" href={item.action.href} target={item.action.external ? "_blank" : undefined} rel="noopener">
                        <span><PlayGlyph /> {item.action.label}</span>
                      </a>
                    )}
                  </>
                )}
              </div>
              <h2 className="rs-drawer-title">{item.title}</h2>
              <div className="rs-eyebrow">
                {item.chapter && <span className="rs-chap">{item.chapter}</span>}
                <span className="rs-span">{item.span ?? fmt(item.seconds)}</span>
              </div>

              {item.quote && (
                <blockquote className="rs-quote">
                  <span className="rs-who">{item.quote.who ?? <span className="rs-unk">unattributed</span>}
                    {item.quote.who && item.quote.who_verified === false && <span className="rs-unsure" title="Matched by voice. No one has confirmed it.">?</span>}</span>
                  <span className="rs-said">“{item.quote.text.trim()}”</span>
                  <span className="rs-at">{item.quote.at}</span>
                </blockquote>
              )}

              {item.reading && (
                <>
                  <h3 className="rs-h3">What happened in this segment</h3>
                  <p className="rs-full"><ReadingText text={item.reading} item={item} /></p>
                </>
              )}

              <h3 className="rs-h3">The transcript around it</h3>
              {lines === null ? (
                <div className="skeleton" style={{ height: 90 }} />
              ) : lines.length === 0 ? (
                <p className="faint">Nothing transcribed here.</p>
              ) : (
                <div className="rs-turns">
                  {foldRuns(turns(lines)).map((b, i) => (
                    <div key={`${b.t}-${i}`} className={`rs-turn${b.anchor ? " anchor" : ""}`}>
                      <span className="rs-tc-inline">{b.at}</span>
                      <span className={`rs-who${b.who ? "" : " rs-unk"}`}>
                        {b.who ?? "unattributed"}
                        {b.who && b.who_verified === false && <span className="rs-unsure" title="Matched by voice. No one has confirmed it.">?</span>}
                      </span>
                      <span className="rs-said">
                        {b.pieces.map((p, k) => (
                          <span key={k} className={p.named ? undefined : "ep-unnamed"}
                                title={p.named ? undefined : "Nobody has put a name to this run."}>
                            {p.text}{k < b.pieces.length - 1 ? " " : ""}
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {(item.heard.length > 0 || item.seen.length > 0) && (
                <>
                  <h3 className="rs-h3">Seen and heard here</h3>
                  <div className="rs-castlist">
                    {item.heard.map((n) => (
                      <Link key={n} href={`/${item.workspace}/p/${encodeURIComponent(n)}`}>
                        <Face name={n} faces={item.faces} workspace={item.workspace} link={false} /> {n}
                      </Link>
                    ))}
                    {item.seen.filter((n) => !item.heard.includes(n)).map((n) => (
                      <Link key={n} className="seen" title="On camera, did not speak here"
                            href={`/${item.workspace}/p/${encodeURIComponent(n)}`}>
                        <Face name={n} faces={item.faces} workspace={item.workspace} link={false} /> {n} · silent
                      </Link>
                    ))}
                  </div>
                </>
              )}

              <div className="rs-actions rs-actions-left">
                <a className="rs-btn primary" href={youtubeAt(item.action.href, item.seconds)}
                   target={item.action.external ? "_blank" : undefined} rel="noopener">
                  <PlayGlyph /> {item.action.label} <Arrow />
                </a>
                {!onEpisode && (
                  <Link className="rs-btn" href={episodeHref}>
                    Open the episode →
                  </Link>
                )}
                {canShare ? (
                  <button type="button" className="rs-btn rs-share" onClick={() => {
                    navigator.share({ title: item.title, url: new URL(permalink, location.origin).href }).catch(() => {});
                  }}><ShareGlyph /> Share</button>
                ) : (
                  <button type="button" className="rs-btn rs-copy" onClick={() => {
                    navigator.clipboard.writeText(new URL(permalink, location.origin).href)
                      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); })
                      .catch(() => {});
                  }}><LinkGlyph /> {copied ? "Copied" : "Copy link"}</button>
                )}
              </div>
            </div>
          </aside>
        </>
      )}
    </DrawerContext.Provider>
  );
}

export function PlayGlyph() {
  return (
    <svg viewBox="0 0 10 12" width="10" height="12" aria-hidden="true"><path d="M0 0v12l10-6z" fill="currentColor" /></svg>
  );
}
export function Arrow() {
  return (
    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
      <path d="M2 10L10 2M4 2h6v6" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Thumb({ item, className = "" }: { item: DrawerItem; className?: string }) {
  const { open } = useDrawer();
  return (
    <button type="button" className={`rs-thumb ${className}`} aria-label={`Play at ${fmt(item.seconds)}`}
            onClick={() => open(item)}>
      <Frame src={frameUrl(item.workspace, item.external_id, item.seconds)} />
      <span className="rs-tc">{fmt(item.seconds)}</span>
      <span className="rs-play"><PlayGlyph /></span>
    </button>
  );
}

export function PlayHere({ item }: { item: DrawerItem }) {
  const { open } = useDrawer();
  return (
    <button type="button" className="rs-btn primary" onClick={() => open(item)}>
      <PlayGlyph /> Play here
    </button>
  );
}
export function ShareGlyph() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M6 1v7M3.5 3.5L6 1l2.5 2.5M2.5 6.5v4h7v-4" stroke="currentColor" strokeWidth="1.5" fill="none"
            strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function LinkGlyph() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M5 7l2-2M4.5 5.5l-1.2 1.2a1.8 1.8 0 0 0 2.5 2.5L7 8M7.5 6.5l1.2-1.2a1.8 1.8 0 0 0-2.5-2.5L5 4"
            stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
