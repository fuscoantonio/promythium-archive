import type { Metadata } from "next";
import { Suspense } from "react";
import { loreGraph, ApiError } from "@/lib/api";
import { Brain } from "@/components/Brain";
import { Block, Text } from "@/components/Skeletons";
import { day } from "@/lib/results";
import { AI_DISCLOSURE, layoutOf, visible, type Layout } from "@/lib/brain";
import type { LoreGraph } from "@/lib/api";
import { ws } from "@/lib/href";

type Props = { params: Promise<{ workspace: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace } = await params;
  return {
    title: "Lore",
    description: "The people, bits, running jokes and eras the show keeps returning to, each pointed at the moments that prove it.",
    alternates: { canonical: `${ws(workspace)}/lore` },
  };
}

export default async function BrainPage({ params }: Props) {
  const { workspace } = await params;
  return (
    <>
      <header className="th-head th-index-head">
        <div className="ep-sub" style={{ marginTop: 0 }}>Lore</div>
        <h1 className="th-title">What this archive is made of</h1>
        <Suspense fallback={<><p className="th-lede"><Text w="96%" /><Text w="54%" /></p>
                              <p className="br-wip"><Text w="92%" /><Text w="40%" /></p></>}>
          <Lede workspace={workspace} />
        </Suspense>
      </header>
      <section id="map" aria-label="The map">
        <Suspense fallback={<MapSkeleton />}>
          <LoreMap workspace={workspace} />
        </Suspense>
      </section>
    </>
  );
}

/* Layout is seconds of work, so it is cached per graph version. */
const layouts = new Map<string, Layout>();
function graphKey(g: LoreGraph): string {
  let h = 2166136261;
  const mix = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
  for (const n of g.nodes) mix(`${n.slug}:${n.refs}:${n.kind};`);
  for (const e of g.edges) mix(`${e.a}>${e.b};`);
  return `${g.nodes.length}/${g.edges.length}/${(h >>> 0).toString(36)}`;
}
function layoutFor(g: LoreGraph): Layout {
  const key = graphKey(g);
  let layout = layouts.get(key);
  if (!layout) {
    const all = visible(g, new Set(), null);
    layout = layoutOf(all.nodes, all.edges);
    layouts.clear();
    layouts.set(key, layout);
  }
  return layout;
}

async function Lede({ workspace }: { workspace: string }) {
  const graph = await loreGraph(workspace).catch(() => null);
  if (!graph || graph.nodes.length === 0) return null;
  const cov = graph.coverage;
  return (
    <>
      <p className="th-lede">The people, bits, running jokes and eras the show keeps returning to, each pointed at the
        moments that prove it: {graph.nodes.length.toLocaleString()} things and {graph.edges.length.toLocaleString()} connections
        so far. The bigger a thing is drawn, the more evidence is behind it; pick one to see what it touches.</p>
      {cov && cov.read > 0 && cov.of > cov.read && (
        <p className="br-wip">
          <b>Work in progress.</b> {AI_DISCLOSURE}
          {" "}<b>{cov.read.toLocaleString()} of {cov.of.toLocaleString()}</b> episodes done so far
          {cov.first && cov.last ? <>, {day(cov.first)} to {day(cov.last)}</> : null}; anything
          after that is not in here yet.
          {" "}What is here is also still being checked and corrected, so it can change.
        </p>
      )}
    </>
  );
}

async function LoreMap({ workspace }: { workspace: string }) {
  /* Yield once before the synchronous layout, or the cached fetch resolves at
     once and the placeholder never leaves the server. */
  await new Promise((r) => setTimeout(r, 0));
  let graph;
  try {
    graph = await loreGraph(workspace);
  } catch (err) {
    return (<div className="err">{err instanceof ApiError ? err.message : "The archive is not answering. Try again in a moment."}</div>);
  }
  if (graph.nodes.length === 0) {
    return (<p className="faint">Nothing has been read into it yet.</p>);
  }
  return <Brain workspace={workspace} graph={graph} layout={layoutFor(graph)} />;
}

function MapSkeleton() {
  return (
    <div className="lore-loading" aria-live="polite" aria-busy="true">
      <span className="sr">Loading the map</span>
      <div className="bm-grid">
        <div className="br-canvas"><div style={{ aspectRatio: "960 / 620" }}><Block h="100%" /></div></div>
        <div><Text w="70%" /><Text w="90%" /><Text w="80%" /><Text w="60%" /></div>
      </div>
    </div>
  );
}
