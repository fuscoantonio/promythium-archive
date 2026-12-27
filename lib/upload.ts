/* The server route refuses past `PICTURE_MAX_BYTES` twice: by the declared length, and by the bytes
   that actually arrive, because a chunked upload declares no length and a declared one is only a claim. */

export const PICTURE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
/* the long edge a picture is shrunk to before it is sent: the api's decode
   works at 448 px and its encoder at 224, so this loses nothing it reads */
export const PICTURE_EDGE = 1280;

export function declaredTooLarge(header: string | null, cap: number): boolean {
  if (header === null) return false;
  const n = Number(header);
  return !Number.isFinite(n) || n > cap;
}

/* Stops READING at the cap, so an endless body costs `cap` bytes, not all of itself. */
export async function readCapped(
  body: ReadableStream<Uint8Array> | null, cap: number,
): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > cap) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

export function shrunk(width: number, height: number, edge = PICTURE_EDGE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= edge) return { width, height };
  const k = edge / long;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
