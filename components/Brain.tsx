"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Simulation } from "d3-force";
import type { LoreEdge, LoreGraph, LoreNode } from "@/lib/api";
import { AI_DISCLOSURE, H, W, aliveIn, placed, settled, simulation, type Edge, type Layout, type Node, fit, graphBox, keepInFrame, kindColour, kindCounts, kindsFor, labelVisible, panBy, zoomFloor, placeLabels, radius, relationSays, rotateAbout, toScreen, toWorld, VIEW_HOME, visible, years, zoomAbout, type LabelBox, type View } from "@/lib/brain";
import { ws } from "@/lib/href";

/* Drawn on a canvas; the server-rendered SVG underneath, from the same positions, is what a crawler or a reader without JavaScript gets. */

const LABEL_ALWAYS = 14;

export function Brain({ workspace, graph, layout }: { workspace: string; graph: LoreGraph; layout?: Layout }) {
  const all = graph.nodes;
  const ys = useMemo(() => years(all), [all]);
  const counts = useMemo(() => kindCounts(all), [all]);
  const kindList = useMemo(() => kindsFor(graph), [graph]);
  const [kinds, setKinds] = useState<Set<string>>(new Set());
  const [year, setYear] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const shown = useMemo(() => visible(graph, kinds, year), [graph, kinds, year]);
  /* The unfiltered map arrives laid out by the server; a filter is a different graph and is laid out here. */
  const frame = useMemo(() => (kinds.size === 0 && year === null && layout && placed(shown.nodes, shown.edges, layout))
    || settled(shown.nodes, shown.edges), [shown, layout, kinds, year]);
  const nodes = frame.ns, edges = frame.es;
  const bySlug = useMemo(() => new Map(nodes.map((n) => [n.slug, n])), [nodes]);
  const big = useMemo(() => new Set(nodes.slice().sort((a, b) => b.refs - a.refs).slice(0, LABEL_ALWAYS).map((n) => n.slug)), [nodes]);

  /* The draw loop reads refs: these change sixty times a second, and React state would re-render the toolbar with them. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodesRef = useRef<Node[]>(nodes);
  nodesRef.current = nodes;
  const simRef = useRef<Simulation<Node, Edge> | null>(null);
  const viewRef = useRef<View>(VIEW_HOME);
  const hoverRef = useRef<string | null>(null);
  const selRef = useRef<string | null>(null);
  const dirty = useRef(true);
  /* Until the first gesture the frame follows the layout as it spreads; after it, nothing moves the frame. */
  const touched = useRef(false);
  const [cursor, setCursor] = useState<"grab" | "grabbing" | "pointer">("grab");
  useEffect(() => { selRef.current = sel; dirty.current = true; }, [sel]);

  /* The graph stays on screen through every gesture; the box is taken from where the nodes are now, since the layout keeps running. */
  const setView = useCallback((f: (v: View) => View) => {
    touched.current = true;
    viewRef.current = keepInFrame(f(viewRef.current), graphBox(nodesRef.current), { w: W, h: H });
    dirty.current = true;
  }, []);
  const zoomBy = (v: View, factor: number, at: { x: number; y: number }) =>
    zoomAbout(v, factor, at, zoomFloor(fit(nodesRef.current, { w: W, h: H }).k));

  /* svg/canvas user units, independent of how big the element is on screen */
  const point = useCallback((e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  }, []);

  const nodeAt = useCallback((p: { x: number; y: number }): Node | null => {
    const v = viewRef.current, w = toWorld(p, v);
    let best: Node | null = null, bestD = Infinity;
    for (const n of nodes) {
      if (n.x === undefined || n.y === undefined) continue;
      const d = Math.hypot(n.x - w.x, n.y - w.y);
      /* a generous target at low zoom, where a node is four pixels across */
      if (d < Math.max(n.r, 8 / v.k) && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }, [nodes]);

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const want = { w: Math.round(W * dpr), h: Math.round(H * dpr) };
    if (cv.width !== want.w || cv.height !== want.h) { cv.width = want.w; cv.height = want.h; }
    const v = viewRef.current;
    const css = getComputedStyle(cv);
    const ink = css.getPropertyValue("--ink").trim() || "#111";
    const paper = css.getPropertyValue("--surface").trim() || "#fff";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const hovered = hoverRef.current, picked = selRef.current;
    /* Picking dims the rest of the map; hovering only lights what it touches, since dimming on hover flashed the whole map grey. */
    const focus = picked, emph = picked ?? hovered;
    const near = new Set<string>();
    const lit = new Set<string>();
    for (const [who, into] of [[focus, near], [emph, lit]] as const) {
      if (!who) continue;
      into.add(who);
      for (const l of edges) {
        const a = (l.source as Node).slug, b = (l.target as Node).slug;
        if (a === who) into.add(b);
        if (b === who) into.add(a);
      }
    }

    // the edges touching the focus last, so they sit on top
    const order = emph ? [...edges].sort((x, y) => Number(touches(x, emph)) - Number(touches(y, emph))) : edges;
    for (const l of order) {
      const s = l.source as Node, t = l.target as Node;
      if (s.x === undefined || t.x === undefined) continue;
      const a = toScreen({ x: s.x, y: s.y! }, v), b = toScreen({ x: t.x, y: t.y! }, v);
      const shown = !focus || touches(l, focus);
      const strong = emph ? touches(l, emph) : false;
      ctx.strokeStyle = shown ? kindColour(s, strong ? 0.85 : 0.28, 45) : "rgba(130,130,150,.07)";
      ctx.lineWidth = strong ? 1.6 : 0.8;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    for (const n of nodes) {
      if (n.x === undefined || n.y === undefined) continue;
      const p = toScreen({ x: n.x, y: n.y }, v);
      const r = Math.max(1.5, n.r * v.k);
      if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) continue;
      const on = !focus || near.has(n.slug);
      const strong = emph ? lit.has(n.slug) : true;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = kindColour(n, on ? (strong ? 0.8 : 0.45) : 0.12, 62);
      ctx.fill();
      ctx.lineWidth = n.slug === picked ? 2.5 : n.slug === hovered ? 2 : 1;
      ctx.strokeStyle = n.slug === picked || n.slug === hovered ? ink : kindColour(n, on ? 0.9 : 0.15, 38);
      ctx.stroke();
      if (n.fx != null) {                       // pinned by a reader
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
        ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = kindColour(n, 0.9, 38);
        ctx.stroke(); ctx.setLineDash([]);
      }
    }

    ctx.font = "500 12px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const boxes: LabelBox[] = [];
    for (const n of nodes) {
      if (n.x === undefined || n.y === undefined) continue;
      const forced = n.slug === picked || n.slug === hovered || big.has(n.slug) || lit.has(n.slug);
      if (!labelVisible(n.r, v, forced)) continue;
      if (focus && !near.has(n.slug)) continue;
      const p = toScreen({ x: n.x, y: n.y }, v);
      boxes.push({ slug: n.slug, x: p.x, y: p.y + Math.max(1.5, n.r * v.k) + 13, h: 12,
                   w: ctx.measureText(n.name).width,
                   priority: (forced ? 1e6 : 0) + n.refs });
    }
    const drawn = placeLabels(boxes, { w: W, h: H });
    /* The canvas has no DOM, so what the frame shows goes on the element for the browser test. */
    cv.dataset.view = [v.k, v.tx, v.ty, v.rot].map((x) => Math.round(x * 100) / 100).join(",");
    cv.dataset.labels = String(drawn.size);
    cv.dataset.onscreen = String(nodes.filter((n) => {
      if (n.x === undefined || n.y === undefined) return false;
      const p = toScreen({ x: n.x, y: n.y }, v);
      return p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
    }).length);
    cv.dataset.total = String(nodes.length);
    for (const b of boxes) {
      if (!drawn.has(b.slug)) continue;
      const n = bySlug.get(b.slug)!;
      ctx.lineWidth = 3; ctx.strokeStyle = paper || "#fff";
      ctx.strokeText(n.name, b.x, b.y);        // halo, so a name over a line still reads
      ctx.fillStyle = ink;
      ctx.fillText(n.name, b.x, b.y);
    }
  }, [nodes, edges, bySlug, big]);

  useEffect(() => {
    setMounted(true);
    viewRef.current = fit(nodes, { w: W, h: H });
    const sim = simulation(nodes, edges).alpha(0.4).alphaDecay(0.015);
    simRef.current = sim;
    let ticks = 0;
    sim.on("tick", () => {
      dirty.current = true;
      if (!touched.current && ++ticks % 12 === 0) viewRef.current = fit(nodes, { w: W, h: H });
    });
    sim.on("end", () => { if (!touched.current) { viewRef.current = fit(nodes, { w: W, h: H }); dirty.current = true; } });
    let raf = 0;
    const loop = () => { if (dirty.current) { dirty.current = false; draw(); } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); sim.stop(); simRef.current = null; };
  }, [nodes, edges, draw]);

  useEffect(() => {
    const onResize = () => { dirty.current = true; };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "pan" | "node" | "pinch"; slug?: string; dist?: number; angle?: number } | null>(null);
  const moved = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = point(e);
    pointers.current.set(e.pointerId, p);
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: "pinch", dist: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
      return;
    }
    const hit = nodeAt(p);
    if (hit) {
      gesture.current = { kind: "node", slug: hit.slug };
      hit.fx = hit.x; hit.fy = hit.y;
      simRef.current?.alphaTarget(0.25).restart();
      setCursor("grabbing");
    } else {
      gesture.current = { kind: "pan" };
      setCursor("grabbing");
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const now = point(e);
    if (!gesture.current) {
      const hit = nodeAt(now);
      const slug = hit?.slug ?? null;
      if (slug !== hoverRef.current) { hoverRef.current = slug; dirty.current = true; setCursor(slug ? "pointer" : "grab"); }
      return;
    }
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, now);
    if (Math.hypot(now.x - prev.x, now.y - prev.y) > 1) moved.current = true;
    const g = gesture.current;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y), angle = Math.atan2(b.y - a.y, b.x - a.x);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setView((v) => {
        let next = g.dist ? zoomBy(v, dist / g.dist, mid) : v;
        if (g.angle !== undefined) next = rotateAbout(next, angle - g.angle, mid);
        return next;
      });
      g.dist = dist; g.angle = angle;
      return;
    }
    if (g.kind === "pan") { setView((v) => panBy(v, now.x - prev.x, now.y - prev.y)); return; }
    if (g.kind === "node" && g.slug) {
      const n = bySlug.get(g.slug);
      if (!n) return;
      const w = toWorld(now, viewRef.current);
      n.fx = w.x; n.fy = w.y;
      simRef.current?.alphaTarget(0.25).restart();
      dirty.current = true;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    setCursor("grab");
    if (!g) return;
    if (g.kind === "node" && g.slug) {
      simRef.current?.alphaTarget(0);
      /* fx/fy stay set: a dragged node stays where it was put until a double-click hands it back. */
      if (!moved.current) setSel(g.slug);
    }
    if (g.kind === "pan" && !moved.current) setSel(null);
  };

  const unpin = (slug: string) => {
    const n = bySlug.get(slug);
    if (n) { n.fx = null; n.fy = null; }
    simRef.current?.alpha(0.25).restart();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const hit = nodeAt(point(e));
    if (hit) unpin(hit.slug);
  };

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      setView((v) => zoomBy(v, Math.pow(0.9985, ev.deltaY), point(ev)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [point, setView]);

  const centre = { x: W / 2, y: H / 2 };
  const reset = () => { touched.current = false; viewRef.current = fit(nodes, { w: W, h: H }); dirty.current = true; simRef.current?.alpha(0.12).restart(); };
  const current = sel ? bySlug.get(sel) ?? null : null;
  const needle = q.trim().toLowerCase();
  const matches = needle.length > 1
    ? nodes.filter((n) => n.name.toLowerCase().includes(needle) || n.slug.includes(needle)).sort((a, b) => b.refs - a.refs)
    : [];
  const goTo = (slug: string) => {
    setSel(slug);
    const n = bySlug.get(slug);
    if (!n || n.x === undefined || n.y === undefined) return;
    setView((v) => {
      const k = Math.max(v.k, 1.5);
      const c = Math.cos(v.rot), s = Math.sin(v.rot);
      return { ...v, k, tx: centre.x - k * (c * n.x! - s * n.y!), ty: centre.y - k * (s * n.x! + c * n.y!) };
    });
  };

  const toggle = (k: string) => setKinds((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });

  return (
    <div className="br">
      <div className="br-bar">
        <div className="br-kinds" role="group" aria-label="Kinds">
          {kindList.filter((k) => (counts[k.kind] ?? 0) > 0).map((k) => (
            <button key={k.kind} type="button" data-kind={k.kind}
                    className={`br-kind${kinds.size === 0 || kinds.has(k.kind) ? " on" : ""}`}
                    style={{ ["--kc" as string]: kindColour(k, 1, 55) }}
                    aria-pressed={kinds.has(k.kind)}
                    onClick={() => toggle(k.kind)}>
              <i className="br-dot" />{k.label}<span className="num">{counts[k.kind]}</span>
            </button>
          ))}
          {kinds.size > 0 && <button type="button" className="br-clear" onClick={() => setKinds(new Set())}>all kinds</button>}
        </div>
        <div className="br-tools">
          <input className="bm-find" type="search" placeholder="find a node" value={q}
                 onChange={(e) => setQ(e.target.value)} aria-label="Find a node" />
          {ys.length > 1 && (
            <label className="bd-year">
              <span>year</span>
              <input type="range" min={0} max={ys.length} value={year ? ys.indexOf(year) : ys.length}
                     onChange={(e) => { const i = Number(e.target.value); setYear(i >= ys.length ? null : ys[i]); }}
                     aria-label="Year" />
              <b>{year ?? "all"}</b>
            </label>
          )}
        </div>
      </div>

      {matches.length > 0 && (
        <ul className="br-hits">
          {matches.slice(0, 8).map((n) => (
            <li key={n.slug}>
              <button type="button" onClick={() => { goTo(n.slug); setQ(""); }}>{n.name}</button>
              <span className="faint num">{n.kind_label ?? n.kind} · {n.refs.toLocaleString()} refs</span>
            </li>
          ))}
        </ul>
      )}

      <div className="bm-grid">
        <div className="br-canvas">
          <canvas ref={canvasRef} className={`br-cv${mounted ? " on" : ""}`} style={{ cursor }}
                  aria-hidden="true"
                  onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick} />
          <svg viewBox={`0 0 ${W} ${H}`} className={`br-svg${mounted ? " off" : ""}`} aria-hidden={mounted}
               role="img" aria-label="The archive's people, bits and events, and how they connect">
            {edges.map((l, i) => {
              const s = l.source as Node, t = l.target as Node;
              return <line key={i} className="br-e" x1={s.x} y1={s.y} x2={t.x} y2={t.y} />;
            })}
            {nodes.map((n) => (
              <g key={n.slug} className="br-n" data-kind={n.kind} transform={`translate(${n.x},${n.y})`}>
                <circle r={n.r} />
                {big.has(n.slug) && <text className="br-lab" y={n.r + 11} textAnchor="middle">{n.name}</text>}
              </g>
            ))}
          </svg>
          <div className="br-ctl" role="group" aria-label="View">
            <button type="button" onClick={() => setView((v) => zoomBy(v, 1.35, centre))} aria-label="Zoom in">+</button>
            <button type="button" onClick={() => setView((v) => zoomBy(v, 1 / 1.35, centre))} aria-label="Zoom out">−</button>
            <button type="button" onClick={() => setView((v) => rotateAbout(v, -Math.PI / 12, centre))} aria-label="Rotate left">↺</button>
            <button type="button" onClick={() => setView((v) => rotateAbout(v, Math.PI / 12, centre))} aria-label="Rotate right">↻</button>
            <button type="button" onClick={reset} aria-label="Fit everything">fit</button>
          </div>
          <p className="br-foot faint">
            {nodes.length.toLocaleString()} nodes · {edges.length.toLocaleString()} connections{year ? ` · ${year}` : ""}.
            {" "}Size is how much evidence a node carries; colour is its kind; a line is a connection.
            {" "}<span className="br-how">Drag to move, scroll to zoom, twist or ↺↻ to turn. Pull a node out and it stays put; double-click it to let go.</span>
          </p>
        </div>
        <aside className="br-panel">
          {current ? <Panel workspace={workspace} n={current} nodes={nodes} edges={edges} year={year} onPick={goTo} onUnpin={unpin} />
                   : <Intro nodes={nodes} onPick={goTo} />}
        </aside>
      </div>
    </div>
  );
}

const touches = (l: Edge, slug: string) => (l.source as Node).slug === slug || (l.target as Node).slug === slug;

function Intro({ nodes, onPick }: { nodes: Node[]; onPick: (slug: string) => void }) {
  const top = nodes.slice().sort((a, b) => b.refs - a.refs).slice(0, 10);
  return (
    <>
      <div className="ep-sub" style={{ marginTop: 0 }}>Lore</div>
      <p className="br-lede">Everything the archive keeps coming back to, pointed at the seconds where it happens. {AI_DISCLOSURE} Click anything.</p>
      <div className="bd-k">Carrying the most</div>
      {top.map((n) => (
        <button key={n.slug} type="button" className="bd-row bd-rowbtn" onClick={() => onPick(n.slug)}>
          <b>{n.name}</b><span>{n.refs.toLocaleString()} refs · {n.episodes.toLocaleString()} episodes</span>
        </button>
      ))}
    </>
  );
}

function Panel({ workspace, n, nodes, edges, year, onPick, onUnpin }: {
  workspace: string; n: Node; nodes: Node[]; edges: Edge[]; year: string | null;
  onPick: (slug: string) => void; onUnpin: (slug: string) => void;
}) {
  const mine = edges.filter((l) => touches(l, n.slug));
  const ys = years(nodes);
  const mx = Math.max(1, ...ys.map((y) => n.by_year[y] ?? 0));
  return (
    <>
      <div className="ep-sub" style={{ marginTop: 0 }}>{n.kind_label ?? n.kind}</div>
      <h2 className="bd-h"><i className="br-dot" style={{ ["--kc" as string]: kindColour(n, 1, 55) }} />{n.name}</h2>
      <div className="bd-num">{n.refs.toLocaleString()}<small>refs · {n.episodes.toLocaleString()} episodes{n.first ? ` · ${n.first.slice(0, 4)} → ${n.last?.slice(0, 4)}` : ""}</small></div>
      {ys.length > 0 && (
        <>
          <div className="bd-yrs">{ys.map((y) => <i key={y} className={year === y ? "on" : undefined}
                                                     style={{ height: `${Math.max(4, (100 * (n.by_year[y] ?? 0)) / mx)}%` }}
                                                     title={`${y}: ${n.by_year[y] ?? 0} refs`} />)}</div>
          <div className="bd-yrs-ax"><span>{ys[0]}</span><span>{ys[ys.length - 1]}</span></div>
        </>
      )}
      {n.summary && <p className="br-sum">{n.summary}</p>}
      {n.fx != null && <button type="button" className="br-unpin" onClick={() => onUnpin(n.slug)}>let go of this one</button>}
      <div className="bd-k">Connected to</div>
      {mine.length === 0 && <p className="faint">Nothing connected yet.</p>}
      {mine.slice(0, 10).map((l, i) => {
        const out = (l.source as Node).slug === n.slug;
        const o = (out ? l.target : l.source) as Node;
        return (
          <button type="button" className="bd-row bd-rowbtn" key={i} onClick={() => onPick(o.slug)}>
            <b>{o.name}</b><span>{relationSays(l.e.relation, out ? "out" : "in")}</span>
          </button>
        );
      })}
      <Link className="bd-act" href={`${ws(workspace)}/lore/${encodeURIComponent(n.slug)}`}>Open {n.name} →</Link>
    </>
  );
}

export function NearbyChips({ workspace, items }: {
  workspace: string; items: { slug: string; name: string; kind: string; hue?: number | null; relation?: string; direction?: "in" | "out" }[];
}) {
  if (items.length === 0) return <p className="faint">Nothing connected yet.</p>;
  return (
    <ul className="br-chips">
      {items.map((e) => (
        <li key={`${e.slug}-${e.relation ?? ""}-${e.direction ?? ""}`}>
          <Link prefetch={false} href={`${ws(workspace)}/lore/${encodeURIComponent(e.slug)}`} className="br-chip"
                data-kind={e.kind} style={{ ["--kc" as string]: kindColour(e, 1, 55) }}>
            {e.relation && <span className="br-rel">{relationSays(e.relation, e.direction ?? "out")}</span>}
            <b>{e.name}</b>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export { aliveIn };
