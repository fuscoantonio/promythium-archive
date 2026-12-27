import Link from "next/link";
import { capabilities } from "@/lib/api";
import { home } from "@/lib/href";
import { ABOUT, CONTACT_EMAIL, PRODUCT_URL, SUPPORT_URL } from "@/lib/site";

export const metadata = { title: "About" };

export default async function AboutPage({ params }: { params: Promise<{ workspace: string }> }) {
  const { workspace } = await params;
  const caps = await capabilities(workspace);
  return (
    <article className="about">
      <h1>About {caps.workspace.name}</h1>
      <p className="about-lede">{ABOUT ?? (caps.workspace.description || "An archive you can search by what was said, who said it and what was on screen.")}</p>
      <div className="about-two">
      <section>
      <h2>How it is made</h2>
      <p>
        The transcripts, the names of who is speaking and who is on screen, and the summaries are made by
        software and can be wrong. The archive runs on{" "}
        <a href={PRODUCT_URL} target="_blank" rel="noopener">promythium</a>, which is open source.
      </p>
      </section>
      {CONTACT_EMAIL && (
        <section>
        <h2>Contact</h2>
        <p>For suggestions, corrections, requests for removal.</p>
        <p className="about-contact">
          <a className="rs-btn" href={`mailto:${CONTACT_EMAIL}`}>Write to {CONTACT_EMAIL}</a>
        </p>
        </section>
      )}
      {SUPPORT_URL && (
        <section>
        <h2>Support</h2>
        <p className="about-support">
          <a className="rs-btn support" href={SUPPORT_URL} target="_blank" rel="noopener">Support the archive</a>
        </p>
        </section>
      )}
      </div>
      <p className="rs-endnote"><Link className="rs-btn ghost" href={home(workspace)}>← Back to the archive</Link></p>
    </article>
  );
}
