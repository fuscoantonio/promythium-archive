/* The only place the api's modalities are translated into this site's words
   ("heard", "on camera"); the api stays medium-neutral. */

export type Channel = {
  contents: number;
  extent?: Record<string, number>;
  /* contents reached through THIS channel where another was observed at all */
  in_contents_with?: Record<string, number>;
};

/* modality (or a `+`-joined intersection of them) -> what was reached */
export type Presence = Record<string, Channel>;

export const HEARD = ["speech", "voice"] as const;
export const SEEN = ["face"] as const;

const key = (mods: readonly string[]) => [...new Set(mods)].sort().join("+");

/* Contents reached through ANY of these channels, by inclusion-exclusion over
   the `+`-joined intersection keys the api wrote. */
export function contentsThrough(p: Presence | null | undefined,
                                ...mods: readonly string[]): number {
  if (!p) return 0;
  const live = [...new Set(mods)].filter((m) => m in p);
  let total = 0;
  const walk = (start: number, picked: string[]) => {
    if (picked.length) {
      const k = picked.length === 1 ? picked[0] : key(picked);
      const n = p[k]?.contents ?? 0;
      total += (picked.length % 2 ? 1 : -1) * n;
    }
    for (let i = start; i < live.length; i++) walk(i + 1, [...picked, live[i]]);
  };
  walk(0, []);
  return total;
}

/* No inclusion-exclusion here: extents of different channels are different
   measurements, so they add. */
export function extentThrough(p: Presence | null | undefined, unit: string,
                              ...mods: readonly string[]): number {
  if (!p) return 0;
  let total = 0;
  for (const m of new Set(mods)) total += p[m]?.extent?.[unit] ?? 0;
  return total;
}

export const heardIn = (p?: Presence | null) => contentsThrough(p, ...HEARD);
export const seenIn = (p?: Presence | null) => contentsThrough(p, ...SEEN);

export const seenAndHeardIn = (p?: Presence | null) =>
  heardIn(p) + seenIn(p) - contentsThrough(p, ...HEARD, ...SEEN);

export const onScreenSilentIn = (p?: Presence | null) =>
  Math.max(0, seenIn(p) - seenAndHeardIn(p));

/* Scoped by `in_contents_with`: without video, "heard but never seen" would be
   every episode, a processing gap rather than a finding. */
export function heardOffScreenIn(p?: Presence | null): number {
  if (!p) return 0;
  let withPictures = 0;
  for (const m of HEARD) {
    for (const f of SEEN) {
      withPictures = Math.max(withPictures, p[m]?.in_contents_with?.[f] ?? 0);
    }
  }
  return Math.max(0, withPictures - seenAndHeardIn(p));
}

/* ONE channel, not both: a diarized turn and the transcript segment cut from it
   cover the same audio, so adding the two extents counts every hour twice. */
export function hoursHeard(p?: Presence | null): number {
  for (const m of HEARD) {
    const s = p?.[m]?.extent?.seconds;
    if (s) return Math.round((s / 3600) * 10) / 10;
  }
  return 0;
}

const WORDS: Record<string, string> = {
  speech: "heard", voice: "heard", face: "on camera",
  text: "on screen as text", image: "pictured",
};
export const wordFor = (modality: string) => WORDS[modality] ?? modality;

export function rankBy(maps: Record<string, Presence> | null | undefined,
                       count: (p: Presence) => number, limit: number) {
  return Object.entries(maps ?? {})
    .map(([name, p]) => ({ name, contents: count(p) }))
    .filter((r) => r.contents > 0)
    .sort((a, b) => b.contents - a.contents || a.name.localeCompare(b.name))
    .slice(0, limit);
}
