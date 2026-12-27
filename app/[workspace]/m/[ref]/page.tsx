import type { Metadata } from "next";
import { ws } from "@/lib/href";
import { notFound } from "next/navigation";
import { moment, capabilities, ApiError } from "@/lib/api";
import { Card } from "@/components/Card";
import { CopyLink } from "@/components/CopyLink";
import { SIZE } from "./card/route";
import { CARD_VERSION } from "@/lib/site";
import { turns } from "@/components/Card";

type Props = { params: Promise<{ workspace: string; ref: string }> };

/* Server-rendered because a client-rendered page unfurls as a blank card. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, ref } = await params;
  const [m, caps] = await Promise.all([
    moment(workspace, decodeURIComponent(ref)).catch(() => null),
    capabilities(workspace).catch(() => null),
  ]);
  if (!m) return { title: "Moment not found" };
  const anchor = turns(m.lines).find((l) => l.anchor) ?? m.lines[0];
  const quote = anchor?.text?.slice(0, 200) ?? "";
  const who = anchor?.who ? `${anchor.who}: ` : "";
  const here = `${ws(workspace)}/m/${encodeURIComponent(decodeURIComponent(ref))}`;
  // the card is named here, at the bare path: the file convention wrote the
  // rewritten workspace path and a 308
  const card = { url: `${here}/card?v=${CARD_VERSION}`, width: SIZE.width, height: SIZE.height, alt: `${who}“${quote.slice(0, 80)}”` };
  return {
    title: `${who}“${quote.slice(0, 60)}”`,
    description: `${who}“${quote}” - ${m.title}, ${m.position}`,
    alternates: { canonical: here },
    openGraph: {
      type: "article",
      title: `${who}“${quote.slice(0, 80)}”`,
      description: `${m.title} · ${m.position}`,
      siteName: caps?.workspace.name,
      images: [card],
    },
    twitter: { card: "summary_large_image", images: [card.url] },
  };
}

export default async function MomentPage({ params }: Props) {
  const { workspace, ref } = await params;
  try {
    const m = await moment(workspace, decodeURIComponent(ref));
    const here = `${ws(workspace)}/m/${encodeURIComponent(m.ref)}`;
    return (
      <>
        <div className="resultcount">One moment, in context</div>
        <section className="mo-share" aria-labelledby="mo-share-h">
          <div className="mo-share-text">
            <h2 id="mo-share-h">Share this moment</h2>
            <p>Paste the link anywhere and it unfurls as this card: the frame at {m.position}, who said it, and the words. Where links show no preview, like a Reddit comment, attach the image instead.</p>
            <div className="mo-share-acts">
              <CopyLink path={here} />
              <a className="ghost mo-dl" href={`${here}/card?v=${CARD_VERSION}`} download={`moment-${m.ref.replace(/[^\w.-]+/g, "-")}.png`}>Download image</a>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mo-share-card" src={`${here}/card?v=${CARD_VERSION}`} width={600} height={315} alt="Preview of the shared card" />
        </section>
        <Card workspace={workspace} moment={m} showScore={false} />
      </>
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    return <div className="err">{String(err)}</div>;
  }
}
