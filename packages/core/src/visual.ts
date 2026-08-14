import type { KernelState } from "@valoric/kernel";

/** A visual element interpreted from the kernel's folded state. */
export interface VisualElement {
  readonly id: string;
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly label: string;
  readonly fontSize: number;
  readonly selected: boolean;
}

interface RawNode {
  readonly id: string;
  readonly fields: Record<string, number>;
}

function parseNodes(state: KernelState): readonly RawNode[] {
  const nodeMap = new Map<string, Record<string, number>>();
  for (const [path, fieldMap] of state.nodes) {
    const match = /^node\/([^/]+)\/(.+)$/.exec(path);
    if (!match) continue;
    const id = match[1]!;
    const field = match[2]!;
    if (!nodeMap.has(id)) nodeMap.set(id, {});
    const node = nodeMap.get(id)!;
    const value = fieldMap.get("v");
    if (value !== undefined) {
      node[field] = value;
    }
  }
  return Array.from(nodeMap.entries()).map(([id, fields]) => ({ id, fields }));
}

/**
 * Interpret a KernelState as visual elements. Paths starting with
 * "node/<id>/" are grouped by id and read as visual properties:
 *   kind, x, y, w, h, text, size, name → v (i64)
 * Unknown hashes fall back to the raw numeric value as label.
 */
export function interpretAsVisual(state: KernelState, selectedPath: string | null): VisualElement[] {
  const nodes = parseNodes(state);
  return nodes.map((node) => {
    const kind = unhash(node.fields.kind ?? 0);
    const name = unhash(node.fields.name ?? 0);
    const text = unhash(node.fields.text ?? 0);
    const label = name || text || kind || node.id;
    return {
      id: node.id,
      kind,
      x: node.fields.x ?? 0,
      y: node.fields.y ?? 0,
      w: node.fields.w ?? 100,
      h: node.fields.h ?? 60,
      label,
      fontSize: node.fields.size ?? 14,
      selected: selectedPath === node.id,
    };
  });
}

// Deterministic hash → string reverse lookup for known demo values.
const KNOWN: ReadonlyMap<number, string> = new Map([
  [hash("frame"), "frame"],
  [hash("text"), "text"],
  [hash("button"), "button"],
  [hash("shape"), "shape"],
  [hash("Hello Valoric"), "Hello Valoric"],
  [hash("Get Started"), "Get Started"],
  [hash("Card"), "Card"],
]);

function unhash(h: number): string {
  return KNOWN.get(h) ?? String(h);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >> 0;
}
