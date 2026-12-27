"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { initials } from "@/lib/results";
import { VIA_LABEL, type Via } from "@/lib/api";

export type RosterEntry = { name: string; face: string | null; hours: number };

/* Each dropdown is unmounted when closed, so none of a thousand-person roster
   is in the DOM until someone opens it. */
export function FilterBar({ roster, years }: { roster: RosterEntry[]; years: [number, number] }) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const active = !!(params.get("who") || params.get("from") || params.get("to"));
  const clear = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("who"); p.delete("from"); p.delete("to");
    router.push(`${path}${p.size ? `?${p}` : ""}`, { scroll: false });
  };
  return (
    <div className="sb-filters">
      <VoicesFilter roster={roster} />
      <YearsFilter years={years} />
      {active && <button type="button" className="sb-clear" onClick={clear}>clear filters</button>}
    </div>
  );
}

function useDropdown() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onDown);
    return () => { removeEventListener("keydown", onKey); removeEventListener("pointerdown", onDown); };
  }, [open]);
  return { open, setOpen, box };
}

function useUrlFilters() {
  const router = useRouter();
  const params = useSearchParams();
  const path = usePathname();
  // A plain flag, not a React transition: a push inside startTransition sat
  // pending indefinitely on the search page.
  const [pending, setPending] = useState(false);
  const paramsKey = params.toString();
  useEffect(() => { setPending(false); }, [paramsKey]);
  const who = [...new Set((params.get("who") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  const v = params.get("via");
  const via: Via = v === "seen" || v === "either" ? v : "heard";
  const yr = (v: string | null) => { const n = Number(v); return v && Number.isInteger(n) ? n : undefined; };
  const from = yr(params.get("from")), to = yr(params.get("to"));
  const push = (edit: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    edit(p);
    p.delete("page");
    p.delete("more");
    setPending(true);
    router.push(`${path}${p.size ? `?${p}` : ""}`, { scroll: false });
  };
  return { who, via, from, to, push, pending };
}


/** `channels` off drops the channel choice, where only who was heard is
 *  known. */
export function VoicesFilter({ roster, channels = true, label = "People", none = "everyone" }: {
  roster: RosterEntry[]; channels?: boolean; label?: string;
  /* what the button says with nobody picked; empty says nothing */
  none?: string;
}) {
  const { who, via, push, pending } = useUrlFilters();
  const { open, setOpen, box } = useDropdown();
  const setWho = (next: string[]) => push((p) => { if (next.length) p.set("who", next.join(",")); else p.delete("who"); });
  const setVia = (next: Via) => push((p) => { if (next === "heard") p.delete("via"); else p.set("via", next); });
  return (
    <div className={`sb-ctl${pending ? " working" : ""}`} ref={box}>
      <button type="button" className="sb-btn" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)}>
        <span className="k">{label}</span>
        {(who.length > 0 || none) && <b>{who.length ? who.join(", ") : none}</b>}
        {who.length > 0 && via !== "heard" && <span className="via">{VIA_LABEL[via]}</span>}
        <span className="chev" aria-hidden="true">▾</span>
      </button>
      {open && <VoicesMenu roster={roster} who={who} setWho={setWho} via={via} setVia={channels ? setVia : undefined} />}
    </div>
  );
}

export function YearsFilter({ years }: { years: [number, number] }) {
  const { from, to, push, pending } = useUrlFilters();
  const { open, setOpen, box } = useDropdown();
  const setYears = (f?: number, t?: number) => push((p) => {
    if (f && t && f > t) [f, t] = [t, f];
    if (f) p.set("from", String(f)); else p.delete("from");
    if (t) p.set("to", String(t)); else p.delete("to");
  });
  const label = from && to ? (from === to ? String(from) : `${from}–${to}`) : from ? `${from} on` : to ? `up to ${to}` : "any year";
  return (
    <div className={`sb-ctl${pending ? " working" : ""}`} ref={box}>
      <button type="button" className="sb-btn" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <span className="k">Years</span>
        <b>{label}</b>
        <span className="chev" aria-hidden="true">▾</span>
      </button>
      {open && <YearsMenu years={years} from={from} to={to} setYears={setYears} />}
    </div>
  );
}

const SHOW = 60;

function VoicesMenu({ roster, who, setWho, via, setVia }: {
  roster: RosterEntry[]; who: string[]; setWho: (n: string[]) => void; via: Via; setVia?: (v: Via) => void;
}) {
  const [find, setFind] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const needle = find.trim().toLowerCase();
  const match = (p: RosterEntry) => !needle || p.name.toLowerCase().includes(needle);
  const chosen = roster.filter((p) => who.includes(p.name) && match(p));
  const rest = roster.filter((p) => !who.includes(p.name) && match(p));
  const rows = [...chosen, ...rest.slice(0, Math.max(0, SHOW - chosen.length))];
  const hidden = chosen.length + rest.length - rows.length;
  const toggle = (name: string) => setWho(who.includes(name) ? who.filter((n) => n !== name) : [...who, name]);

  return (
    <div className="sb-menu" role="dialog" aria-label="Only results with these people">
      {/* a line is spoken, so under "on camera" the speech source is not asked */}
      {setVia && <div className="sb-via" role="group" aria-label="Heard or on camera">
        {(["heard", "seen", "either"] as Via[]).map((v) => (
          <button key={v} type="button" aria-pressed={via === v} onClick={() => setVia(v)}>{VIA_LABEL[v]}</button>
        ))}
      </div>}
      <div className="sb-find">
        <input ref={input} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a person"
               aria-label="Find a person" autoComplete="off" spellCheck={false} />
        {who.length > 0 && <button type="button" className="sb-clear" onClick={() => setWho([])}>clear</button>}
      </div>
      <div className="sb-list" role="listbox" aria-multiselectable="true">
        {rows.map((p) => (
          <button key={p.name} type="button" role="option" className="sb-row" aria-selected={who.includes(p.name)}
                  onClick={() => toggle(p.name)}>
            {p.face
              // eslint-disable-next-line @next/next/no-img-element
              ? <img className="sb-face" src={p.face} alt="" />
              : <span className="sb-face init">{initials(p.name)}</span>}
            <span className="name">{p.name}</span>
            <span className="h">{p.hours >= 1 ? `${Math.round(p.hours)} h` : `${Math.max(1, Math.round(p.hours * 60))} min`}</span>
            <span className="tick" aria-hidden="true">{who.includes(p.name) ? "✓" : ""}</span>
          </button>
        ))}
        {rows.length === 0 && <p className="sb-none">Nobody by that name is heard in the archive.</p>}
        {hidden > 0 && <p className="sb-none">{hidden} more. Keep typing to narrow.</p>}
      </div>
    </div>
  );
}

function YearsMenu({ years, from, to, setYears }: { years: [number, number]; from?: number; to?: number; setYears: (f?: number, t?: number) => void }) {
  const all: number[] = [];
  for (let y = years[0]; y <= years[1]; y++) all.push(y);
  const opt = (v: string) => (v ? Number(v) : undefined);
  return (
    <div className="sb-menu sb-years" role="dialog" aria-label="Only episodes from these years">
      <label>from
        <select value={from ?? ""} onChange={(e) => setYears(opt(e.target.value), to)}>
          <option value="">any</option>
          {all.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label>to
        <select value={to ?? ""} onChange={(e) => setYears(from, opt(e.target.value))}>
          <option value="">any</option>
          {all.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      {(from || to) && <button type="button" className="sb-clear" onClick={() => setYears(undefined, undefined)}>clear</button>}
    </div>
  );
}
