import { Suspense } from "react";
import { vocabulary } from "@/lib/api";
import { StatBuilder } from "@/components/StatBuilder";
import { StatResult } from "@/components/StatResult";
import { StatGallery, CardSkeleton, questions } from "@/components/StatGallery";
import { Knows } from "@/components/Landing";
import { FactsSkeleton } from "@/components/Skeletons";

export const metadata = { title: "Stats" };

export default async function StatsPage(
  { params, searchParams }: {
    params: Promise<{ workspace: string }>;
    searchParams: Promise<Record<string, string | undefined>>;
  },
) {
  const { workspace } = await params;
  const sp = (await searchParams) ?? {};
  const FIELDS = ["metric", "by", "split", "shape", "where",
                  "limit", "series"] as const;
  /* `where` is a serialised tree, which the scalar cap of 60 would cut mid-token. It must match the
     server's own bound; the endpoint is public, so a cap here is a courtesy, not a defence. */
  const CAP: Partial<Record<(typeof FIELDS)[number], number>> = { where: 8000 };
  const spec: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = (sp[f] ?? "").trim().slice(0, CAP[f] ?? 60);
    if (v) spec[f] = v;
  }
  let conditions = null;
  try { conditions = spec.where ? JSON.parse(spec.where) : null; } catch { }
  const vocab = await vocabulary(workspace).catch(() => null);
  /* A word metric with no `what` yet is still being built, so the result area must not also render the
     server's refusal. `metrics[0]` matches the server's own default metric. */
  const hasWhat = (node: { all?: unknown[]; any?: unknown[]; field?: string }
                        | null): boolean =>
    !node ? false
      : node.all || node.any
        ? (node.all ?? node.any ?? []).some((k) => hasWhat(k as never))
        : node.field === "what";
  const rule = vocab?.metrics.find((x) => x.id === spec.metric) ?? vocab?.metrics[0];
  const awaitingWord = !!rule?.needs_term && !hasWhat(conditions);
  const built = Object.keys(spec).length > 0 && !awaitingWord;

  return (
    <>
      <section className="st-hero">
        <div className="st-head">
          <h1>Ask the archive a number.</h1>
          <p className="hint">
            Count words, turns, hours or episodes. By year, by person, by episode or by word.
            Narrow it with a condition. Every answer is a link.
          </p>
        </div>
        {vocab ? (
          <>
            <StatBuilder workspace={workspace} vocab={vocab} spec={spec}
                         conditions={conditions} />
            {built && (
              <Suspense fallback={<div className="st-answer st-loading" aria-busy="true" />}>
                <StatResult workspace={workspace} spec={spec} />
              </Suspense>
            )}
          </>
        ) : (
          <p className="hint">The archive is not answering right now.</p>
        )}
      </section>

      <section className="st-start">
        <h2 className="sub">{built ? "Other questions" : "Start from one of these"}</h2>
        <Suspense fallback={<ul className="st-gallery" aria-busy="true">{questions().map((q) => <CardSkeleton key={q.title} title={q.title} />)}</ul>}>
          <StatGallery workspace={workspace} />
        </Suspense>
      </section>

      <section className="st-knows">
        <Suspense fallback={<section><div className="ep-sub" style={{ marginTop: 0 }}>What the archive knows</div><FactsSkeleton /></section>}>
          <Knows workspace={workspace} />
        </Suspense>
      </section>
    </>
  );
}
