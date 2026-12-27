import { ThreadCardSkeleton } from "@/components/Thread";
import { Text } from "@/components/Skeletons";
import { STARTER_WORDS } from "@/lib/site";

export default function Loading() {
  return (
    <div className="route-shell" aria-live="polite" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="searchbar" />
      <header className="th-head th-index-head">
        <div className="ep-sub" style={{ marginTop: 0 }}>Threads</div>
        <h1 className="th-title">One thing, over the years</h1>
        <p className="th-lede"><Text w="96%" /><Text w="88%" /><Text w="40%" /></p>
      </header>
      {STARTER_WORDS.length > 0 && <div className="ep-sub">Some examples</div>}
      <div className="th-index">
        {STARTER_WORDS.map((q) => <div key={q} className="th-index-item"><ThreadCardSkeleton /></div>)}
      </div>
    </div>
  );
}
