import { redirect } from "next/navigation";
import { home } from "@/lib/href";

export default async function HappenedPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const p = new URLSearchParams();
  if (sp.q) p.set("q", sp.q);
  if (sp.mode) p.set("mode", sp.mode);
  if (sp.q) p.set("src", "happened");
  redirect(`${home(workspace)}${p.size ? `?${p}` : ""}`);
}
