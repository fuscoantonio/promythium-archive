import Link from "next/link";
import { hue } from "./SeriesChart";
import { thread, type Thread, type ThreadEpisode, type ThreadMoment } from "@/lib/api";
import { ws } from "@/lib/href";
import { day, excerpt, frameUrl, nounFor } from "@/lib/results";
import { ReadingText } from "./results/ReadingText";
import { Frame } from "./results/Frame";
import { Marked } from "./results/Cards";
import { Face, type Faces } from "./results/Avatars";
import { PlayHere, type DrawerItem } from "./results/Drawer";

type Month = Thread["months"][number];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (m: string) => `${MONTHS[parseInt(m.slice(5, 7), 10) - 1]} ${m.slice(0, 4)}`;
const short = (s: string | null | undefined, n: number) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s ?? "");
const speakerLabel = (n: string) => (n === "~other" ? "everyone else" : n === "?" ? "unattributed" : n);

export function ThreadChart({ t }: { t: Thread }) {
  const months = t.months;
  const peakN = Math.max(1, ...months.map((m) => m.mentions));
  const order = t.speakers.map((s) => s.name);
  const slot = (name: string) => hue(name, order.indexOf(name));
  const top = new Map(t.peaks.slice(0, 3).map((p) => [p.month, p]));
  const firstM = t.first?.date?.slice(0, 7), lastM = t.last?.date?.slice(0, 7);
  const cols = months.length;
  const quiet = new Map(t.quiet.map((q) => [q.from, q]));
  return (
    <figure className="th-chart" aria-label="Lines per month, by who said it">
      <div className="th-plot" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {months.map((m, i) => {
          const peak = top.get(m.month);
          // a callout centred on a bar near an edge would clip; hang it off the edge instead
          const edge = i < cols * 0.14 ? " edge-l" : i > cols * 0.86 ? " edge-r" : "";
          const ep = peak?.episodes[0];
          const label = ep ? (ep.chapter || short(ep.title, 34)) : null;
          const q = quiet.get(m.month);
          return (
            <a key={m.month} href={m.mentions ? `#m-${m.month}` : undefined} className={`th-col${m.mentions ? "" : " quiet"}`}
               title={`${monthName(m.month)}: ${m.mentions} lines in ${m.episodes} episodes`}>
              {peak && label && <span className={`th-callout${edge}`} style={{ ["--n" as string]: `${(m.mentions / peakN) * 100}%` }}><b>{monthName(m.month)}</b> {label}</span>}
              {q && <span className="th-quiet" style={{ width: `calc(${q.months} * 100% + ${q.months - 1} * 2px)` }}>quiet {q.months} months</span>}
              <span className="th-stack" style={{ height: `${Math.max(m.mentions ? 2 : 0, (m.mentions / peakN) * 100)}%` }}>
                {order.filter((n) => m.by_speaker[n]).map((n) => (
                  <i key={n} style={{ flex: m.by_speaker[n], background: slot(n) }} />
                ))}
              </span>
              {(m.month === firstM || m.month === lastM) && <span className="th-mark">{m.month === firstM ? "first" : "latest"}</span>}
            </a>
          );
        })}
      </div>
      <div className="th-axis" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {months.map((m, i) => <span key={m.month}>{(i === 0 || m.month.slice(0, 4) !== months[i - 1].month.slice(0, 4)) ? m.month.slice(0, 4) : ""}</span>)}
      </div>
    </figure>
  );
}

export function ThreadSpeakers({ t, workspace, faces }: { t: Thread; workspace: string; faces: Faces }) {
  const order = t.speakers.map((s) => s.name);
  const total = Math.max(1, t.mentions);
  return (
    <ul className="th-who">
      {t.speakers.map((s) => {
        const anon = s.name === "~other" || s.name === "?";
        const row = (
          <>
            <i className="th-swatch" style={{ background: hue(s.name, order.indexOf(s.name)) }} />
            {anon ? <span className="rs-face sm init">{s.name === "?" ? "?" : "…"}</span>
              : <Face name={s.name} faces={faces} workspace={workspace} link={false} />}
            <span className="th-who-name">{anon ? <i>{speakerLabel(s.name)}</i> : s.name}</span>
            <span className="num faint">{s.mentions} · {Math.round((s.mentions / total) * 100)}%</span>
          </>
        );
        return (
          <li key={s.name}>
            {anon ? <span className="th-who-row">{row}</span>
              : <Link prefetch={false} className="th-who-row" href={`${ws(workspace)}/p/${encodeURIComponent(s.name)}`}>{row}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

export function ThreadTimeline({ t, workspace, faces, noun }: { t: Thread; workspace: string; faces: Faces; noun: string }) {
  const months = Object.keys(t.episodes_by_month).sort();
  const peaks = new Set(t.peaks.slice(0, 5).map((p) => p.month));
  const peakEps = new Map(t.peaks.flatMap((p) => p.episodes.map((e) => [`${p.month}/${e.external_id}`, e] as const)));
  const item = (e: ThreadEpisode, m: ThreadMoment): DrawerItem => ({
    workspace, external_id: e.external_id, title: e.title ?? e.external_id, ref: m.ref, seconds: m.seconds,
    chapter: e.chapter ?? null, span: null, reading: e.reading ?? null,
    quote: m.text ? { who: m.who, text: m.text, at: m.at } : null,
    heard: m.who ? [m.who] : [], seen: [], faces, action: m.action,
  });
  const gapAfter = new Map(t.quiet.map((q) => [prevMonth(q.from), q]));
  return (
    <ol className="th-tl">
      {months.map((m) => {
        const eps = t.episodes_by_month[m];
        const lines = eps.reduce((a, e) => a + e.mentions, 0);
        const isPeak = peaks.has(m);
        const gap = gapAfter.get(m);
        return (
          <li key={m} id={`m-${m}`} className={`th-tl-month${isPeak ? " peak" : ""}`}>
            <div className="th-tl-when"><b>{monthName(m)}</b><span className="num faint">{lines} {lines === 1 ? "line" : "lines"} · {eps.length} {eps.length === 1 ? noun.replace(/s$/, "") : noun}</span>{isPeak && <span className="th-tag">peak</span>}</div>
            <div className="th-tl-body">
              {eps.map((e0) => {
                const e = peakEps.get(`${m}/${e0.external_id}`) ?? e0;
                const first = e.moments[0];
                const shown = isPeak ? e.moments.slice(0, 4) : e.moments.slice(0, 2);
                return (
                  <article key={e.external_id} className="th-ep">
                    {first && <Link prefetch={false} href={`${ws(workspace)}/m/${encodeURIComponent(first.ref)}`} className="th-ep-frame"
                               /* a link whose only child is a decorative image needs its own name */
                               aria-label={`${e.title} at ${first.at}`}><Frame src={frameUrl(workspace, e.external_id, first.seconds)} alt="" /></Link>}
                    <div className="th-ep-main">
                      <div className="th-ep-head">
                        <Link prefetch={false} href={`${ws(workspace)}/w/${encodeURIComponent(e.external_id)}`} className="th-ep-title">{e.title}</Link>
                        <span className="num faint">{day(e.date ?? "")} · {e.mentions}×</span>
                      </div>
                      {e.chapter && <span className="pp-chapter">{e.chapter}</span>}
                      {isPeak && e.reading && <p className="th-reading"><ReadingText text={excerpt(e.reading, 300)} marks={[t.query]} mode="phrase" item={first ? item(e, first) : undefined} /></p>}
                      <ul className="th-moments">
                        {shown.map((mo) => (
                          <li key={mo.ref}>
                            <PlayHere item={item(e, mo)} />
                            <span className="num faint">{mo.at}</span>
                            {mo.who ? <span className="th-mo-who"><Face name={mo.who} faces={faces} workspace={workspace} link={true} /> <Link prefetch={false} href={`${ws(workspace)}/p/${encodeURIComponent(mo.who)}`}><b>{mo.who}</b></Link></span> : null}
                            <span className="th-mo-text"><Marked text={mo.text ?? ""} marks={[t.query]} mode="phrase" /></span>
                          </li>
                        ))}
                        {e.moments.length > shown.length && <li className="faint">+{e.moments.length - shown.length} more in this episode</li>}
                      </ul>
                    </div>
                  </article>
                );
              })}
            </div>
            {gap && <div className="th-tl-gap"><span>quiet for {gap.months} months</span></div>}
          </li>
        );
      })}
    </ol>
  );
}

function prevMonth(m: string): string {
  let y = parseInt(m.slice(0, 4), 10), mo = parseInt(m.slice(5, 7), 10) - 1;
  if (mo === 0) { y -= 1; mo = 12; }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

export async function ThreadCard({ workspace, q, noun, label, heading }: { workspace: string; q: string; noun: string; label?: string; heading?: string }) {
  let t: Thread | null = null;
  try { t = await thread(workspace, q); } catch { t = null; }
  if (!t || !t.mentions || !t.first || !t.last) return null;
  const peakN = Math.max(1, ...t.months.map((m) => m.mentions));
  return (<>
    {heading && <h2 className="rs-h3">{heading}</h2>}
    <Link prefetch={false} href={`${ws(workspace)}/thread?q=${encodeURIComponent(q)}`} className="th-card">
      <span className="th-card-spark" aria-hidden="true">
        {t.months.map((m) => <i key={m.month} style={{ height: `${Math.max(m.mentions ? 8 : 2, (m.mentions / peakN) * 100)}%` }} />)}
      </span>
      <span className="th-card-text">
        <b>{label ?? `“${q}” over the years`}</b>
        <span className="faint">{t.mentions.toLocaleString()} lines · {t.episodes} {nounFor(t.episodes, noun)} · {t.first.date?.slice(0, 4)} → {t.last.date?.slice(0, 4)}</span>
      </span>
      <span className="th-card-go" aria-hidden="true">→</span>
    </Link>
  </>);
}

/* The card's own markup with the text replaced, so its height matches the card by construction and the grid
   does not move when a thread arrives. */
export function ThreadCardSkeleton() {
  return (
    <div className="th-card th-card-wait" aria-hidden="true">
      <span className="th-card-spark skeleton skeleton-fit" />
      <span className="th-card-text">
        <b className="skeleton skeleton-fit" style={{ width: "55%" }}>&nbsp;</b>
        <span className="faint skeleton skeleton-fit" style={{ width: "80%" }}>&nbsp;</span>
      </span>
      <span className="th-card-go">&nbsp;</span>
    </div>
  );
}
