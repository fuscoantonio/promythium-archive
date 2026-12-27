"use client";

import { useEffect, useRef, useState } from "react";

export type Tip = { x: number; y: number; text: string };

/* Browsers dispatch mouse events on pointer movement, not layout movement, so a re-order, re-render,
   scroll or streamed block can leave the pointer off the bar with no `mouseleave`. While a tip is open,
   `elementFromPoint` at its last position is checked after every render and on an interval. `key` digests
   the data drawn, so new marks drop the tip at once. */
export function useTip<T extends HTMLElement = HTMLDivElement>(key: string) {
  const ref = useRef<T>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const at = useRef<Tip | null>(null);
  at.current = tip;
  useEffect(() => { setTip(null); }, [key]);

  const open = tip !== null;
  useEffect(() => {
    if (!open) return;
    const hide = () => setTip(null);
    const check = () => {
      const t = at.current, el = ref.current;
      if (!t || !el) return hide();
      const under = document.elementFromPoint(t.x, t.y);
      if (!under || !el.contains(under)) hide();
    };
    const every = setInterval(check, 200);
    // capture: the scrolling element may be an inner container, not window
    addEventListener("scroll", check, { capture: true, passive: true });
    addEventListener("resize", check);
    addEventListener("blur", hide);
    return () => {
      clearInterval(every);
      removeEventListener("scroll", check, { capture: true });
      removeEventListener("resize", check);
      removeEventListener("blur", hide);
    };
  }, [open]);
  // after THIS render: the layout the pointer sits over may have just changed
  useEffect(() => {
    const t = at.current, el = ref.current;
    if (!t || !el) return;
    const under = document.elementFromPoint(t.x, t.y);
    if (!under || !el.contains(under)) setTip(null);
  });

  return [tip, setTip, ref] as const;
}
