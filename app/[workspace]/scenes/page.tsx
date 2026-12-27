import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ApiError, scenes, similarScenes, capabilities } from "@/lib/api";
import { faceMap } from "@/lib/faces";
import { Search } from "@/components/Search";
import { Coverage } from "@/components/Coverage";
import { DrawerProvider } from "@/components/results/Drawer";
import type { Faces } from "@/components/results/Avatars";
import { PictureButton, PictureProvider, PictureResults } from "@/components/PictureSearch";
import { SceneGroups, byEpisode } from "@/components/SceneGroups";
import { fmt, frameUrl } from "@/lib/results";
import { ws } from "@/lib/href";

export const metadata = { title: "Scenes" };

export default async function ScenesPage({
  params, searchParams,
}: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ workspace }, sp] = await Promise.all([params, searchParams]);
  const q = sp.q ?? "";
  const like = sp.like ?? "";
  const literal = sp.literal === "1";
  const [caps, faces] = await Promise.all([
    capabilities(workspace),
    // the api's per-person face, not the first crop of whichever cluster the
    // gallery listed first
    faceMap(workspace).catch((): Faces => ({})),
  ]);
  const withPicture = (body: ReactNode) => (
    <PictureProvider workspace={workspace} faces={faces} nouns={caps.nouns}>
      <h1 className="sr-only">{q ? `Scenes: ${q}` : "Search the picture"}</h1>
      <Suspense fallback={<div className="searchbar" />}>
        <Search workspace={workspace} accessory={<PictureButton />} />
      </Suspense>
      <PictureResults>{body}</PictureResults>
    </PictureProvider>
  );

  if (like) {
    let d: Awaited<ReturnType<typeof similarScenes>> | null = null;
    try {
      d = await similarScenes(workspace, like, 36);
    } catch (e) {
      if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 422)) throw e;
    }
    if (!d) {
      return withPicture(
        <div className="empty">
          <h2>That frame is not in the index yet.</h2>
          <p>Its episode may not have been through the vision pass. Try another frame, or search with words.</p>
        </div>,
      );
    }
    const [id, at] = [d.like.slice(0, d.like.lastIndexOf("@")), Number(d.like.slice(d.like.lastIndexOf("@") + 1))];
    const likeGroups = byEpisode(d.results).length;
    return withPicture(
      <DrawerProvider>
        <div className="resultcount">
          {d.results.length
            ? <><b>{d.results.length}</b> {d.results.length === 1 ? "moment" : "moments"} in <b>{likeGroups}</b> {likeGroups === 1 ? caps.nouns.one : caps.nouns.many}</>
            : <>Nothing else in frame looks like this.</>}
        </div>
        <p className="sc-notice">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="pic-preview" src={frameUrl(workspace, id, at)} alt="" />
          <span>
            Moments that look like this frame of{" "}
            <Link href={`${ws(workspace)}/w/${encodeURIComponent(id)}`}><b>{d.title}</b></Link>, at {fmt(at)}.
            {" "}<Link className="sc-alt" href={`${ws(workspace)}/scenes`}>Clear</Link>
          </span>
        </p>
        <Coverage coverage={d.coverage} noun={caps.nouns.many} pass="the vision pass" />
        <SceneGroups workspace={workspace} results={d.results} faces={faces} person={d.person} />
      </DrawerProvider>,
    );
  }

  if (!q) {
    return withPicture(
      <div className="empty">
        <h2>Search the picture.</h2>
        <p>
          Not what was said and not what was written: what is actually
          in frame. Try an object, a place, or something happening. Put a
          name in and only that person&rsquo;s frames are searched.
        </p>
        <p>
          Or search with a picture: paste or drop a screenshot, or choose one
          with <b>picture</b> in the search field, and it finds the moment it
          came from. Every frame here also has a <b>More like this</b>.
        </p>
      </div>,
    );
  }

  const d = await scenes(workspace, q, 36, literal);
  const groups = byEpisode(d.results);
  const here = (extra: Record<string, string>) =>
    `${ws(workspace)}/scenes?${new URLSearchParams({ q, ...extra })}`;

  return withPicture(
    <DrawerProvider>
      <div className="resultcount">
        {d.results.length
          ? <><b>{d.results.length}</b> {d.results.length === 1 ? "moment" : "moments"} in <b>{groups.length}</b> {groups.length === 1 ? caps.nouns.one : caps.nouns.many}</>
          : <>Nothing in frame matches that.</>}
      </div>
      {d.person && (
        <p className="sc-notice">
          {faces[d.person] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rs-face sm" src={faces[d.person]} alt="" />
          )}
          <span>
            Only frames with <Link href={`${ws(workspace)}/p/${encodeURIComponent(d.person)}`}><b>{d.person}</b></Link> on screen
            {d.visual && d.visual !== d.query ? <>, ranked by &ldquo;{d.visual}&rdquo;</> : null}.
            {d.reason ? <> {d.reason[0].toUpperCase() + d.reason.slice(1)}.</> : null}
            {" "}<Link className="sc-alt" href={here({ literal: "1" })}>Meant the word? Search the picture instead.</Link>
          </span>
        </p>
      )}
      <Coverage coverage={d.coverage} noun={caps.nouns.many} pass="the vision pass" />
      <SceneGroups workspace={workspace} results={d.results} faces={faces} person={d.person} />
    </DrawerProvider>,
  );
}
