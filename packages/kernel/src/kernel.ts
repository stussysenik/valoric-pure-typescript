// THE seam. The whole engine talks to the document through this interface —
// never to wasm, never to a concrete store. Swap the backend (WASM Rust
// core, in-memory, networked, CRDT) without touching the engine. This is
// Escape Hatch 2/3 made structural: the kernel is a port, adapters are the
// plug-ins. See ../README.md §Architecture.

import type { KernelEvent, KernelState, Op, Version } from "./types.js";

export interface FoldResult {
  readonly state: KernelState;
  readonly byPath: ReadonlyMap<string, number>;
}

export interface KernelFactory {
  empty(): Kernel;
  fromEvents(events: readonly KernelEvent[]): Kernel;
}

/**
 * The document kernel port. Every method is pure or returns a fresh kernel
 * (the kernel itself is treated as immutable data — `commit` returns a new
 * kernel, not a mutated one). Implementations:
 *   - MemoryKernel   — pure TS fallback, no wasm, tests & SSR
 *   - WasmKernel     — wraps the compiled valoric-core Rust binary
 */
export interface Kernel {
  readonly backend: "memory" | "wasm";

  /** Append one event, yielding a fresh kernel. The log is append-only. */
  append(evt: Omit<KernelEvent, "seq" | "id">): Kernel;

  /** Append-only event log, oldest first. */
  readonly events: readonly KernelEvent[];

  /** Fold the log to the current document state (a pure read). */
  fold(): KernelState;

  /** Commit a named, reversible op — pushes onto the history journal. */
  commit(name: string, op: Op): Kernel;

  /** Undo the most recent commit, returning the inverse op's name (or null). */
  undo(): { kernel: Kernel; undone: string | null };

  /** Redo the most recently undone commit (or null). */
  redo(): { kernel: Kernel; redone: string | null };

  readonly canUndo: boolean;
  readonly canRedo: boolean;

  /** The active branch, oldest first — [versionId, label, opName]. */
  readonly branch: readonly Version[];

  /** Folded state at a given version, without moving the head. */
  stateAt(versionId: string): KernelState | null;

  /** Grammar-check the current state. Returns the refusal rule, or null. */
  validate(): { rule: string; path: string } | null;

  /** Deterministic merge of two kernels' logs (convergence). */
  merge(other: Kernel): Kernel;

  /** Evaluate the expression at `path` on the current clock (timeline read). */
  evalAt(path: string, clock: number): number | null;
}
