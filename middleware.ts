import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_WORKSPACE } from "@/lib/href";

/* Extensions named, not "a dot in the last segment": a moment ref such as `@3779.53` is a page. */
const ASSET = /\.(ico|png|jpe?g|gif|svg|webp|avif|txt|xml|json|js|css|map|woff2?|webmanifest)$/i;
const notPage = (p: string) => p.startsWith("/api/") || p.startsWith("/_next/") || ASSET.test(p);

export function middleware(req: NextRequest) {
  const D = DEFAULT_WORKSPACE;
  const url = req.nextUrl.clone();
  const p = url.pathname;
  if (!D) return NextResponse.next();
  if (p === `/${D}` || p.startsWith(`/${D}/`)) {
    url.pathname = p.slice(D.length + 1) || "/";
    return NextResponse.redirect(url, 308);
  }
  if (notPage(p)) return NextResponse.next();
  url.pathname = p === "/" ? `/${D}` : `/${D}${p}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
