"use client";

import { useState } from "react";
import type { Action } from "@/lib/api";

const YOUTUBE = /(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/;

/* Only YouTube has an embed form; every other medium has only the outbound
   action, which is why that stays primary. */
function embedFor(action: Action): string | null {
  if (!action.external) return null;
  const id = action.href.match(YOUTUBE)?.[1];
  if (!id) return null;
  const at = new URL(action.href).searchParams.get("t") ?? "0";
  return `https://www.youtube-nocookie.com/embed/${id}?start=${at}&rel=0`;
}

export function Player({ action }: { action: Action }) {
  const [open, setOpen] = useState(false);
  const src = embedFor(action);

  const primary = (
    <a className="watch" href={action.href}
       target={action.external ? "_blank" : undefined}
       rel={action.external ? "noopener" : undefined}>
      {action.label} {action.external ? "↗" : "→"}
    </a>
  );

  if (!src) return primary;

  return (
    <>
      <button className="ghost preview" type="button" onClick={() => setOpen(!open)}
              aria-expanded={open}
              title="Preview here. The full work stays on the source.">
        <svg width="9" height="10" viewBox="0 0 11 12" aria-hidden="true">
          <path d="M0 0v12l11-6z" fill="currentColor" />
        </svg>
        {open ? "Hide" : "Preview"}
      </button>
      {primary}
      {open && (
        <div className="player">
          <iframe src={src} title={action.label} loading="lazy"
                  allow="encrypted-media; picture-in-picture" allowFullScreen />
          <p className="hint">
            Playing from {action.provider}. Watching there supports whoever made it.
          </p>
        </div>
      )}
    </>
  );
}
