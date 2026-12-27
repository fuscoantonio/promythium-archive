"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/* The slide lives in the hash, not in `?s=`: the browser scrolls to it itself, so a link works without the script,
   and moving between slides never asks the server for the page again. */
export function Deck({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const [live, setLive] = useState(false);
  const current = useRef(0);

  const go = useCallback((i: number, smooth = true) => {
    const t = track.current;
    if (!t || !t.children.length) return;
    const k = Math.max(0, Math.min(n - 1, i));
    const first = t.children[0] as HTMLElement, el = t.children[k] as HTMLElement;
    // "instant", not "auto": auto defers to the track's CSS, which is smooth
    const still = !smooth || matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollTo({ left: el.offsetLeft - first.offsetLeft, behavior: still ? "instant" : "smooth" });
  }, [n]);

  // the URL and the counter follow the track, so a swipe, a button and a key all end in the same place
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const at = /^#s(\d+)$/.exec(location.hash);
    if (at) {
      // current before anything else reads it (the resize observer below fires once at once and re-aligns to it)
      current.current = Math.max(0, Math.min(n - 1, Number(at[1]) - 1));
      setCur(current.current);
      go(current.current, false);
    }
    const slides = [...t.children];
    const io = new IntersectionObserver((seen) => {
      for (const e of seen) {
        if (!e.isIntersecting || e.intersectionRatio < 0.6) continue;
        const i = slides.indexOf(e.target);
        if (i < 0 || i === current.current) continue;
        current.current = i;
        setCur(i);
        const bare = `${location.pathname}${location.search}`;
        try { history.replaceState(history.state, "", i === 0 ? bare : `${bare}#s${i + 1}`); } catch { /* refused: the deck still moves */ }
      }
    }, { root: t, threshold: [0.6] });
    slides.forEach((s) => io.observe(s));
    const onHash = () => { const m = /^#s(\d+)$/.exec(location.hash); if (m) go(Number(m[1]) - 1); };
    addEventListener("hashchange", onHash);
    // on a width change the slides narrow with the track and the scroll offset would not, so re-align
    const ro = new ResizeObserver(() => go(current.current, false));
    ro.observe(t);
    setLive(true);
    return () => { io.disconnect(); ro.disconnect(); removeEventListener("hashchange", onHash); };
  }, [go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(current.current + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(current.current - 1); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [go]);

  return (
    <section className="dk" aria-roledescription="carousel" aria-label={label}
             onClick={(e) => {
               // a link to a slide moves the track; the browser's own jump
               // would also scroll the page to it
               const a = (e.target as HTMLElement).closest?.('a[href^="#s"]');
               const m = a && /^#s(\d+)$/.exec(a.getAttribute("href") ?? "");
               if (m) { e.preventDefault(); go(Number(m[1]) - 1); }
             }}>
      <div className="dk-bar" role="group" aria-label="Slides">
        {live && Array.from({ length: n }, (_, i) => (
          <button key={i} type="button" className={i < cur ? "done" : undefined} aria-current={i === cur ? "true" : undefined}
                  aria-label={`Slide ${i + 1} of ${n}`} onClick={() => go(i)} />
        ))}
      </div>
      {live && <button type="button" className="dk-nav prev" aria-label="Previous slide" disabled={cur === 0} onClick={() => go(cur - 1)}>←</button>}
      {live && <button type="button" className="dk-nav next" aria-label="Next slide" disabled={cur === n - 1} onClick={() => go(cur + 1)}>→</button>}
      <div className="dk-track" ref={track} tabIndex={0} aria-label={label}>{children}</div>
      <div className="dk-count" aria-live="polite">
        {live && <><span className="pos">{`${cur + 1} / ${n}`}</span><span className="hint">Swipe or ← →</span></>}
      </div>
    </section>
  );
}
