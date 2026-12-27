/* Server and client must produce the same string or React discards the tree,
   and `toLocaleString()` differs by locale, so one locale is pinned. */
const GROUPED = new Intl.NumberFormat("en-US");

export const num = (n: number) => GROUPED.format(n);

/* Hours and shares keep one decimal without picking up a locale's separator. */
export const dec = (n: number, places = 1) => n.toFixed(places);

/* Under an hour and a half, minutes: a short week is not "0 hours". */
export const showLength = (secs: number): string => {
  const [n, unit] = secs < 5400 ? [Math.round(secs / 60), "minute"] : [Math.round(secs / 3600), "hour"];
  return `${num(n)} ${unit}${n === 1 ? "" : "s"}`;
};
