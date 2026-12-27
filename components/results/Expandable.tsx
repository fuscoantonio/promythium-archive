"use client";

import { useState } from "react";

export function Expandable({ shown, children, noun }: {
  shown: number; children: React.ReactNode[]; noun: string;
}) {
  const [open, setOpen] = useState(false);
  const rest = children.length - shown;
  return (
    <>
      {open ? children : children.slice(0, shown)}
      {rest > 0 && (
        <div className="rs-morerow">
          <button type="button" onClick={() => setOpen(!open)}>
            {open ? "Show fewer" : `Show ${rest} more ${noun} from this episode ↓`}
          </button>
        </div>
      )}
    </>
  );
}

export function Clamp({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className={`rs-reading${open ? "" : " clamp"}`}>
        {children}
      </p>
      <button type="button" className="rs-more" onClick={() => setOpen(!open)}>
        {open ? "Show less" : "Read the full summary"}
      </button>
    </>
  );
}
