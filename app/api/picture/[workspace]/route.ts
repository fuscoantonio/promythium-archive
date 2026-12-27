import { NextRequest } from "next/server";
import { PICTURE_MAX_BYTES, PICTURE_TYPES, declaredTooLarge, readCapped } from "@/lib/upload";

const BASE = process.env.PROMYTHIUM_API ?? "http://127.0.0.1:8000";

/* The only POST the site forwards, and only to the workspace's scenes/image. The cap is held here too
   because this process buffers the body. The visitor's address is passed on so each picture counts
   against that visitor's limit, not this server's. */
const SHAPE = /^[a-z0-9][a-z0-9-]{0,63}$/;

const refuse = (status: number, detail: string) =>
  Response.json({ detail }, { status });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ workspace: string }> },
) {
  const { workspace } = await params;
  if (!SHAPE.test(workspace)) return new Response(null, { status: 404 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!PICTURE_TYPES.has(type)) return refuse(415, "send a JPEG, PNG or WebP picture");
  if (declaredTooLarge(req.headers.get("content-length"), PICTURE_MAX_BYTES)) {
    return refuse(413, "that picture is too large");
  }
  const bytes = await readCapped(req.body, PICTURE_MAX_BYTES);
  if (bytes === null) return refuse(413, "that picture is too large");

  const headers: Record<string, string> = { "content-type": type };
  const visitor = req.headers.get("cf-connecting-ip");
  if (visitor) headers["cf-connecting-ip"] = visitor;
  const limit = req.nextUrl.searchParams.get("limit") ?? "36";
  const res = await fetch(
    `${BASE}/api/${workspace}/scenes/image?${new URLSearchParams({ limit })}`,
    { method: "POST", body: bytes, headers, cache: "no-store", signal: AbortSignal.timeout(30_000) },
  );
  const out: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  const retry = res.headers.get("retry-after");
  if (retry) out["retry-after"] = retry;
  return new Response(res.body, { status: res.status, headers: out });
}
