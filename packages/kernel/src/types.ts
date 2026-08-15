// Kernel domain model — a faithful TS mirror of the Rust core
// (core/src/{fold,event,op}.rs). The document is the folded State:
// path → sorted field-name → i64. Events are the only durable truth; state
// is a read of the log. Neighbors talk to the kernel ONLY through the
// Kernel interface in ./kernel.ts — never through these raw shapes
// directly. This file is the vocabulary, not the seam.

export type Writer = "human" | "golem" | "import";

export type EventKind = "set" | "mark_open" | "mark_close" | "remove";

export interface KernelEvent {
  /** Globally unique event ID (UUID v4). Used for CRDT deduplication. */
  readonly id: string;
  readonly seq: number;
  readonly t: number;
  readonly writer: Writer;
  readonly kind: EventKind;
  readonly path: string;
  /** field → i64 for `set`; field → null (absent) for `remove`. */
  readonly fields: Readonly<Record<string, number | null>>;
}

/** The folded document: path → sorted field → i64. Immutable. */
export interface KernelState {
  readonly nodes: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

export function emptyState(): KernelState {
  return { nodes: new Map() };
}

export function stateField(state: KernelState, path: string, key: string): number | undefined {
  return state.nodes.get(path)?.get(key);
}

export function stateNode(state: KernelState, path: string): ReadonlyMap<string, number> | undefined {
  return state.nodes.get(path);
}

export function statePaths(state: KernelState): readonly string[] {
  return [...state.nodes.keys()];
}

/** Deterministic canonical rendering — mirrors State::canonical in fold.rs. */
export function canonicalState(state: KernelState): string {
  let out = "";
  for (const [path, fields] of [...state.nodes.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    out += `${path}\n`;
    for (const [key, value] of [...fields.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      out += `\t${key}=${value}\n`;
    }
  }
  return out;
}

export interface Version {
  readonly id: string;
  readonly label: string;
  readonly opName: string;
}

/** A named, reversible operation (the history journal entry). */
export interface Op {
  readonly id: string;
  readonly name: string;
  readonly eventCount: number;
}
