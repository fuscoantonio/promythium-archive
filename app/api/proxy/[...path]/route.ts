import { NextRequest } from "next/server";

const BASE = process.env.PROMYTHIUM_API ?? "http://127.0.0.1:8000";

/* A redirect is passed through, not followed: `/frame` and `/crop` answer with a
   302 to where the bytes live, and following it would pull every thumbnail
   through this process. */
/* The api is bound to loopback, so whatever this route forwards is public:
   only these second segments (after the workspace) are let through. */
const ALLOWED = new Set(["content", "crop", "frame", "moment", "search"]);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  // An encoded `..` survives Next's own normalisation and would resolve upstream.
  if (path.some((p) => p === "." || p === ".." || p.includes("/") || p.includes("\\"))) {
    return new Response(null, { status: 404 });
  }
  if (path.length < 2 || !ALLOWED.has(path[1])) {
    return new Response(null, { status: 404 });
  }
  const url = `${BASE}/api/${path.join("/")}${req.nextUrl.search}`;
  /* A page of pictures asks for many at once, and a kept-alive connection the service has just closed fails
     the first request that reuses it. Reads are safe to ask again. */
  const ask = () => fetch(url, { next: { revalidate: 300 }, redirect: "manual" });
  const res = await ask().catch(ask);
  const location = res.headers.get("location");
  if (location && res.status >= 300 && res.status < 400) {
    return new Response(null, {
      status: 302,
      headers: { location, "cache-control": res.headers.get("cache-control") ?? "public, max-age=3600" },
    });
  }
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") ?? "application/json" },
  });
}
