/** Insensitive to a trailing slash and to parameter order. */
export function targetKey(url: string): string {
  const [rawPath, rawQuery = ""] = url.split("?");
  const path = rawPath.replace(/\/+$/, "") || "/";
  if (!rawQuery) return path;
  const p = new URLSearchParams(rawQuery);
  const pairs = [...p.entries()].filter(([, v]) => v !== "").sort(
    (a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  return pairs.length ? `${path}?${new URLSearchParams(pairs)}` : path;
}

/** `busy` is whether the previous one has settled, not whether it
 *  succeeded. */
export function shouldRun(requested: string, showing: string, busy: boolean): boolean {
  if (busy) return false;
  return targetKey(requested) !== targetKey(showing);
}
