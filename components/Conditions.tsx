"use client";

import type { Vocabulary } from "@/lib/api";

export type Leaf = { field: string; op: string; value: string | (string | number)[] };
export type Group = { all: Node[] } | { any: Node[] };
export type Node = Leaf | Group;

export const isGroup = (n: Node): n is Group =>
  Object.prototype.hasOwnProperty.call(n, "all") ||
  Object.prototype.hasOwnProperty.call(n, "any");
const joinerOf = (g: Group) => ("all" in g ? "all" : "any") as "all" | "any";
const kidsOf = (g: Group) => ("all" in g ? g.all : g.any);

export const emptyLeaf = (vocab: Vocabulary): Leaf => {
  const f = vocab.fields[0];
  return { field: f.id, op: f.ops[0], value: "" };
};

/* Edits rebuild down a path ([1, 0] is the second child's first child), so a nested edit never
   mutates a sibling. */
function replaceAt(node: Node, path: number[], next: Node | null): Node | null {
  if (!path.length) return next;
  if (!isGroup(node)) return node;
  const joiner = joinerOf(node);
  const kids = kidsOf(node).slice();
  const [head, ...rest] = path;
  const child = replaceAt(kids[head], rest, next);
  if (child === null) kids.splice(head, 1);
  else kids[head] = child;
  if (!kids.length) return null;
  return { [joiner]: kids } as Group;
}

/* Glued exactly as the server glues its own label: same word order, `any` parenthesised and `all`
   not. */
export function sayTree(vocab: Vocabulary, node: Node | null): string {
  if (!node) return "";
  if (isGroup(node)) {
    const joiner = joinerOf(node);
    const said = kidsOf(node).map((k) => sayTree(vocab, k)).filter(Boolean);
    const inner = said.join(joiner === "all" ? " and " : " or ");
    /* a group of one is that one: the server normalises the wrapper away */
    return joiner === "any" && said.length > 1 ? `(${inner})` : inner;
  }
  const label = vocab.fields.find((f) => f.id === node.field)?.label
    ?? node.field;
  if (node.op === "between") {
    const [a, b] = Array.isArray(node.value) ? node.value : ["", ""];
    return a === "" && b === "" ? "" : `${label} ${a}–${b}`;
  }
  return node.value === "" ? "" : `${label} ${node.op} ${node.value}`;
}

export function mentions(node: Node | null, field: string): boolean {
  if (!node) return false;
  if (isGroup(node)) return kidsOf(node).some((k) => mentions(k, field));
  return node.field === field;
}

/* The value is left empty on purpose: do not guess the word. A no-op when the field is already
   constrained, so it cannot fight a user who is editing. */
export function ensureField(node: Node | null, field: string): Node {
  const leaf: Leaf = { field, op: "is", value: "" };
  if (!node) return { all: [leaf] };
  if (mentions(node, field)) return node;
  if (isGroup(node) && "all" in node) return { all: [...node.all, leaf] };
  return { all: [node, leaf] };
}

/* Which values of `field` a subtree still permits, or null for "any". Must match the server: `all`
   intersects, `any` unions but only when every branch constrains the field. */
function allowed(node: Node | null, field: string): Set<string> | null {
  if (!node) return null;
  if (isGroup(node)) {
    const kids = kidsOf(node).map((k) => allowed(k, field));
    const named = kids.filter((k): k is Set<string> => k !== null);
    if ("all" in node) {
      if (!named.length) return null;
      return named.reduce((a, b) =>
        new Set([...a].filter((v) => b.has(v))));
    }
    if (named.length !== kids.length) return null;
    return named.length
      ? new Set(named.flatMap((s) => [...s]))
      : null;
  }
  /* only `is` pins a value: `is not` and the range operators narrow without
     naming one, and treating them as pins would refuse answerable questions */
  return node.field === field && node.op === "is"
    ? new Set([String(node.value)])
    : null;
}

export function impossible(node: Node | null, vocab: Vocabulary,
                           singles: string[]): string | null {
  for (const field of singles) {
    const a = allowed(node, field);
    if (a && a.size === 0) {
      const label = vocab.fields.find((f) => f.id === field)?.label ?? field;
      return `${label} cannot be two things at once: use "any of" to accept either`;
    }
  }
  return null;
}

type Field = Vocabulary["fields"][number];

/* Must refuse exactly what the server would, but at the field instead of after a round trip. */
export function leafError(leaf: Leaf, field: Field): string | null {
  if (leaf.op === "between") {
    const [a, b] = (Array.isArray(leaf.value) ? leaf.value : ["", ""])
      .map((x) => String(x ?? "").trim());
    if (!a || !b) return "needs two years";
    if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return "years are numbers";
    return null;
  }
  const v = String(leaf.value ?? "").trim();
  if (!v) return "needs a value";
  if (field.kind === "year" && !/^\d+$/.test(v)) return "must be a year";
  if (field.kind === "word" && /\s/.test(v)) return "one word at a time";
  if (field.values.length && !field.values.includes(v)) return "pick one";
  return null;
}

export function treeIncomplete(node: Node | null, vocab: Vocabulary): boolean {
  if (!node) return false;
  if (isGroup(node)) return kidsOf(node).some((k) => treeIncomplete(k, vocab));
  const field = vocab.fields.find((f) => f.id === node.field) ?? vocab.fields[0];
  return leafError(node, field) !== null;
}

export function ConditionGroup({ vocab, node, path, depth, onChange }: {
  vocab: Vocabulary;
  node: Node;
  path: number[];
  depth: number;
  onChange: (path: number[], next: Node | null) => void;
}) {
  if (!isGroup(node)) {
    return <ConditionRow vocab={vocab} leaf={node} path={path} onChange={onChange} />;
  }
  const joiner = joinerOf(node);
  const kids = kidsOf(node);
  const canNest = depth + 1 < vocab.limits.depth;

  return (
    <div className="cond-group" data-depth={depth}>
      <div className="cond-joiner">
        <button type="button" className={joiner === "all" ? "on" : ""}
                onClick={() => onChange(path, { all: kids } as Group)}>all of</button>
        <button type="button" className={joiner === "any" ? "on" : ""}
                onClick={() => onChange(path, { any: kids } as Group)}>any of</button>
      </div>
      <div className="cond-kids">
        {kids.map((kid, i) => (
          <ConditionGroup key={i} vocab={vocab} node={kid} depth={depth + 1}
                          path={[...path, i]} onChange={onChange} />
        ))}
        <div className="cond-add">
          <button type="button"
                  onClick={() => onChange(path, {
                    [joiner]: [...kids, emptyLeaf(vocab)],
                  } as Group)}>+ condition</button>
          {canNest ? (
            <button type="button"
                    onClick={() => onChange(path, {
                      [joiner]: [...kids, { any: [emptyLeaf(vocab)] }],
                    } as Group)}>+ group</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ConditionRow({ vocab, leaf, path, onChange }: {
  vocab: Vocabulary;
  leaf: Leaf;
  path: number[];
  onChange: (path: number[], next: Node | null) => void;
}) {
  const field = vocab.fields.find((f) => f.id === leaf.field) ?? vocab.fields[0];
  const op = field.ops.includes(leaf.op) ? leaf.op : field.ops[0];
  const between = op === "between";
  const pair = Array.isArray(leaf.value) ? leaf.value : ["", ""];
  const set = (patch: Partial<Leaf>) => onChange(path, { ...leaf, op, ...patch });
  /* `bad` also drives the red border, so an empty field cannot be mistaken for its own greyed
     placeholder. */
  const bad = leafError(leaf, field);
  const mark = bad ? " invalid" : "";

  return (
    <div className={`cond-row${bad ? " has-error" : ""}`}>
      <select value={field.id}
              onChange={(e) => {
                const f = vocab.fields.find((x) => x.id === e.target.value)!;
                onChange(path, { field: f.id, op: f.ops[0], value: "" });
              }}>
        {vocab.fields.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>

      <select value={op} onChange={(e) => set({ op: e.target.value, value: e.target.value === "between" ? ["", ""] : "" })}>
        {field.ops.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>

      {between ? (
        <span className={`cond-pair${mark}`}>
          <input type="text" inputMode="numeric" value={String(pair[0] ?? "")}
                 aria-label="from" placeholder="2024" aria-invalid={!!bad}
                 onChange={(e) => set({ value: [e.target.value, pair[1]] })} />
          <input type="text" inputMode="numeric" value={String(pair[1] ?? "")}
                 aria-label="to" placeholder="2026" aria-invalid={!!bad}
                 onChange={(e) => set({ value: [pair[0], e.target.value] })} />
        </span>
      ) : field.values.length ? (
        <select className={mark.trim()} value={String(leaf.value ?? "")}
                aria-invalid={!!bad}
                onChange={(e) => set({ value: e.target.value })}>
          <option value="">…</option>
          {field.values.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      ) : (
        <input type="search" className={mark.trim()} value={String(leaf.value ?? "")}
               aria-label={field.label} autoComplete="off" spellCheck={false}
               aria-invalid={!!bad}
               maxLength={vocab.limits.value}
               placeholder={field.kind === "year" ? "2024"
                          : field.kind === "person" ? "a name" : "a word"}
               onChange={(e) => set({ value: e.target.value })} />
      )}

      <button type="button" className="cond-drop" aria-label="remove"
              onClick={() => onChange(path, null)}>×</button>

      {bad ? <p className="cond-error">{bad}</p> : null}
    </div>
  );
}

export { replaceAt };
