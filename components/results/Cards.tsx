import Link from "next/link";
import type { Happening, Moment } from "@/lib/api";
import { Activities } from "@/components/Activities";
import {
  anchor, anchorT, fmt, markParts, refSeconds, secEnd, secStart, snippet, youtubeAt,
  type Group,
} from "@/lib/results";
import { Arrow, PlayHere, Thumb, type DrawerItem } from "./Drawer";
import { Clamp } from "./Expandable";
import { ReadingText } from "./ReadingText";

import { Avatars, type Faces } from "./Avatars";
import { ws } from "@/lib/href";
export type { Faces };

/** Shared with the thread timeline, so both mark the phrase by one rule. */
export function Marked({ text, marks, mode }: { text: string; marks: string[]; mode: string }) {
  return <>{markParts(text, marks, mode).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>;
}

export function HitCard({ workspace, g, h, marks, mode, faces, dim }: {
  workspace: string; g: Group; h: Happening; marks: string[]; mode: string; faces: Faces; dim: boolean;
}) {
  const t = refSeconds(h.ref);
  const heard = (h.heard ?? []).map((p) => p.name);
  const seen = (h.seen ?? []).map((p) => p.name).filter((n) => !heard.includes(n));
  const chapter = h.chapter ?? h.section_title ?? null;
  const item: DrawerItem = {
    workspace, external_id: g.external_id, title: g.title, ref: h.ref, seconds: t,
    chapter, span: `${h.section_from} – ${h.section_until}`, reading: h.reading,
    quote: h.quote ? { who: h.quote_who ?? null, who_verified: h.quote_who_verified, text: h.quote, at: h.at } : null,
    heard, seen, faces, action: h.action,
  };
  const cap = (h.on_screen ?? []).map((o) => o.text).find((x) => marks.some((m) => x.toLowerCase().includes(m.toLowerCase())));
  const mins = Math.round((secEnd(h) - secStart(h)) / 60);
  return (
    <article className={`rs-hit${dim ? " dim" : ""}`} id={`hit-${h.ref}`}>
      <Thumb item={item} />
      <div className="rs-hbody">
        <div className="rs-eyebrow">
          {chapter && <span className="rs-chap">{chapter}</span>}
          <span>{h.section_title ? "chapter start" : "segment within the chapter"}</span>
          <Activities labels={h.activities} />
          <span className="rs-span">{h.section_from} – {h.section_until} · {mins} min</span>
        </div>
        {h.reading && <Clamp><ReadingText text={h.reading} marks={marks} mode={mode} item={item} /></Clamp>}
        {h.quote && (
          <blockquote className="rs-quote">
            <span className={`rs-who${h.quote_who ? "" : " rs-unk"}`}>
              {h.quote_who ?? "said"}
              {h.quote_who && h.quote_who_verified === false && <span className="rs-unsure" title="Matched by voice. No one has confirmed it.">?</span>}
            </span>
            <span className="rs-said">“<Marked text={h.quote.trim()} marks={marks} mode={mode} />”</span>
            <a className="rs-at" href={youtubeAt(h.action.href, t)} target={h.action.external ? "_blank" : undefined} rel="noopener">{h.at}</a>
          </blockquote>
        )}
        {cap && (
          <p className="rs-onscreen"><span className="k">on screen</span><span><Marked text={snippet(cap, marks)} marks={marks} mode={mode} /></span></p>
        )}
        <div className="rs-hfoot">
          {heard.length > 0 && <><span className="rs-lbl">heard</span><Avatars names={heard} faces={faces} workspace={workspace} /></>}
          {seen.length > 0 && <><span className="rs-lbl">on screen, silent</span><Avatars names={seen} faces={faces} workspace={workspace} cls="seen" /></>}
          <div className="rs-actions">
            <PlayHere item={item} />
            <a className="rs-btn" href={youtubeAt(h.action.href, t)} target={h.action.external ? "_blank" : undefined} rel="noopener">
              {h.action.provider ?? h.action.label} <Arrow />
            </a>
            <Link prefetch={false} className="rs-btn ghost" href={`${ws(workspace)}/w/${encodeURIComponent(g.external_id)}`}>In episode →</Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function LineCard({ workspace, g, m, marks, mode }: {
  workspace: string; g: Group; m: Moment; marks: string[]; mode: string;
}) {
  const a = anchor(m);
  const t = anchorT(m);
  const item: DrawerItem = {
    workspace, external_id: g.external_id, title: g.title, ref: m.ref, seconds: t,
    chapter: m.chapter, span: null, reading: null,
    quote: a ? { who: a.who, who_verified: a.who_verified, text: a.text, at: a.at } : null,
    heard: a?.who ? [a.who] : [], seen: [], faces: {}, action: m.action,
  };
  return (
    <article className="rs-hit spoken" id={`line-${m.ref}`}>
      <Thumb item={item} />
      <div className="rs-hbody">
        <div className="rs-eyebrow">
          {m.chapter && <span className="rs-chap">{m.chapter}</span>}
          <span>spoken</span>
          <span className="rs-span">{m.position}</span>
        </div>
        {a && (
          <blockquote className="rs-quote">
            <span className={`rs-who${a.who ? "" : " rs-unk"}`}>
              {a.who ?? "unattributed"}
              {a.who && a.who_verified === false && <span className="rs-unsure" title="Matched by voice. No one has confirmed it.">?</span>}
            </span>
            <span className="rs-said">“<Marked text={a.text.trim()} marks={marks} mode={mode} />”</span>
            <a className="rs-at" href={youtubeAt(m.action.href, t)} target={m.action.external ? "_blank" : undefined} rel="noopener">{a.at}</a>
          </blockquote>
        )}
        <div className="rs-hfoot">
          <div className="rs-actions">
            <PlayHere item={item} />
            <a className="rs-btn" href={youtubeAt(m.action.href, t)} target={m.action.external ? "_blank" : undefined} rel="noopener">
              {m.action.provider ?? m.action.label} <Arrow />
            </a>
            <Link prefetch={false} className="rs-btn ghost" href={`${ws(workspace)}/w/${encodeURIComponent(g.external_id)}`}>In episode →</Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function CaptionsOnly({ g }: { g: Group }) {
  const ts = g.caps.map((c) => refSeconds(c.ref));
  const chapters = Array.from(new Set(g.caps.map((c) => c.chapter).filter((c): c is string => !!c)));
  return (
    <div className="rs-capsonly">
      The words appear <b>on screen {g.caps.length} time{g.caps.length === 1 ? "" : "s"}</b>
      {ts.length > 1 && <> between <b>{fmt(Math.min(...ts))}</b> and <b>{fmt(Math.max(...ts))}</b></>}
      {chapters.length > 0 && <> during <i>{chapters.slice(0, 3).join(", ")}{chapters.length > 3 ? ", …" : ""}</i></>}
      , and nobody says them. The captions are marked on the bar above.
    </div>
  );
}
