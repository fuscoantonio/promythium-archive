import Link from "next/link";
import type { Happening } from "@/lib/api";
import { ws } from "@/lib/href";

export function excerpt(text: string, limit = 280): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "),
                        cut.lastIndexOf("! "));
  if (stop > limit * 0.5) return cut.slice(0, stop + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut) + "\u2026";
}

/* `heard` and `seen` stay apart rather than merged into "people": a person on
   screen who never speaks is the distinction that makes the answer worth having. */
export function Happened({ workspace, item }: {
  workspace: string; item: Happening;
}) {
  /* Defaulted: an older host sends a payload without these fields. */
  const heard = item.heard ?? [];
  const seen = item.seen ?? [];
  const onScreen = item.on_screen ?? [];
  const seenOnly = seen.filter((p) => !heard.some((h) => h.name === p.name));
  return (
    <article className="happened">
      <header>
        {item.section_title && (
          <span className="chapter">{item.section_title}</span>
        )}
        <Link prefetch={false} className="title" href={`${ws(workspace)}/m/${item.ref}`}>
          {item.title ?? item.external_id}
        </Link>
        <span className="span">{item.section_from}–{item.section_until}</span>
      </header>

      {item.reading && (
        <p className="reading">
          {excerpt(item.reading)}
          {item.reading.length > 280 && (
            <Link prefetch={false} className="more" href={`${ws(workspace)}/m/${item.ref}`}>
              full summary
            </Link>
          )}
        </p>
      )}

      {item.quote && (
        <blockquote className="quote">
          <a href={item.action.href}
             target={item.action.external ? "_blank" : undefined}
             rel={item.action.external ? "noopener" : undefined}>{item.at}</a>
          <span>{excerpt(item.quote, 200)}</span>
        </blockquote>
      )}

      <footer className="who-was-there">
        {heard.length > 0 && (
          <span className="group">
            <span className="label">Heard</span>
            {heard.map((p) => (
              <span key={p.name} className="chip">{p.name}</span>
            ))}
          </span>
        )}
        {seenOnly.length > 0 && (
          <span className="group">
            <span className="label">On screen, not speaking</span>
            {seenOnly.map((p) => (
              <span key={p.name} className="chip seen">{p.name}</span>
            ))}
          </span>
        )}
        {onScreen.length > 0 && (
          <span className="group">
            <span className="label">On screen</span>
            <span className="ocr">
              {onScreen.slice(0, 3).map((l) => l.text).join(" · ")}
            </span>
          </span>
        )}
      </footer>
    </article>
  );
}
