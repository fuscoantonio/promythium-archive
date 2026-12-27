import { redirect } from "next/navigation";
import { workspaces } from "@/lib/api";

export default async function Root() {
  const all = await workspaces().catch(() => []);
  if (all.length) redirect(`/${all[0].slug}`);
  return (
    <main className="wrap">
      <div className="empty">
        <h2>No workspace is reachable.</h2>
        <p>The API is not answering, or it holds nothing yet.</p>
      </div>
    </main>
  );
}
