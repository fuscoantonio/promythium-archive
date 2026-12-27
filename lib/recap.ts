/* The api refuses a wider range. */
export const MAX_DAYS = 62;

export type PeriodKind = "week" | "month" | "dates";
export type Period = { kind: PeriodKind; from: string; to: string; days: number;
                       /* set when the dates asked for had to be changed */
                       note?: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const valid = (s: string | undefined): s is string =>
  !!s && ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
  && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);


/* Never later than today: a period that ended on the calendar's today would open on an empty day
   whenever the show has not aired yet. */
export function anchorDay(published: (string | null | undefined)[], today: string): string {
  let best = "";
  for (const p of published) {
    const d = (p ?? "").slice(0, 10);
    if (valid(d) && d <= today && d > best) best = d;
  }
  return best || today;
}

/* Weeks start on Monday, as the show's own do: a weekend episode closes its week. */
export const mondayOf = (iso: string): string => {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return addDays(iso, -((dow + 6) % 7));
};

/* The week when the URL asks for nothing: from the Monday of the newest episode's week to that
   episode. Dates when it names them, put in order and held to the api's cap. */
export function periodOf(sp: { period?: string; from?: string; to?: string }, anchor: string): Period {
  const dates = sp.period === "dates" || (!sp.period && (valid(sp.from) || valid(sp.to)));
  if (!dates) {
    if (sp.period === "month") return { kind: "month", from: addDays(anchor, -29), to: anchor, days: 30 };
    const from = mondayOf(anchor);
    return { kind: "week", from, to: anchor, days: daysBetween(from, anchor) + 1 };
  }
  let to = valid(sp.to) ? sp.to : anchor;
  let from = valid(sp.from) ? sp.from : addDays(to, -6);
  if (from > to) [from, to] = [to, from];
  let note: string | undefined;
  if (daysBetween(from, to) + 1 > MAX_DAYS) {
    from = addDays(to, -(MAX_DAYS - 1));
    note = `A recap covers at most ${MAX_DAYS} days, so this one starts on ${from}.`;
  }
  return { kind: "dates", from, to, days: daysBetween(from, to) + 1, note };
}

export type Pt = { text: string; activities?: string[]; heard?: { name: string }[] };

/* A point carries no chapter, so its words are what there is. "wrap up" and "donation" also match
   real bits (a game that wrapped up, a novelty cheque) and are deliberately not used. */
export const isSuperChat = (p: Pt): boolean => /\bsuper ?chats?\b/i.test(p.text);

/* People are ALL of them ("with A and B" is the stretch they are both in); what happens is
   ANY of them, as in search. */
export function keepPoint(p: Pt, who: string[], what: string[], skip: boolean): boolean {
  if (skip && isSuperChat(p)) return false;
  if (who.length) {
    const there = new Set((p.heard ?? []).map((h) => h.name));
    if (!who.every((n) => there.has(n))) return false;
  }
  if (what.length && !(p.activities ?? []).some((a) => what.includes(a))) return false;
  return true;
}

export function heardCounts(points: Pt[]): [string, number][] {
  const n = new Map<string, number>();
  for (const p of points) for (const h of new Set((p.heard ?? []).map((x) => x.name))) n.set(h, (n.get(h) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function labelCounts(points: Pt[]): [string, number][] {
  const n = new Map<string, number>();
  for (const p of points) for (const a of p.activities ?? []) n.set(a, (n.get(a) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const at = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
export const weekday = (iso: string) => DOW[at(iso).getUTCDay()];
/* "31 Aug" */
export const dayMonth = (iso: string) => `${at(iso).getUTCDate()} ${MON[at(iso).getUTCMonth()]}`;
/* "Mon 31 Aug" */
export const dayShort = (iso: string) => `${weekday(iso)} ${dayMonth(iso)}`;

/* Said from today, so the name never claims a week it is not. */
export const weekName = (from: string, today: string): string => {
  const now = mondayOf(today);
  if (from === now) return "This week";
  if (from === addDays(now, -7)) return "Last week";
  return `Week of ${dayMonth(from)}`;
};

/* "3 h 54 m", or "48 min" under an hour */
export const hm = (secs: number): string => {
  const m = Math.round(secs / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m` : `${m} min`;
};

/* A quote as the threads show it: the reading's `(t=…)` citations out, since
   the quote carries its own moment link. */
export const plainQuote = (s: string): string =>
  s.replace(/\s*\(t\s*=[^)]*\)?/g, "").replace(/\s+/g, " ").trim();

/* Drops the "(September 2026)" the lore adds to tell one year's event from another's: beside the
   period's dates it is said twice. */
export const threadName = (name: string): string =>
  name.replace(/\s*\((?:[^()]*\b(?:19|20)\d\d)\)\s*$/, "") || name;
