export default function Loading() {
  return (
    <div className="loading route-shell" aria-live="polite" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}
