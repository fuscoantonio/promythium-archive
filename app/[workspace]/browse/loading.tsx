import { ChipsSkeleton, EpisodeCardSkeleton, Text } from "@/components/Skeletons";

export default function Loading() {
  return (
    <div className="route-shell" aria-live="polite" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="searchbar" />
      <h1 className="sr-only">Episodes</h1>
      <ChipsSkeleton n={4} />
      <div className="br-years" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="br-year">
            <span className="bar"><i className="skeleton skeleton-fit" style={{ height: `${30 + ((i * 37) % 60)}%`, width: "100%" }} /></span>
            <span className="y"><Text w={30} /></span>
            <span className="n"><Text w={20} /></span>
          </span>
        ))}
      </div>
      <ChipsSkeleton n={3} />
      <div className="resultcount"><Text w={140} /></div>
      <ul className="br-grid">
        {Array.from({ length: 9 }, (_, i) => <EpisodeCardSkeleton key={i} />)}
      </ul>
    </div>
  );
}
