import { CREDIT, THEME } from "@/lib/site";
import { ImageResponse } from "next/og";
import { moment } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { turns } from "@/components/Card";

/* A route, not Next's `opengraph-image` convention: behind the default-workspace
   rewrite that convention builds the og:image URL with the ref encoded twice.
   The frame is fetched and inlined here so the renderer never learns a storage host. */
export const revalidate = 3600;
export const SIZE = { width: 1200, height: 630 };
const size = SIZE;

const BASE = process.env.PROMYTHIUM_API ?? "http://127.0.0.1:8000";
/* The dark side of the site's palette, written out because the renderer reads no stylesheet: test/themes.mjs holds
   them to globals.css. */
const GREEN = { accent: "#46D392", ground: "#0F1214", raised: "#1B2022", glow: "#14201A" };
const PALETTES: Record<string, typeof GREEN> = {
  violet: { accent: "#C4A5FD", ground: "#0E0B14", raised: "#1E1929", glow: "#1C1430" },
  amber: { accent: "#F0B35A", ground: "#111112", raised: "#202023", glow: "#241C10" },
};
const { accent: ACCENT, ground: GROUND, raised: RAISED, glow: GLOW } = PALETTES[THEME ?? ""] ?? GREEN;
const INK = "#E7EBE8", MUTED = "#8A9498";

async function inline(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { redirect: "follow", next: { revalidate: 3600 } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return `data:${res.headers.get("content-type")};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export async function GET(_req: Request, { params }: { params: Promise<{ workspace: string; ref: string }> }) {
  const { workspace, ref } = await params;
  const [m, faces] = await Promise.all([
    moment(workspace, decodeURIComponent(ref)).catch(() => null),
    // the one face map, so a shared card shows the same face for a speaker as the site
    faceMap(workspace).catch((): Record<string, string> => ({})),
  ]);
  const credit = CREDIT ?? "";
  if (!m) {
    return new ImageResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: GROUND, color: MUTED, fontSize: 40 }}>
        {credit}
      </div>, size);
  }
  // A segment can be three words long, so the quote grows with what the same
  // voice said next, until it reads as a sentence or the speaker changes.
  const at0 = Math.max(0, m.lines.findIndex((l) => l.anchor));
  const anchor = m.lines[at0] ?? turns(m.lines)[0];
  const who = anchor?.who ?? null;
  let words = (anchor?.text ?? "").trim();
  for (let i = at0 + 1; i < m.lines.length && words.length < 120; i++) {
    if ((m.lines[i].who ?? null) !== who) break;
    words = `${words} ${m.lines[i].text.trim()}`;
  }
  const quote = words.length > 260 ? `${words.slice(0, 257).replace(/\s+\S*$/, "")}…` : words;
  const at = Math.floor(anchor?.t ?? m.clip.start);
  const [frame, face] = await Promise.all([
    m.locator_type === "seconds"
      ? inline(`${BASE}/api/${workspace}/frame/${encodeURIComponent(m.external_id)}/${at}`)
      : Promise.resolve(null),
    (() => {
      const crop = who ? faces[who] : undefined;
      return crop ? inline(crop.startsWith("/") ? `${BASE}${crop}` : crop) : Promise.resolve(null);
    })(),
  ]);
  const long = quote.length > 140;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: GROUND, color: INK, fontFamily: "sans-serif", position: "relative" }}>
        {frame && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={frame} alt="" width={1200} height={630}
               style={{ position: "absolute", inset: 0, width: 1200, height: 630, objectFit: "cover", opacity: 0.55 }} />
        )}
        {/* a size, because the renderer gives `inset` none and then draws nothing */}
        <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, display: "flex",
                      background: frame
                        ? `linear-gradient(90deg, ${GROUND}CC 0%, ${GROUND}A6 55%, ${GROUND}33 100%)`
                        : `linear-gradient(135deg, ${GROUND} 0%, ${GLOW} 100%)` }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px", width: "100%", height: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, color: MUTED, fontSize: 26 }}>
            <span style={{ display: "flex", padding: "4px 14px", border: `2px solid ${ACCENT}`, color: ACCENT, borderRadius: 999, fontSize: 22, letterSpacing: 1 }}>
              {m.position}
            </span>
            <span style={{ display: "flex", overflow: "hidden", maxWidth: 900, whiteSpace: "nowrap" }}>{m.title}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 28, maxWidth: 960 }}>
            <div style={{ display: "flex", fontSize: long ? 40 : 52, lineHeight: 1.2, fontWeight: 600, color: INK }}>
              {quote ? `“${quote}”` : m.title}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              {face ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={face} alt="" width={64} height={64}
                     style={{ width: 64, height: 64, borderRadius: 999, objectFit: "cover", border: `3px solid ${ACCENT}` }} />
              ) : who ? (
                <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 999, background: RAISED, border: `3px solid ${ACCENT}`, color: INK, fontSize: 24, fontWeight: 700 }}>
                  {initials(who)}
                </span>
              ) : null}
              <span style={{ display: "flex", fontSize: 30, color: who ? INK : MUTED }}>{who ?? "unattributed"}</span>
              {m.date && <span style={{ display: "flex", fontSize: 26, color: MUTED }}>· {m.date.slice(0, 10)}</span>}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", color: MUTED, fontSize: 24 }}>
            {/* the time is already in the pill at the top */}
            <span style={{ display: "flex" }} />
            <span style={{ display: "flex", fontSize: 28, fontWeight: 700, color: INK, letterSpacing: -0.5 }}>
              {credit}
            </span>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
