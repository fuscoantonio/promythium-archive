import type { Presence as P } from "@/lib/api";
import { seenAndHeardIn, onScreenSilentIn, heardOffScreenIn } from "@/lib/channels";

/* The counts are scoped (in `lib/channels`) to content the vision pass has
   looked at, or "never seen" would only mean "not processed". */
export function Presence({ presence, noun }: { presence: P; noun: string }) {
  const both = seenAndHeardIn(presence);
  const silent = onScreenSilentIn(presence);
  const offScreen = heardOffScreenIn(presence);
  const total = both + silent + offScreen;
  if (!total) return null;
  const bar = (n: number) => ({ inlineSize: `${(n / total) * 100}%` });
  return (
    <div className="presence">
      <div className="presence-bar" role="img"
           aria-label={`Seen and heard in ${both}, on screen without speaking in ${silent}, heard without appearing in ${offScreen}`}>
        <span className="both" style={bar(both)} />
        <span className="seen" style={bar(silent)} />
        <span className="heard" style={bar(offScreen)} />
      </div>
      <ul className="presence-key">
        <li><i className="both" />seen and heard <b>{both}</b></li>
        <li><i className="seen" />on screen, silent <b>{silent}</b></li>
        <li><i className="heard" />heard, not on camera <b>{offScreen}</b></li>
      </ul>
      <p className="hint">
        Counted only across {noun} the vision pass has looked at, so
        &ldquo;not on camera&rdquo; means absent from frame rather than
        not yet processed.
      </p>
    </div>
  );
}
