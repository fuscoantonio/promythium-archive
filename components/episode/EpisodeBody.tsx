"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Action, ContentHit, ContentSection, Lane, Line } from "@/lib/api";
import { nextStop, nthOnLine } from "@/lib/steps";
import { excerpt, fmt, frameUrl, terms, together } from "@/lib/results";
import { Thumb, useDrawer, type DrawerItem } from "@/components/results/Drawer";
import { Avatars, Face, type Faces } from "@/components/results/Avatars";
import { Frame } from "@/components/results/Frame";
import { ReadingText } from "@/components/results/ReadingText";
import { WINDOW, Transcript } from "@/components/episode/Transcript";
import { Navigator } from "@/components/episode/Navigator";
import { Arrow, PlayGlyph } from "@/components/results/Drawer";
import { Activities } from "@/components/Activities";
import { actClass } from "@/lib/activities";

const SLOTS = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
/* One entry per occurrence, since a line can say the word more than once.
   Pure, because the initial cursor for a `?t=` link must be known during
   render, or the server HTML arrives without the match. */
function occurrencesOf(hits: ContentHit[], phrase: string): number[] {
  const needle = phrase.trim().toLowerCase();
  if (needle.length < 2) return [];
  const out: number[] = [];
  for (const h of hits) {
    const hay = h.text.toLowerCase();
    let at = hay.indexOf(needle);
    while (at !== -1) { out.push(h.t); at = hay.indexOf(needle, at + needle.length); }
  }
  return out;
}

const mins = (seconds: number) =>
  seconds < 60 ? "<1m" : `${Math.round(seconds / 60)}m`;
const LANES = 6;

/* Goes through `goTo` because the transcript loads in windows: `scrollTo(0, 0)`
   would land at the top of whatever window is loaded, not at 0:00. */
function ToStart({ onGo }: { onGo: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      /* Measured against 0:00 itself, not a fixed scroll threshold: the
         head and map sit above the transcript, so a threshold could show an
         up arrow that scrolls down. */
      const first = document.querySelector<HTMLElement>("[data-t]");
      // window 0 is not loaded; its first words can come minutes into it
      if (!first || Number(first.dataset.t) >= WINDOW) { setShow(true); return; }
      setShow(first.getBoundingClientRect().top < -window.innerHeight);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <button type="button" className={`ep-top${show ? " on" : ""}`} onClick={onGo}
            tabIndex={show ? 0 : -1} aria-hidden={show ? undefined : true}
            title="Back to the start of the episode"
            aria-label="Back to the start of the episode">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
        <path d="M8 13.2V3.6M8 3.2 3.5 7.8M8 3.2l4.5 4.6" fill="none" stroke="currentColor"
              strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>0:00</span>
    </button>
  );
}

export function EpisodeBody({ workspace, externalId, title, extent, chapters, sections, heard, seen, faces, action, lines, initialQ = "", initialHits = [], initialAt = 0, windowStart = 0, initialWho = [] }: {
  workspace: string;
  externalId: string;
  title: string;
  extent: number;
  chapters: { start_pos: number; title: string }[];
  sections: ContentSection[];
  heard: Lane[];
  seen: Lane[];
  faces: Faces;
  action: Action;
  /** the first window of transcript, read on the server */
  lines: Line[];
  initialQ?: string;
  initialHits?: ContentHit[];
  /** a time from `?t=`, and the window the server rendered for it */
  initialAt?: number;
  windowStart?: number;
  initialWho?: string[];
}) {
  const [q, setQ] = useState(initialQ);

  const [sel, setSel] = useState<number | null>(null);
  const [jump, setJump] = useState<{ t: number; at?: "center" | "start" } | null>(null);
  /* Centred because the reading position is read from the centre too, which
     keeps stepping from drifting forward of every jump. */
  const goTo = useCallback((t: number, at: "center" | "start" = "center") => setJump({ t, at }), []);
  const [reading, setReading] = useState(0);
  const [who, setWho] = useState<string[]>(initialWho);
  /* `replaceState`, so typing neither pushes a history entry per letter nor
     re-renders the server tree. */
  useEffect(() => {
    const url = new URL(window.location.href);
    const now = q.trim();
    const voices = who.join(",");
    if ((url.searchParams.get("q") ?? "") === now
        && (url.searchParams.get("who") ?? "") === voices) return;
    if (now) url.searchParams.set("q", now); else url.searchParams.delete("q");
    if (voices) url.searchParams.set("who", voices); else url.searchParams.delete("who");
    window.history.replaceState(null, "", url);
  }, [q, who]);
  const [hits, setHits] = useState<ContentHit[]>(initialHits);
  /* Nothing is current until the reader asks; a `?t=` link has asked. */
  const [cursor, setCursor] = useState<number | null>(() => {
    if (initialAt <= 0) return null;
    const start = occurrencesOf(
      initialWho.length ? initialHits.filter((h) => h.who && initialWho.includes(h.who)) : initialHits,
      initialQ);
    if (!start.length) return null;
    const k = start.findIndex((t) => t >= initialAt - 0.5);
    return k === -1 ? start.length - 1 : k;
  });
  useEffect(() => {
    const phrase = q.trim();
    if (phrase.length < 2) { setHits([]); setCursor(0); return; }
    if (phrase === initialQ.trim() && initialHits.length) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/proxy/${workspace}/content/${encodeURIComponent(externalId)}/find`
          + `?q=${encodeURIComponent(phrase)}&limit=500`);
        const body = res.ok ? await res.json() : { hits: [] };
        if (alive) { setHits(body.hits ?? []); setCursor(null); }
      } catch { if (alive) setHits([]); }
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, workspace, externalId]);

  const shown = useMemo(
    () => (who.length ? hits.filter((h) => h.who && who.includes(h.who)) : hits),
    [hits, who]);
  const found = useMemo(() => occurrencesOf(shown, q), [shown, q]);
  const stops = useMemo(() => {
    if (found.length) return found;
    if (who.length) {
      const spans = heard.filter((l) => who.includes(l.name)).flatMap((l) => l.spans);
      if (spans.length) return spans.map(([a]) => a).sort((x, y) => x - y);
    }
    return chapters.map((c) => c.start_pos);
  }, [found, heard, who, chapters]);
  /* Must stay the same condition `stops` falls through to chapters. */
  const stepsAreChapters = !found.length
    && !(who.length && heard.some((l) => who.includes(l.name) && l.spans.length));
  const step = useCallback((by: number) => {
    const k = nextStop(stops, cursor, reading, by);
    if (k === null) return;
    setCursor(k);
    goTo(stops[k], stepsAreChapters ? "start" : "center");
  }, [stops, cursor, reading, goTo, stepsAreChapters]);
  useEffect(() => { setCursor(null); }, [who]);
  /* Input gestures, not scroll events: a jump scrolls the page too, and
     `scrollIntoView` fires neither `wheel` nor `touchmove`. */
  useEffect(() => {
    const moved = () => setCursor(null);
    const SCROLLERS = new Set(["PageUp", "PageDown", "Home", "End",
                               "ArrowUp", "ArrowDown", " "]);
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (SCROLLERS.has(e.key)) moved();
    };
    window.addEventListener("wheel", moved, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", moved);
      window.removeEventListener("touchmove", moved);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === "n") { e.preventDefault(); step(1); }
      if (e.key === "N") { e.preventDefault(); step(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);
  const chapterAt = useCallback((t: number) => {
    let title: string | null = null;
    for (const c of chapters) if (c.start_pos <= t + 0.5) title = c.title; else break;
    return title;
  }, [chapters]);
  const { open } = useDrawer();

  /* The phrase as typed, contiguous: split into words, a stopword drops out
     and the rest lights alone. */
  const marks = terms(q, "exact");
  const matches = useMemo(() => {
    if (!q.trim()) return new Set<string>();
    const rx = new RegExp(`\\b${q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")}\\b`, "i");
    return new Set(sections.filter((s) => rx.test(s.reading ?? "")).map((s) => s.ref));
  }, [q, sections]);
  const anyQ = q.trim().length > 0;
  const [act, setAct] = useState<string | null>(null);
  const actCounts = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of sections) for (const l of s.activities ?? []) c.set(l, (c.get(l) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [sections]);
  const hasAct = (s: ContentSection) => !act || (s.activities ?? []).includes(act);
  const actN = act ? sections.filter(hasAct).length : 0;

  // the same six people in both lane groups, so a colour means one person
  const people = useMemo(() => {
    const order = [...heard.map((l) => l.name)];
    for (const l of seen) if (!order.includes(l.name)) order.push(l.name);
    return order.slice(0, LANES);
  }, [heard, seen]);
  const slot = (name: string) => `var(${SLOTS[people.indexOf(name)] ?? "--s-other"})`;
  /* Names are text and need 4.5:1 contrast, which the chart palette does not
     reach; only the letters use the darker set. */
  const slotText = (name: string) =>
    `var(${(SLOTS[people.indexOf(name)] ?? "--s-other") + "t"})`;
  const laneOf = (lanes: Lane[], name: string) => lanes.find((l) => l.name === name);
  const pairs = useMemo(() => together(heard.slice(0, LANES)), [heard]);

  const item = (s: ContentSection): DrawerItem => ({
    workspace, external_id: externalId, title, ref: s.ref, seconds: s.start,
    chapter: s.chapter ?? s.section_title, span: `${s.from} – ${s.until}`, reading: s.reading,
    quote: null, heard: s.heard.map((p) => p.name),
    seen: s.seen.map((p) => p.name).filter((n) => !s.heard.some((h) => h.name === n)), faces, action: s.action,
  });
  const sectionAt = (t: number) => sections.find((s) => t >= s.start && t < s.end) ?? sections[sections.length - 1];
  const select = (t: number) => {
    goTo(t);
    const s = sectionAt(t);
    if (!s) return;
    setSel(s.start);
    document.getElementById(`sec-${Math.floor(s.start)}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const anyRead = sections.some((s) => s.reading);
  const W = 1000, L = 132, R = 990;
  const x = (t: number) => L + (t / Math.max(1, extent)) * (R - L);
  const axisY = 16, chapY = 22, chapH = 22, laneH = 13, gap = 3;
  const spkLab = chapY + chapH + 14, spkY = spkLab + 12;
  const camLab = spkY + people.length * (laneH + gap) + 10, camY = camLab + 12;
  const H = camY + people.length * (laneH + gap) + 6;
  const ticks: number[] = [];
  const every = extent <= 3600 ? 300 : 1800;
  for (let t = 0; t <= extent; t += every) ticks.push(t);
  const [hover, setHover] = useState<{ t: number; x: number; y: number } | null>(null);
  const hoverSec = hover ? sectionAt(hover.t) : null;
  const hoverChap = hover ? [...chapters].reverse().find((c) => c.start_pos <= hover.t)?.title : null;
  const speaking = hover ? people.filter((n) => laneOf(heard, n)?.spans.some(([a, b]) => a <= hover.t && b > hover.t)) : [];

  return (
    <>
      <Navigator
        extent={extent} chapters={chapters} heard={heard}
        q={q} setQ={setQ} who={who} setWho={setWho}
        hits={shown} found={found.length} cursor={cursor} step={step} at={reading}
        chapterAt={chapterAt} sections={sections.length} sectionMatches={matches.size}
        target={goTo}
      />

      <div className="ep-sub">Who is in it <span className="note">
        Heard first, by speaking time. Click any of them to read only their
        turns. Then anyone the camera saw but never heard.
      </span></div>
      <div className="ep-cast">
        {heard.map((l) => (
          <button key={l.name} type="button"
                  className={`ep-castling${who.includes(l.name) ? " on" : ""}`}
                  aria-pressed={who.includes(l.name)}
                  title={`Read only ${l.name}`}
                  onClick={() => setWho(who.includes(l.name)
                    ? who.filter((n) => n !== l.name) : [...who, l.name])}>
            <Face name={l.name} faces={faces} workspace={workspace} link={false} />
            <span className="nm" style={{ color: people.includes(l.name) ? slotText(l.name) : undefined }}>
              {l.name}
            </span>
            <span className="mn">{mins(l.seconds)} spoken</span>
          </button>
        ))}
        {seen.filter((l) => !heard.some((h) => h.name === l.name)).map((l) => (
          <button key={l.name} type="button" className="ep-castling silent" disabled
                  title={`${l.name} was on camera and never heard`}>
            <Face name={l.name} faces={faces} workspace={workspace} link={false} />
            <span className="nm">{l.name}</span>
            <span className="mn">seen {mins(l.seconds)}, never heard</span>
          </button>
        ))}
      </div>

      {/* The map is `role="img"` on purpose: every segment is a real button in
          the outline below, and focusable ticks would only lengthen the
          keyboard path. */}
      <div className="ep-sub">Episode map <span className="note">Chapters as published, then who was speaking and who was on camera, minute by minute. Hover for the time, or click to jump. Every segment is listed below as well.</span></div>
      <div className="ep-mapwrap">
        <div className="ep-map" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Timeline of the episode: chapters, who is speaking, who is on camera"
               onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover({ t: Math.max(0, Math.min(extent, ((px - L) / (R - L)) * extent)), x: e.clientX, y: e.clientY }); }}
               onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; select(Math.max(0, Math.min(extent, ((px - L) / (R - L)) * extent))); }}>
            {sections.filter((s) => matches.has(s.ref)).map((s) => (
              <rect key={`m${s.ref}`} className="match" x={x(s.start)} y={chapY} width={Math.max(1, x(s.end) - x(s.start))} height={H - chapY - 6} />
            ))}
            {ticks.map((t) => (
              <g key={t}>
                <line className={t % (every * 2) ? "t-grid" : "t-ax"} x1={x(t)} y1={axisY} x2={x(t)} y2={H - 6} />
                {t % (every * 2) === 0 && <text className="t-lab" x={x(t) + 3} y={axisY - 5}>{fmt(t)}</text>}
              </g>
            ))}
            <text className="row-lab h" x={0} y={chapY + 14}>Chapters</text>
            {chapters.map((c, i) => {
              const end = chapters[i + 1]?.start_pos ?? extent, w = x(end) - x(c.start_pos);
              return (
                <g key={c.start_pos}>
                  <rect className={`chap${i % 2 ? " alt" : ""}`} x={x(c.start_pos)} y={chapY} width={Math.max(1, w - 1)} height={chapH} />
                  {w > 70 && (
                    <>
                      <clipPath id={`cp${i}`}><rect x={x(c.start_pos)} y={chapY} width={w - 6} height={chapH} /></clipPath>
                      <text className="chap-lab" clipPath={`url(#cp${i})`} x={x(c.start_pos) + 5} y={chapY + 15}>{c.title}</text>
                    </>
                  )}
                </g>
              );
            })}
            {sections.map((s) => <line key={`t${s.ref}`} className="sec-tick" x1={x(s.start)} y1={chapY + chapH + 1} x2={x(s.start)} y2={chapY + chapH + 6} />)}
            <text className="row-lab h" x={0} y={spkLab + 6}>Speaking</text>
            {people.map((n, i) => {
              const yy = spkY + i * (laneH + gap), l = laneOf(heard, n);
              return (
                <g key={`s${n}`}>
                  <text className="row-lab" x={0} y={yy + 10}>{n.length > 18 ? `${n.slice(0, 17)}…` : n}</text>
                  <text className="row-min" x={L - 6} y={yy + 10} textAnchor="end">{Math.round((l?.seconds ?? 0) / 60)}m</text>
                  {(l?.spans ?? []).map(([a, b], k) => <rect key={k} className="turn" x={x(a)} y={yy} width={Math.max(0.8, x(b) - x(a))} height={laneH} fill={slot(n)} />)}
                </g>
              );
            })}
            <text className="row-lab h" x={0} y={camLab + 6}>On camera</text>
            {people.map((n, i) => {
              const yy = camY + i * (laneH + gap), l = laneOf(seen, n);
              return (
                <g key={`c${n}`}>
                  <text className="row-lab" x={0} y={yy + 10}>{n.length > 18 ? `${n.slice(0, 17)}…` : n}</text>
                  <text className="row-min" x={L - 6} y={yy + 10} textAnchor="end">{Math.round((l?.seconds ?? 0) / 60)}m</text>
                  {(l?.spans ?? []).map(([a, b], k) => <rect key={k} className="turn cam" x={x(a)} y={yy} width={Math.max(0.8, x(b) - x(a))} height={laneH} fill={slot(n)} />)}
                </g>
              );
            })}
            {reading > 0 && (
              <g className="read-at">
                <line x1={x(reading)} x2={x(reading)} y1={axisY} y2={H - 6} />
                <circle cx={x(reading)} cy={axisY} r={3} />
              </g>
            )}
            {sel !== null && (() => { const s = sectionAt(sel); return s ? <rect className="sel" x={x(s.start)} y={chapY} width={Math.max(1, x(s.end) - x(s.start))} height={H - chapY - 6} rx={2} /> : null; })()}
            {hover && (
              <g>
                <line className="hover-line" x1={x(hover.t)} x2={x(hover.t)} y1={axisY} y2={H - 6} />
                <text className="hover-lab" x={x(hover.t) + 4} y={axisY - 5}>{fmt(hover.t)}</text>
              </g>
            )}
          </svg>
          {hover && (
            <div className="rs-tip" style={{ left: hover.x + 12, top: hover.y - 48 }}>
              <b>{fmt(hover.t)}</b>{hoverChap ? ` · ${hoverChap}` : ""}<br />
              <span style={{ opacity: .8 }}>{speaking.length ? `${speaking.join(", ")} speaking` : "nobody attributed here"}{hoverSec && matches.has(hoverSec.ref) ? ` · matches “${q.trim()}”` : ""}</span>
            </div>
          )}
        </div>
        <div className="ep-filmstrip">
          {Array.from({ length: 16 }, (_, k) => (k + 0.5) * extent / 16).map((t) => (
            <button key={t} type="button" title={fmt(t)} onClick={() => select(t)}>
              <Frame src={frameUrl(workspace, externalId, t)} />
              <span className="tc">{fmt(t)}</span>
            </button>
          ))}
        </div>
      </div>

      {pairs.length > 0 && (
        <>
          <div className="ep-sub">Talking together <span className="note">Who was in the conversation with whom, by how long both were speaking in the same segments.</span></div>
          <ul className="ep-together">
            {pairs.map((p) => (
              <li key={`${p.a}|${p.b}`}>
                <span className="rs-stack"><Face name={p.a} faces={faces} workspace={workspace} /><Face name={p.b} faces={faces} workspace={workspace} /></span>
                <span className="who"><b>{p.a}</b> &amp; <b>{p.b}</b></span>
                <span className="bar" aria-hidden="true"><i style={{ width: `${Math.round(100 * p.seconds / pairs[0].seconds)}%` }} /></span>
                <span className="num">{fmt(p.seconds)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="ep-sub">What happened, in order <span className="note">
        {anyQ
          ? `${matches.size} of ${sections.length} sections mention “${q.trim()}”. The rest are dimmed, not hidden, so the shape of the episode stays.`
          : act
            ? `${actN} of ${sections.length} sections are marked “${act}”. The rest are dimmed, not hidden, so the shape of the episode stays.`
            : `${sections.length} sections. Every one has a summary of what happened, who spoke and who was on camera.`}
      </span></div>
      {actCounts.length > 0 && (
        <div className="ep-actbar" role="group" aria-label="What happens">
          <button type="button" className="act-chip" aria-pressed={!act} onClick={() => setAct(null)}>Everything</button>
          {actCounts.map(([l, n]) => (
            <button key={l} type="button" className={`act-chip ${actClass(l)}`} aria-pressed={act === l}
                    onClick={() => setAct(act === l ? null : l)}>{l} <span className="n">{n}</span></button>
          ))}
        </div>
      )}
      <ol className="ep-outline">
        {sections.map((s) => {
          const m = matches.has(s.ref);
          const heardNames = s.heard.map((p) => p.name);
          const silent = s.seen.map((p) => p.name).filter((n) => !heardNames.includes(n));
          const text = (s.reading ?? "").replace(/\s+/g, " ");
          return (
            <li key={s.ref} id={`sec-${Math.floor(s.start)}`} className={`${m ? "match" : ""}${sel === s.start ? " sel" : ""}${(anyQ && !m) || !hasAct(s) ? " off" : ""}`}>
              <Thumb item={{ ...item(s), seconds: (s.start + s.end) / 2 }} />
              <div className="when">
                <b className="num">{s.from} – {s.until}</b>{Math.round((s.end - s.start) / 60)} min
                {s.section_title ? <span className="ch">{s.section_title}</span> : <span className="ch cont">↳ continues</span>}
                <Activities labels={s.activities} />
              </div>
              <div className="what">
                {text ? <span><ReadingText text={excerpt(text, 260)} marks={marks} mode="phrase" item={item(s)} /></span>
                      : anyRead && <span className="faint">Not read yet.</span>}
                <div className="cast">
                  <Avatars names={heardNames} faces={faces} workspace={workspace} />
                  <span className="names">{heardNames.slice(0, 5).join(", ")}{silent.length ? ` · on camera only: ${silent.slice(0, 3).join(", ")}` : ""}</span>
                </div>
              </div>
              <div className="acts">
                <a className="rs-btn" href={s.action.href} target={s.action.external ? "_blank" : undefined} rel="noopener"><PlayGlyph /> {s.from} <Arrow /></a>
                <button type="button" className="rs-btn ghost" onClick={() => open(item(s))}>{text ? "Full summary" : "Open"}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <Transcript
        workspace={workspace} externalId={externalId} extent={extent}
        chapters={chapters} faces={faces} initial={lines}
        colourOf={(n) => (n && people.includes(n) ? slotText(n) : undefined)}
        seekTo={jump} onReading={setReading} query={q} highlight={who} onlyThem
        windowStart={windowStart} startAt={initialAt}
        currentAt={cursor === null ? null : (found[cursor] ?? null)}
        currentNth={nthOnLine(found, cursor)}
      />
      <p className="rs-endnote"><a className="rs-btn" href={action.href} target={action.external ? "_blank" : undefined} rel="noopener">{action.label} <Arrow /></a></p>
      {/* "start", not "center": 0:00 has nothing above it to centre against */}
      <ToStart onGo={() => goTo(0, "start")} />
    </>
  );
}
