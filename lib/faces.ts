import { notables, people } from "./api";
import type { Faces } from "@/components/results/Avatars";

/* The one face map every page draws from. Never take a person's face from the
   face gallery: its clusters get renumbered, so the same name would show two
   different faces. */
export async function faceMap(workspace: string): Promise<Faces> {
  const [folk, notes] = await Promise.all([
    people(workspace).catch(() => []),
    notables(workspace).catch(() => null),
  ]);
  const faces: Faces = {};
  for (const p of folk) if (p.face) faces[p.name] = p.face;
  return { ...faces, ...(notes?.faces ?? {}) };
}
