import type { MetadataRoute } from "next";
import { allContent, loreGraph, people, workspaces } from "@/lib/api";
import { DEFAULT_WORKSPACE, ws as prefix } from "@/lib/href";
import { SITE_URL } from "@/lib/site";

// Rendered on request: at build time the api is unreachable, so the reads fail quietly to [] and the map ships nearly empty.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const ws = DEFAULT_WORKSPACE || (await workspaces().catch(() => []))[0]?.slug;
  if (!ws) return [];
  const [episodes, names, brain] = await Promise.all([
    allContent(ws).catch(() => []),
    people(ws).catch(() => []),
    loreGraph(ws).catch(() => ({ nodes: [] as { slug: string }[] })),
  ]);
  const at = (p: string) => `${SITE_URL}${prefix(ws)}${p}`;
  const pages: MetadataRoute.Sitemap = [
    { url: at("/"), changeFrequency: "daily", priority: 1 },
    { url: at("/people"), changeFrequency: "weekly", priority: 0.8 },
    { url: at("/browse"), changeFrequency: "daily", priority: 0.8 },
    { url: at("/scenes"), changeFrequency: "monthly", priority: 0.5 },
    { url: at("/stats"), changeFrequency: "weekly", priority: 0.5 },
    { url: at("/lore"), changeFrequency: "weekly", priority: 0.7 },
    { url: at("/about"), changeFrequency: "monthly", priority: 0.3 },
  ];
  for (const e of episodes) {
    pages.push({
      url: at(`/w/${encodeURIComponent(e.external_id)}`),
      lastModified: e.published_at ? new Date(e.published_at) : undefined,
      changeFrequency: "monthly", priority: e.searchable ? 0.7 : 0.4,
    });
  }
  for (const n of brain.nodes) {
    pages.push({ url: at(`/lore/${encodeURIComponent(n.slug)}`), changeFrequency: "monthly", priority: 0.6 });
  }
  for (const p of names) {
    pages.push({ url: at(`/p/${encodeURIComponent(p.name)}`), changeFrequency: "weekly", priority: 0.6 });
  }
  return pages;
}
