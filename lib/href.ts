/* The default workspace drops the `/{workspace}` prefix from every URL: `ws()` is "" for it and `home()` is "/".
   The middleware matches on the way in. */
export const DEFAULT_WORKSPACE = process.env.NEXT_PUBLIC_DEFAULT_WORKSPACE ?? "";
export const ws = (slug: string): string => (slug === DEFAULT_WORKSPACE ? "" : `/${slug}`);
export const home = (slug: string): string => ws(slug) || "/";
