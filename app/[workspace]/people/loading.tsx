import { ChipsSkeleton, PersonTileSkeleton, Text } from "@/components/Skeletons";

export default function Loading() {
  return (
    <div className="route-shell" aria-live="polite" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="searchbar" />
      <h1 className="sr-only">People</h1>
      <ChipsSkeleton n={6} />
      <div className="resultcount"><Text w={120} /></div>
      <ul className="pl-grid">
        {Array.from({ length: 24 }, (_, i) => <PersonTileSkeleton key={i} />)}
      </ul>
    </div>
  );
}
