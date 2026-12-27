import { Suspense, type ReactNode } from "react";

/* Put each slow, independent fetch in its own async component wrapped here; an
 * await in the page itself holds back all html until the slowest one resolves.
 * `fallback` should reserve roughly the space the real content will take. */
export function Deferred({ children, fallback }: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return <Suspense fallback={fallback ?? <DeferredSkeleton />}>{children}</Suspense>;
}

export function DeferredSkeleton({ rows = 3, label = "Loading" }: {
  rows?: number; label?: string;
}) {
  return (
    <div className="df-hold" role="status" aria-live="polite" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="df-hold-row" />
      ))}
    </div>
  );
}
