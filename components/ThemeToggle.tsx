"use client";
import { useLayoutEffect, useState } from "react";
import { KEY, applyTheme } from "@/lib/theme";

/* What is showing is read from the document, not from state: the root layout's
   inline script decided it before React ran. localStorage, not a cookie, so the
   site still sets no cookies. */

function showing(): "dark" | "light" {
  const set = document.documentElement.dataset.theme;
  if (set === "dark" || set === "light") return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const [now, setNow] = useState<"dark" | "light" | null>(null);
  /* When hydration fails, React draws the whole document again, without what the inline script had set on it. */
  useLayoutEffect(() => {
    if (!document.documentElement.dataset.theme) applyTheme();
    setNow(showing());
  }, []);
  const next = now === "dark" ? "light" : "dark";
  return (
    <button type="button" className="theme-btn"
            aria-label={now ? `Switch to the ${next} theme` : "Switch theme"}
            title={now ? `Switch to the ${next} theme` : "Switch theme"}
            onClick={() => {
              const to = showing() === "dark" ? "light" : "dark";
              document.documentElement.dataset.theme = to;
              try { localStorage.setItem(KEY, to); } catch {}
              setNow(to);
            }}>
      <svg className="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg className="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    </button>
  );
}
