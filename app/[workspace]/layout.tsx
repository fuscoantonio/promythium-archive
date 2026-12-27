import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { capabilities, hasReadings, knownWorkspace, loreGraph } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { Nav } from "@/components/Nav";
import { home, ws } from "@/lib/href";
import { PRODUCT_URL, SUPPORT_URL, THEME } from "@/lib/site";

type Props = { params: Promise<{ workspace: string }>; children: React.ReactNode };

export async function generateMetadata(
  { params }: { params: Promise<{ workspace: string }> },
): Promise<Metadata> {
  const { workspace } = await params;
  const caps = await capabilities(workspace).catch(() => null);
  const name = caps?.workspace.name ?? "";
  return {
    title: name ? { default: name, template: `%s - ${name}` } : undefined,
    description: caps?.workspace.description || undefined,
    openGraph: { type: "website", siteName: name || undefined, description: caps?.workspace.description || undefined, locale: "en_GB" },
    twitter: { card: "summary" },
  };
}

export default async function WorkspaceLayout({ params, children }: Props) {
  const { workspace } = await params;
  const caps = await knownWorkspace(workspace);
  const readings = hasReadings(caps);
  // lore is written after the readings, or never
  const lore = readings && await loreGraph(workspace).then((g) => g.nodes.length > 0, () => false);
  return (
    <div data-palette={THEME ?? undefined}>
      <header className="site">
        <div className="wrap masthead">
          <Link className="logo" href={`${home(workspace)}`}>
            <Wordmark name={caps.workspace.name} />
          </Link>
          {caps.workspace.description && <span className="tagline">{caps.workspace.description}</span>}
          {/* No counts here: the masthead's count (contents with speech) and the
              page's (catalogued) differ slightly, and two near-equal numbers
              that disagree read as broken. */}
          <ThemeToggle />
        </div>
        <Nav workspace={workspace} sections={caps.sections} has={{ readings, lore }} />
      </header>
      <main className="wrap" id="main">{children}</main>
      <footer className="wrap coverage">
        <span className="foot-links">
          <Link href={`${ws(workspace)}/about`}>About</Link>
          {SUPPORT_URL && <a href={SUPPORT_URL} target="_blank" rel="noopener" aria-label="Support (opens in a new tab)">Support</a>}
          <a className="foot-credit" href={PRODUCT_URL} target="_blank" rel="noopener" aria-label="Powered by promythium (opens in a new tab)">Powered by promythium</a>
        </span>
      </footer>
    </div>
  );
}
