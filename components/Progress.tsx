"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/* Starts on the click itself: a skeleton only appears once the router has committed, and the gap
   before that is what felt unresponsive. */
export function Progress({ busy }: { busy: boolean }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  /* Follow `busy` in BOTH directions, or a navigation that ends without a path change leaves it running. */
  useEffect(() => setShow(busy), [busy]);
  useEffect(() => setShow(false), [pathname]);

  return <div className={`progress${show ? " on" : ""}`} aria-hidden="true" />;
}
