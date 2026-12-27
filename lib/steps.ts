/* While the reader is stepping, the arrows are a counter: the reading
   position is a turn's time and a stop is a line's time, and a turn folds many
   lines, so comparing the two says nothing true. Position decides only after
   the caller clears the cursor on a real scroll gesture. */

/** Seconds of slack: a turn's time and the stop it was reached by are the
 *  same instant, and floating point is not obliged to agree. */
export const EPS = 0.5;

/**
 * @param stops   the times the arrows walk, ascending
 * @param cursor  the stop last stepped to, or null when the reader has moved
 *                the page themselves and position should decide
 */
export function nextStop(stops: number[], cursor: number | null,
                         reading: number, by: number): number | null {
  if (!stops.length) return null;
  // An index left over from a longer list is not a position in this one.
  if (cursor !== null && cursor >= 0 && cursor < stops.length) {
    return ((cursor + by) % stops.length + stops.length) % stops.length;
  }
  if (by > 0) {
    const i = stops.findIndex((s) => s > reading + EPS);
    return i === -1 ? 0 : i;
  }
  let i = -1;
  for (let j = 0; j < stops.length; j++) if (stops[j] < reading - EPS) i = j;
  return i === -1 ? stops.length - 1 : i;
}

/** Which loaded turn a jump should scroll to, or `null` to wait: the caller
 *  must keep the jump pending until more transcript arrives. The first turn is
 *  the answer only when the target precedes a transcript loaded from the top.
 *
 *  @param times    `data-t` of every turn currently on screen, ascending
 */
export function landing(times: number[], target: number, fromTop: boolean,
                        haveWindow: boolean): number | null {
  if (!times.length) return null;
  /* The target's own window must be loaded: the loaded set has holes, so
     "the last turn before the target" can answer from the wrong side of one. */
  if (!haveWindow) return null;
  let best: number | null = null;
  for (let i = 0; i < times.length; i++) if (times[i] <= target + EPS) best = i;
  if (best !== null) return best;
  return fromTop && target < times[0] ? 0 : null;
}

/** Equal times in a row are several occurrences on one line. */
export function nthOnLine(times: number[], cursor: number | null): number {
  if (cursor === null || cursor < 0 || cursor >= times.length) return 0;
  return cursor - times.findIndex((t) => t === times[cursor]);
}
