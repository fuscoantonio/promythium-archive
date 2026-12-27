"use client";

import { useState } from "react";

export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button className="ghost" type="button" onClick={() => {
      navigator.clipboard.writeText(new URL(path, location.origin).href).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      });
    }}>
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
