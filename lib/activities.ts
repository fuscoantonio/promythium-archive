/* An archive chooses its own labels, so a label's color comes from its letters:
   the same on every page, with nothing here naming one. */
export const ACTIVITY_COLORS = 6;

export const actClass = (label: string): string => {
  let h = 0;
  for (const ch of label) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return `act-${h % ACTIVITY_COLORS}`;
};
