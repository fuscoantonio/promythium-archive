"use client";

/* Production hides the real message anyway; the button reloads, which is what "try again" means. */
export default function WorkspaceError() {
  return (
    <div className="empty" role="alert">
      <h2>Something went wrong.</h2>
      <p>The archive did not answer in time. It usually does on a second try.</p>
      <p><button type="button" className="rs-btn" onClick={() => location.reload()}>Try again</button></p>
    </div>
  );
}
