"use client";

import { markParts, timeParts, youtubeAt } from "@/lib/results";
import { useDrawer, type DrawerItem } from "./Drawer";

export function ReadingText({ text, marks = [], mode = "words", item, href }: {
  text: string; marks?: string[]; mode?: string; item?: DrawerItem; href?: string;
}) {
  const { open } = useDrawer();
  return (
    <>
      {timeParts(text).map((tok, i) => {
        if ("text" in tok) {
          return markParts(tok.text, marks, mode).map((p, j) => (j % 2 ? <mark key={`${i}-${j}`}>{p}</mark> : p));
        }
        const { label, seconds } = tok;
        if (item) {
          return (
            <button key={i} type="button" className="rs-time" title={`Play from ${label}`}
                    onClick={() => open({ ...item, seconds, ref: `${item.external_id}@${seconds.toFixed(2)}` })}>
              {label}
            </button>
          );
        }
        if (href) {
          return <a key={i} className="rs-time" href={youtubeAt(href, seconds)} target="_blank" rel="noopener" title={`Open the source at ${label}`}>{label}</a>;
        }
        return <span key={i} className="rs-time still">{label}</span>;
      })}
    </>
  );
}
