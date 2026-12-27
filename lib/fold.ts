import type { Line } from "@/lib/api";

/* A SHORT unnamed run leads the following named turn, as its own `named: false` run the caller dims:
   attribution boundaries fall mid-sentence, so such a run is almost always the opening of the next
   speaker's sentence. A LONG run is real unattributed speech and stands alone. A fragment at an
   excerpt's trailing edge has no following turn, so it flushes alone. */

/** An unnamed run longer than this stands alone instead of leading a turn. */
export const LEAD_CHARS = 90;

export type Piece = { t: number; text: string; named: boolean };
export type Block = {
  who: string | null; who_verified?: boolean | null; t: number; at: string;
  action?: Line["action"]; pieces: Piece[];
  /** true when ANY line folded in here was the one the caller anchored on: folding must not lose it. */
  anchor?: boolean;
};

export const blockText = (b: Block) => b.pieces.map((p) => p.text).join(" ");

export function foldRuns(rows: Line[], leadChars: number = LEAD_CHARS): Block[] {
  const out: Block[] = [];
  let waiting: Piece[] = [];
  let waitingAt: Line | null = null;
  let waitingAnchor = false;
  const shortEnough = (ps: Piece[]) =>
    ps.reduce((n, p) => n + p.text.length, 0) <= leadChars;
  const flushAlone = () => {
    if (!waiting.length || !waitingAt) return;
    out.push({ who: null, who_verified: null, t: waitingAt.t, at: waitingAt.at,
               action: waitingAt.action, pieces: waiting, anchor: waitingAnchor });
    waiting = []; waitingAt = null; waitingAnchor = false;
  };
  for (const l of rows) {
    if (l.who === null) {
      if (!waiting.length) waitingAt = l;
      waitingAnchor = waitingAnchor || !!l.anchor;
      waiting.push({ t: l.t, text: l.text, named: false });
      if (!shortEnough(waiting)) flushAlone();
      continue;
    }
    const cur = out[out.length - 1];
    const lead = waiting.length && shortEnough(waiting) ? waiting : null;
    if (!lead) flushAlone();
    const piece = { t: l.t, text: l.text, named: true };
    if (!lead && cur && cur.who === l.who) {
      cur.pieces.push(piece);
      cur.anchor = cur.anchor || !!l.anchor;
    } else {
      const head = lead && waitingAt ? waitingAt : l;
      out.push({ who: l.who, who_verified: l.who_verified, t: head.t, at: head.at,
                 action: head.action, pieces: [...(lead ?? []), piece],
                 anchor: (lead ? waitingAnchor : false) || !!l.anchor });
    }
    waiting = []; waitingAt = null; waitingAnchor = false;
  }
  flushAlone();
  return out;
}

/** Only what the chosen voices actually said: the unnamed runs folded in for readability come back out. */
export function onlyVoices(blocks: Block[], chosen: Set<string>): Block[] {
  return blocks
    .filter((b) => b.who !== null && chosen.has(b.who))
    .map((b) => ({ ...b, pieces: b.pieces.filter((p) => p.named) }))
    .filter((b) => b.pieces.length > 0);
}
