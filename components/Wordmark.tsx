export function Wordmark({ name }: { name: string }) {
  if (!name) return null;
  const space = name.indexOf(" ");
  if (space > 0) {
    return (
      <>
        <b>{name.slice(0, space)}</b>
        {name.slice(space)}
      </>
    );
  }
  const cut = Math.ceil(name.length / 2);
  return (
    <>
      {name.slice(0, cut)}
      <b>{name.slice(cut)}</b>
    </>
  );
}
