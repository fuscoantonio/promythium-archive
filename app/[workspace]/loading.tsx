export default function Loading() {
  return (
    <p className="rs-searching route-shell" aria-live="polite" aria-busy="true">
      <span className="spinner" aria-hidden="true" /> Loading…
    </p>
  );
}
