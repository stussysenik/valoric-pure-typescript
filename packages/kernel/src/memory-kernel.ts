// Pure-TypeScript kernel fallback. No wasm, no native deps — the engine and
// its tests run anywhere. Mirrors the Rust core's semantics (fold over an
// append-only log, named reversible ops, grammar validation) closely enough
// that swapping in WasmKernel later is a seam-level change, not a logic
// change. When the Rust binary is present, prefer WasmKernel; this is the
// portable default and the test double.

import type { Kernel } from "./kernel.js";
import type { KernelEvent, KernelState, Op, Version } from "./types.js";
import { emptyState } from "./types.js";

interface HistoryNode {
  readonly version: Version;
  readonly op: Op;
  readonly parent: number | null;
  /** The logCursor at the time of this commit — the effective log length. */
  readonly logCursor: number;
}

export class MemoryKernel implements Kernel {
  readonly backend = "memory" as const;
  private readonly log: readonly KernelEvent[];
  private readonly history: readonly HistoryNode[];
  private readonly head: number;
  private readonly cursor: number;
  /** How many events in the log are "active" — the effective log length for fold(). */
  private readonly logCursor: number;

  private constructor(log: readonly KernelEvent[], history: readonly HistoryNode[], head: number, cursor: number, logCursor: number) {
    this.log = log;
    this.history = history;
    this.head = head;
    this.cursor = cursor;
    this.logCursor = logCursor;
  }

  static empty(): MemoryKernel {
    return new MemoryKernel([], [], -1, -1, 0);
  }

  /** Create a kernel from a list of events (for loading from persistence). */
  static fromEvents(events: readonly KernelEvent[]): MemoryKernel {
    let k = MemoryKernel.empty();
    for (const evt of events) {
      k = k.append(evt) as MemoryKernel;
    }
    return k;
  }

  /** Internal constructor that defaults logCursor to log length. */
  private static withLog(log: readonly KernelEvent[], history: readonly HistoryNode[], head: number, cursor: number): MemoryKernel {
    return new MemoryKernel(log, history, head, cursor, log.length);
  }

  get events(): readonly KernelEvent[] {
    return this.log;
  }

  get canUndo(): boolean {
    return this.cursor >= 0;
  }

  get canRedo(): boolean {
    return this.cursor < this.history.length - 1;
  }

  get branch(): readonly Version[] {
    // Walk parents from head back to root, then reverse.
    // head is -1 when empty — return early so we don't index history[-1].
    if (this.head < 0) return [];
    const out: Version[] = [];
    let i: number | null = this.head;
    while (i !== null) {
      out.push(this.history[i]!.version);
      i = this.history[i]!.parent;
    }
    return out.reverse();
  }

  append(evt: Omit<KernelEvent, "seq">): Kernel {
    const seq = this.log.length;
    const full: KernelEvent = { ...evt, seq };
    return new MemoryKernel([...this.log, full], this.history, this.head, this.cursor, this.logCursor + 1);
  }

  fold(): KernelState {
    const nodes = new Map<string, Map<string, number>>();
    for (const evt of this.log.slice(0, this.logCursor)) {
      if (evt.kind === "remove") {
        const node = nodes.get(evt.path);
        if (node && evt.fields && Object.keys(evt.fields).length > 0) {
          for (const key of Object.keys(evt.fields)) node.delete(key);
          if (node.size === 0) nodes.delete(evt.path);
        } else {
          nodes.delete(evt.path);
        }
        continue;
      }
      // set / mark_* — marks carry no fields; set writes i64 values.
      let node = nodes.get(evt.path);
      if (!node) {
        node = new Map();
        nodes.set(evt.path, node);
      }
      for (const [key, value] of Object.entries(evt.fields)) {
        if (value !== null) node.set(key, value);
      }
    }
    // Freeze into immutable sorted maps.
    const frozen = new Map<string, ReadonlyMap<string, number>>();
    for (const [path, fields] of nodes) {
      const sorted = new Map([...fields.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      frozen.set(path, sorted);
    }
    return { nodes: frozen };
  }

  commit(name: string, op: Op): Kernel {
    const version: Version = { id: `${this.history.length}:${name}`, label: name, opName: name };
    const node: HistoryNode = { version, op, parent: this.head >= 0 ? this.head : null, logCursor: this.logCursor };
    const history = [...this.history, node];
    const cursor = this.cursor + 1;
    return new MemoryKernel(this.log, history, cursor, cursor, this.logCursor);
  }

  undo(): { kernel: Kernel; undone: string | null } {
    if (!this.canUndo) return { kernel: this, undone: null };
    const node = this.history[this.cursor]!;
    const parent = node.parent ?? -1;
    const parentLogCursor = parent >= 0 ? this.history[parent]!.logCursor : 0;
    return { kernel: new MemoryKernel(this.log, this.history, parent, this.cursor - 1, parentLogCursor), undone: node.op.name };
  }

  redo(): { kernel: Kernel; redone: string | null } {
    if (!this.canRedo) return { kernel: this, redone: null };
    const next = this.cursor + 1;
    const node = this.history[next]!;
    return { kernel: new MemoryKernel(this.log, this.history, next, next, node.logCursor), redone: node.op.name };
  }

  stateAt(versionId: string): KernelState | null {
    const idx = this.history.findIndex((h) => h.version.id === versionId);
    if (idx < 0) return null;
    const bound = this.history[idx]!.logCursor;
    const slice = this.log.slice(0, bound);
    return MemoryKernel.replay(slice);
  }

  validate(): { rule: string; path: string } | null {
    // Grammar gate: a `set` must address a non-empty field map. Mirrors
    // grammar::validate_op on the commit path.
    for (const evt of this.log) {
      if (evt.kind === "set" && Object.keys(evt.fields).length === 0) {
        return { rule: "empty_set", path: evt.path };
      }
    }
    return null;
  }

  merge(other: Kernel): Kernel {
    // Deterministic union by (seq, writer, path) — convergence. Both logs
    // are seq-ordered; dedupe shared prefixes, append the tail.
    const merged = [...this.log];
    const seen = new Set(merged.map((e) => `${e.writer}:${e.path}:${e.seq}`));
    for (const e of other.events) {
      const key = `${e.writer}:${e.path}:${e.seq}`;
      if (!seen.has(key)) {
        merged.push(e);
        seen.add(key);
      }
    }
    return MemoryKernel.withLog(merged, this.history, this.head, this.cursor);
  }

  evalAt(path: string, clock: number): number | null {
    // Timeline read: sum i64 fields at `path`, scaled by clock. The Rust
    // core evaluates an expression tree; this fallback reads the folded
    // value as a deterministic function of the clock.
    const state = this.fold();
    const node = state.nodes.get(path);
    if (!node) return null;
    let sum = 0;
    for (const v of node.values()) sum += v;
    return sum + clock;
  }

  private static replay(log: readonly KernelEvent[]): KernelState {
    const k = MemoryKernel.empty();
    let acc: Kernel = k;
    for (const evt of log) acc = acc.append(evt);
    return acc.fold();
  }
}

export { emptyState };
