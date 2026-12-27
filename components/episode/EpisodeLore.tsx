import Link from "next/link";
import { contentLore } from "@/lib/api";
import { AI_DISCLOSURE, kindColour } from "@/lib/brain";
import { PlayHere, type DrawerItem } from "@/components/results/Drawer";
import { ws } from "@/lib/href";

/* Only what a reader wrote is shown as a moment: a phrase match does not deserve a quote's standing. */
export async function EpisodeLore({ workspace, id, title }: { workspace: string; id: string; title: string }) {
  const lore = await contentLore(workspace, id).catch(() => null);
  const nodes = (lore?.nodes ?? []).filter((n) => n.authored > 0);
  if (nodes.length === 0) return null;
  const moments = nodes.flatMap((n) => n.moments.map((m) => ({ ...m, node: n })))
    .sort((a, b) => a.seconds - b.seconds);
  const item = (m: (typeof moments)[number]): DrawerItem => ({
    workspace, external_id: id, title, ref: m.ref, seconds: m.seconds,
    chapter: null, span: null, reading: null,
    quote: m.quote ? { who: null, text: m.quote, at: m.at } : null,
    heard: [], seen: [], faces: {}, action: m.action,
  });
  return (
    <section className="ep-lore">
      <h2 className="rs-h3">What this episode is, in the show&rsquo;s own terms</h2>
      <p className="hint">{AI_DISCLOSURE} <Link prefetch={false} href={`${ws(workspace)}/lore`}>All the lore</Link>.</p>
      <ul className="br-chips">
        {nodes.map((n) => (
          <li key={n.slug}>
            <Link prefetch={false} className="br-chip" data-kind={n.kind}
                  style={{ ["--kc" as string]: kindColour(n, 1, 55) }}
                  href={`${ws(workspace)}/lore/${encodeURIComponent(n.slug)}`}>
              <i className="br-dot" style={{ ["--kc" as string]: kindColour(n, 1, 55) }} />
              <b>{n.name}</b>
              {n.authored > 1 && <span className="faint num">{n.authored}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <ol className="ep-lore-moments">
        {moments.map((m, i) => (
          <li key={`${m.ref}-${i}`}>
            <div className="ep-lore-head">
              <Link prefetch={false} href={`${ws(workspace)}/lore/${encodeURIComponent(m.node.slug)}`}>{m.node.name}</Link>
              {m.role && <span className="br-role" data-role={m.role}>{m.role}</span>}
              <span className="faint num">{m.at}</span>
            </div>
            {m.quote && <blockquote>{m.quote}</blockquote>}
            <PlayHere item={item(m)} />
          </li>
        ))}
      </ol>
    </section>
  );
}
