/* A skeleton is the page's own markup with the text replaced by a non-breaking
   space, so the same CSS sizes the placeholder and what replaces it, and
   nothing moves when the page lands. */
export function Text({ w = "60%", cls = "" }: { w?: string | number; cls?: string }) {
  return <span className={`skeleton skeleton-fit ${cls}`} style={{ width: w }}>&nbsp;</span>;
}

export function Block({ h, cls = "" }: { h: number | string; cls?: string }) {
  return <span className={`skeleton skeleton-fit ${cls}`} style={{ height: h }} aria-hidden="true" />;
}

export function EpisodeCardSkeleton({ teaser = false }: { teaser?: boolean }) {
  return (
    <li aria-hidden="true">
      <span className="ld-thumb"><Block h="100%" /></span>
      <div className="ld-body">
        <h2 className="rs-gtitle"><Text w="92%" /><Text w="64%" /></h2>
        <div className="rs-gmeta"><Text w={70} /><Text w={90} /></div>
        {teaser && (
          <>
            <p className="ld-teaser"><Text w="100%" /><Text w="97%" /><Text w="58%" /></p>
            <div className="rs-gcast">
              <span className="rs-stack">{Array.from({ length: 5 }, (_, i) => <span key={i} className="rs-face-link"><span className="rs-face sm skeleton skeleton-fit" /></span>)}</span>
              <span className="who"><Text w={180} /></span>
            </div>
          </>
        )}
      </div>
    </li>
  );
}

export function LatestSkeleton() {
  return <ul className="ld-latest">{Array.from({ length: 6 }, (_, i) => <EpisodeCardSkeleton key={i} teaser />)}</ul>;
}

export function WeekSkeleton() {
  return (
    <ul className="ld-week" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i}>
          <span className="ld-thumb"><Block h="100%" /></span>
          <div className="ld-wbody"><span className="rs-gmeta"><Text w={70} /></span><span className="ld-wtitle"><Text w="95%" /><Text w="70%" /></span></div>
        </li>
      ))}
    </ul>
  );
}

export function WallSkeleton() {
  return (
    <div className="rs-people ld-wall" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="rs-person">
          <span className="rs-face lg skeleton skeleton-fit" />
          <span className="name"><Text w={54} /></span>
          <span className="cnt num"><Text w={40} /></span>
        </span>
      ))}
    </div>
  );
}

export function FactsSkeleton() {
  return (
    <div className="ld-facts" aria-hidden="true">
      {[3, 3, 3, 1, 3].map((rows, i) => (
        <div key={i} className="ld-fact">
          <span className="k"><Text w={150} /></span>
          {Array.from({ length: rows }, (_, j) => (
            <span key={j} className="ld-pair">
              {rows > 1 && <span className="rs-face-wrap"><span className="rs-face sm skeleton skeleton-fit" /></span>}
              <b><Text w={rows > 1 ? 80 : 260} /></b>
              <i><Text w={90} /></i>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PersonTileSkeleton() {
  return (
    <li aria-hidden="true">
      <span className="pl-tile">
        <span className="pl-face skeleton skeleton-fit" style={{ width: 84, height: 84 }} />
        <span className="pl-name"><Text w={70} /></span>
        <span className="pl-nums"><Text w={90} /></span>
        <span className="pl-eps"><Text w={60} /></span>
        <span className="pl-bars"><i className="skeleton skeleton-fit" style={{ width: "60%", height: 4 }} /><i className="skeleton skeleton-fit s" style={{ width: "35%", height: 4 }} /></span>
      </span>
    </li>
  );
}

export function ChipsSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="sorts" aria-hidden="true">
      <span className="label"><Text w={34} /></span>
      {Array.from({ length: n }, (_, i) => <span key={i} className="chip"><Text w={44 + (i % 3) * 18} /></span>)}
    </div>
  );
}
