"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useState, type ComponentProps } from "react";

/* While one link is in flight the others ignore clicks: every href was built
   from the page as it was, so a second click would silently drop the first
   toggle. The lock lets go after RELEASE_MS, so a navigation that never lands
   cannot leave the controls dead. */
export const RELEASE_MS = 8000;
let inFlight = 0;
let released = false;

export function FilterLink({ onClick, children, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link {...rest} data-filter=""
          onClick={(e) => { if (inFlight > 0 && !released) { e.preventDefault(); return; } onClick?.(e); }}>
      {children}
      <Busy />
    </Link>
  );
}

function Busy() {
  const { pending } = useLinkStatus();
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!pending) { setStale(false); return; }
    inFlight++;
    released = false;
    const root = document.documentElement;
    root.dataset.filtering = "";
    const release = setTimeout(() => { released = true; delete root.dataset.filtering; setStale(true); }, RELEASE_MS);
    return () => {
      clearTimeout(release);
      if (--inFlight === 0) { released = false; delete root.dataset.filtering; }
    };
  }, [pending]);
  return <span className="link-busy" aria-hidden="true" data-busy={pending && !stale ? "" : undefined} />;
}
