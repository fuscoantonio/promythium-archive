import type { Coverage as C } from "@/lib/api";

export function Coverage({ coverage, noun, pass }: {
  coverage: C; noun: string; pass: string;
}) {
  if (!coverage.of || coverage.content >= coverage.of) return null;
  const pct = Math.round((coverage.content / coverage.of) * 100);
  return (
    <p className="coverage-note">
      Searching <b>{coverage.content}</b> of {coverage.of} {noun}, {pct}%.
      The rest have not been through {pass} yet, so nothing in them can match.
    </p>
  );
}
