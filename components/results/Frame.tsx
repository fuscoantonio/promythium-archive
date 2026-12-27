"use client";

import { useEffect, useRef, useState } from "react";

/* `srcs` are tried in order, and any of them may not exist yet.
   A 404 that lands before hydration fires `error` with nobody listening, so on
   mount the element is asked directly. Advancing is keyed on the URL that
   failed, not an index, because `error` can fire twice for one source. */
export function Frame({ srcs, src, alt = "", className }: {
  srcs?: string[]; src?: string; alt?: string; className?: string;
}) {
  const chain = (srcs ?? (src ? [src] : [])).filter(Boolean);
  const [failed, setFailed] = useState<string[]>([]);
  const ref = useRef<HTMLImageElement>(null);
  const current = chain.find((u) => !failed.includes(u));

  const give = (url: string | undefined) =>
    setFailed((f) => (!url || f.includes(url) ? f : [...f, url]));

  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) give(img.src);
  }, [current]);

  if (!current) return <span className="rs-noframe" aria-hidden="true">no frame yet</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} key={current} src={current} alt={alt} className={className}
              loading="lazy" onError={() => give(current)} />;
}
