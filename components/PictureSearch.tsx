"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { SceneMatch } from "@/lib/api";
import type { Faces } from "@/components/results/Avatars";
import { DrawerProvider } from "@/components/results/Drawer";
import { SceneGroups, byEpisode } from "@/components/SceneGroups";
import { PICTURE_EDGE, PICTURE_MAX_BYTES, shrunk } from "@/lib/upload";

/* Shrunk and re-encoded as a JPEG here so any picture the browser can open works, a HEIC included. The
   route and the api hold their own caps: shrinking is kindness to a phone, never the defence. */

type State =
  | { at: "idle" }
  | { at: "sending"; preview: string }
  | { at: "done"; preview: string; match: SceneMatch }
  | { at: "error"; preview: string | null; message: string };

type Picture = {
  state: State; busy: boolean; dragging: boolean;
  search: (file: File | null | undefined) => void; clear: () => void;
  workspace: string; faces: Faces; nouns: { one: string; many: string };
};

const Ctx = createContext<Picture | null>(null);
const use = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("PictureButton and PictureResults need a PictureProvider");
  return c;
};

/* past this the browser would decode tens of megapixels just to shrink them */
const OPEN_AT_MOST = 40 * 1024 * 1024;
/* the preview's long edge: shown at 96 px, drawn at twice that for a sharp screen */
const PREVIEW_EDGE = 192;

/* A `data:` URL, not an object URL: the site's CSP allows `data:` images and not `blob:` ones. */
async function prepare(file: File): Promise<{ blob: Blob; preview: string }> {
  // honours the photo's rotation tag by default ("from-image")
  const bitmap = await createImageBitmap(file);
  const draw = (edge: number) => {
    const { width, height } = shrunk(bitmap.width, bitmap.height, edge);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    return canvas;
  };
  const preview = draw(PREVIEW_EDGE).toDataURL("image/jpeg", 0.8);
  const full = draw(PICTURE_EDGE);
  bitmap.close();
  const blob: Blob = await new Promise((ok, fail) =>
    full.toBlob((b) => (b ? ok(b) : fail(new Error("encode"))), "image/jpeg", 0.88));
  return { blob, preview };
}

function said(status: number, detail: unknown): string {
  if (status === 503) return "The archive is busy right now. Try again in a moment.";
  if (status === 429) return "Too many searches at once. Wait a few seconds and try again.";
  if (typeof detail === "string" && detail) return detail[0].toUpperCase() + detail.slice(1) + ".";
  return "That picture could not be searched.";
}

const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

export function PictureProvider({ workspace, faces, nouns, children }: {
  workspace: string; faces: Faces; nouns: { one: string; many: string }; children: ReactNode;
}) {
  const [state, setState] = useState<State>({ at: "idle" });
  const [dragging, setDragging] = useState(false);
  const busy = state.at === "sending";

  const search = useCallback(async (file: File | null | undefined) => {
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) {
      setState({ at: "error", preview: null, message: "That is not a picture." });
      return;
    }
    if (file.size > OPEN_AT_MOST) {
      setState({ at: "error", preview: null, message: "That picture is too large to open. Try a screenshot." });
      return;
    }
    let preview: string | null = null;
    try {
      const ready = await prepare(file);
      preview = ready.preview;
      setState({ at: "sending", preview });
      if (ready.blob.size > PICTURE_MAX_BYTES) throw new Error("too large");
      const res = await fetch(`/api/picture/${encodeURIComponent(workspace)}`, {
        method: "POST", body: ready.blob, headers: { "content-type": "image/jpeg" },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setState({ at: "error", preview, message: said(res.status, body?.detail) });
        return;
      }
      setState({ at: "done", preview, match: body as SceneMatch });
    } catch {
      setState({ at: "error", preview, message: "That picture could not be read. Try a screenshot." });
    }
  }, [busy, workspace]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        void search(file);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [search]);

  const clear = useCallback(() => setState({ at: "idle" }), []);

  return (
    <Ctx.Provider value={{ state, busy, dragging, search, clear, workspace, faces, nouns }}>
      <div
        className={dragging ? "pic-dropping" : undefined}
        onDragEnter={(e) => { if (hasFiles(e)) setDragging(true); }}
        onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void search(e.dataTransfer.files?.[0]); }}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function PictureButton() {
  const { busy, search } = use();
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="modes pic-pill">
      <button type="button" disabled={busy} onClick={() => input.current?.click()}
              aria-label="Search with a picture"
              data-tip="Search with a picture: a screenshot finds the moment it came from. You can also drop one on the page, or paste one.">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.5" y="3.5" width="13" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8" cy="8.5" r="2.6" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5.5 3.5l1-2h3l1 2" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {busy ? "reading" : "picture"}
      </button>
      <input ref={input} type="file" accept="image/*" hidden
             onChange={(e) => { void search(e.target.files?.[0]); e.target.value = ""; }} />
    </span>
  );
}

export function PictureResults({ children }: { children: ReactNode }) {
  const { state, clear, workspace, faces, nouns } = use();
  if (state.at === "idle") return <>{children}</>;
  const results = state.at === "done" ? state.match.results : [];
  const groups = state.at === "done" ? byEpisode(results).length : 0;
  return (
    <div aria-live="polite">
      <div className="resultcount">
        {state.at === "sending" && <>Looking for this picture&hellip;</>}
        {state.at === "error" && <>&nbsp;</>}
        {state.at === "done" && (results.length
          ? <><b>{results.length}</b> {results.length === 1 ? "moment" : "moments"} in <b>{groups}</b> {groups === 1 ? nouns.one : nouns.many}</>
          : <>Nothing in frame looks like this picture.</>)}
      </div>
      <p className="sc-notice">
        {state.preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pic-preview" src={state.preview} alt="" />
        )}
        <span>
          {state.at === "error" ? state.message : (
            <>Moments that look like this picture. A screenshot finds its moment; a tight crop often will not, and the set looks like many {nouns.many}.</>
          )}
          {" "}<button type="button" className="sc-alt pic-clear" onClick={clear}>Clear</button>
        </span>
      </p>
      {state.at === "done" && (
        <DrawerProvider>
          <SceneGroups workspace={workspace} results={results} faces={faces} person={state.match.person} />
        </DrawerProvider>
      )}
    </div>
  );
}
