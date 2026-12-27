export function Appearances({ years }: { years: { year: string; content_count: number }[] }) {
  const peak = Math.max(...years.map((y) => y.content_count), 1);
  return (
    <section className="pane">
      <h2 className="sub">Appearances by year</h2>
      <ol className="bars">
        {years.map((y) => (
          <li key={y.year}>
            <span className="bar-year">{y.year}</span>
            <span className="bar-track">
              <span className="bar-fill" style={{ inlineSize: `${(y.content_count / peak) * 100}%` }} />
            </span>
            <span className="bar-n">{y.content_count}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
