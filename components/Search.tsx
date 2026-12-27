"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ws, home } from "@/lib/href";
import { shouldRun } from "@/lib/once";

// how long a search may take before the router is presumed to have dropped it
export const RESCUE_MS = 15000;
// pixels of scroll in one direction before the phone's bar hides or returns
export const HIDE_STEP = 8;

export const MODES = {
  similar: {
    // the wire word stays `similar` because every shared link carries it
    label: "description",
    hint: "Describe the moment in your own words: it finds what is closest in meaning, even with none of your words in it.",
    tip: "Compares your whole phrase by meaning with what was said and what happened, so it can find a moment that shares none of your words. Weaker for names: use words for those.",
  },
  words: {
    label: "words",
    hint: "Every word must appear, in any order. Typos forgiven.",
    tip: "Every word must appear somewhere in the moment, in any order. Best when you remember the words but not the sentence.",
  },
  exact: {
    label: "exact",
    hint: "This exact wording, in this exact order. No typos.",
    tip: "This exact wording, in this exact order. No near misses. Best for quoting a line you are sure of.",
  },
} as const;

export type Mode = keyof typeof MODES;

/* One entry per surface, keyed by its path segment, so the route, placeholder,
   modes and hint cannot be half-updated. Each surface names its own default
   mode: a vector search has no idea what a name is. */
const SURFACES = {
  "": {
    placeholder: "A name, a line, a bit that happened",
    modes: ["words", "similar", "exact"] as Mode[],
    defaultMode: "words" as Mode,
    hint: (m: Mode) =>
      m === "similar"
        ? <><b>Description</b> matches by meaning: describe the moment, and it finds what was said and what happened closest to it, even with none of your words in it. Weaker for names: use <b>words</b> for those.</>
        : m === "exact"
          ? <><b>Exact</b> demands this wording, in this order, across what was said, what happened and what was on screen. No typos.</>
          : <><b>Words</b> looks for every word, in any order, across what was said, what happened and what was on screen. Typos forgiven. Use <b>description</b> when you remember the bit but not the words.</>,
  },
  onscreen: {
    placeholder: "Text that appeared on screen",
    modes: ["words", "exact"] as Mode[],
    defaultMode: "words" as Mode,
    hint: (m: Mode) =>
      `${MODES[m].hint} Read off the video by OCR, so expect noise. There is no "description" here: none of this text is embedded.`,
  },
  scenes: {
    placeholder: "Describe what is in the picture",
    modes: [] as Mode[],
    defaultMode: "similar" as Mode,
    hint: () =>
      "Searches the picture itself, not the words. Describe an object, a place or an action, or paste or drop a screenshot to find the moment it came from.",
  },
  thread: {
    placeholder: "A name, a bit, a phrase, to follow over the years",
    modes: [] as Mode[],
    defaultMode: "words" as Mode,
    hint: () =>
      "Every line that says it, whole words only, laid out over the life of the show. One phrase at a time; typos are not forgiven here.",
  },
  happened: {
    placeholder: "A name, a bit, a thing that happened",
    modes: ["words", "similar", "exact"] as Mode[],
    defaultMode: "words" as Mode,
    hint: (m: Mode) =>
      m === "similar"
        ? "Describe the moment: every segment is ranked by how close its summary is to your description, even with none of your words in it."
        : `${MODES[m].hint} Looks through the summary of what happened in every segment, so a name or a thing finds every place it came up.`,
  },
} as const;

type SurfaceKey = keyof typeof SURFACES;

function surfaceOf(pathname: string): SurfaceKey {
  const last = pathname.split("/").filter(Boolean).pop() ?? "";
  return (last in SURFACES ? last : "") as SurfaceKey;
}

/* `filters` and `accessory` are slots the page renders, so this client
   component knows nothing of rosters and the input is interactive before the
   controls have streamed in. */
export function Search({ workspace, filters, accessory }: {
  workspace: string; filters?: React.ReactNode; accessory?: React.ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  // Until effects have run a submit is left to the browser's plain GET: React
  // attaches `onSubmit` before the router is ready, and such a submit was swallowed.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  /* On a phone the bar slides away while the reader scrolls down and returns on
     scroll up. Only the narrow-screen CSS acts on `away`. */
  const bar = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY, dy = y - last;
      if (Math.abs(dy) < HIDE_STEP) return;
      last = y;
      const using = bar.current?.contains(document.activeElement);
      setAway(dy > 0 && y > (bar.current?.offsetHeight ?? 0) && !using);
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  const where = surfaceOf(pathname);
  const surface = SURFACES[where];
  const mode = (params.get("mode") ?? surface.defaultMode) as Mode;

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  /* Any change of address answers the rescue timer's question, so it is
     dropped; left running it dragged a reader who had moved on back to the search. */
  const rescue = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (rescue.current) clearTimeout(rescue.current); }, []);
  useEffect(() => {
    if (rescue.current) clearTimeout(rescue.current);
    rescue.current = null;
  }, [pathname, params]);

  // Text typed before hydration is in the box but not in state: adopt it on mount.
  useEffect(() => {
    const typed = input.current?.value ?? "";
    if (typed && !params.get("q")) setQ(typed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName);
      if ((e.key === "/" && !typing) || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    addEventListener("keydown", focus);
    return () => removeEventListener("keydown", focus);
  }, []);

  const go = (over: Record<string, string>) => {
    // the box is the truth, not the state: see the mount effect above
    if ("q" in over) over = { ...over, q: (input.current?.value ?? over.q).trim() };
    if ("q" in over && !over.q) return;
    const next = new URLSearchParams();
    const values = { q, mode, speaker: params.get("speaker") ?? "",
                     who: params.get("who") ?? "", src: params.get("src") ?? "",
                     from: params.get("from") ?? "", to: params.get("to") ?? "",
                     sort: params.get("sort") ?? "", ...over };
    for (const [k, v] of Object.entries(values)) if (v) next.set(k, v);
    // A surface with no modes drops it, or a shared link claims a setting that
    // page does not have.
    if (!surface.modes.length) next.delete("mode");
    const target = `${where ? `${ws(workspace)}/${where}` : home(workspace)}?${next}`;
    /* `pending` clears when the transition settles, however it settled, so a
       failed search can never lock the box until reload. */
    const showing = `${location.pathname}${location.search}`;
    if (!shouldRun(target, showing, pending)) return;
    startTransition(() => { router.push(target); });
    // The router is not trusted to arrive: if the address has not moved within
    // RESCUE_MS, navigate fully. A short delay threw away every merely slow search.
    if (rescue.current) clearTimeout(rescue.current);
    rescue.current = setTimeout(() => {
      rescue.current = null;
      if (`${location.pathname}${location.search}` === showing) location.assign(target);
    }, RESCUE_MS);
  };

  return (
    <div className={`searchbar${away ? " away" : ""}`} ref={bar} onFocus={() => setAway(false)}>
      <div className="wrap">
        {/* method/action/name make the form work before hydration too */}
        <form role="search" method="get" action={where ? `${ws(workspace)}/${where}` : home(workspace)}
              onSubmit={(e) => { if (!ready) return; e.preventDefault(); go({ q }); }}>
          <label className={`field${pending ? " working" : ""}`}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
              <path d="M11 11l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              name="q" ref={input} value={q} onChange={(e) => setQ(e.target.value)}
              placeholder={surface.placeholder}
              aria-label="Search" autoComplete="off" spellCheck={false}
            />
            {surface.modes.length > 0 && <input type="hidden" name="mode" value={mode} />}
            {pending && <span className="spinner" aria-hidden="true" />}
            {accessory}
            {surface.modes.length > 0 && (
              <span className="modes" role="group" aria-label="How to match">
                {surface.modes.map((id) => (
                  <button key={id} type="button" data-tip={MODES[id].tip}
                          aria-pressed={id === mode} onClick={() => go({ mode: id })}>
                    {MODES[id].label}
                  </button>
                ))}
              </span>
            )}
          </label>
        </form>
        <div className="sb-more">
          <div>
            {where === "" && filters}
            <p className="hint" aria-live="polite">
              {pending && <span className="working-note">Searching… </span>}
              {surface.hint(mode)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
