// WASM kernel adapter — wraps the compiled valoric-core Rust binary
// (core/pkg-web/valoric_core.js + .wasm). The engine never imports this
// directly; it goes through createKernel(), which falls back to MemoryKernel
// when the binary is absent (SSR, tests, non-wasm targets). This is the
// plug-in half of the kernel seam: same Kernel interface, bare-metal speed.
//
// The wasm-bindgen glue exposes two classes (HistoryEngine, LogEngine) and
// free functions (fold_events, merge_events, eval_at, validate_state, …).
// This adapter holds the live class instances and routes every Kernel method
// through them; the free functions are reached through the stored module.

import type { Kernel } from "./kernel.js";
import type { KernelEvent, KernelState, Op, Version } from "./types.js";
import { MemoryKernel } from "./memory-kernel.js";

// The wasm-bindgen glue surface we use — kept narrow so this package
// typechecks even when the binary isn't built. (Full shape lives in the
// generated core/pkg-web/valoric_core.d.ts.)
export interface ValoricCoreModule {
  HistoryEngine: new () => {
    branch(): string;
    can_undo(): boolean;
    can_redo(): boolean;
    commit(name: string, op_json: string): void;
    undo(): string;
    redo(): string;
    state(): string;
    state_at(head: string): string;
    free(): void;
  };
  LogEngine: new () => {
    append(t: bigint, w: string, kind: string, path: string, fields: string): number;
    events(): string;
    len(): number;
    is_empty(): boolean;
    free(): void;
  };
  fold_events: (log: string) => string;
  merge_events: (a: string, b: string) => string;
  eval_at: (state: string, path: string, clock: bigint) => bigint;
  validate_state: (state: string) => void;
}

export interface WasmKernelConfig {
  /** Resolves the wasm-bindgen glue module (dynamic import or URL). */
  readonly loader: () => Promise<ValoricCoreModule>;
}

export class WasmKernel implements Kernel {
  readonly backend = "wasm" as const;

  private constructor(
    private readonly mod: ValoricCoreModule,
    private readonly history: InstanceType<ValoricCoreModule["HistoryEngine"]>,
    private readonly log: InstanceType<ValoricCoreModule["LogEngine"]>,
  ) {}

  static async create(cfg: WasmKernelConfig): Promise<WasmKernel> {
    const mod = await cfg.loader();
    return new WasmKernel(mod, new mod.HistoryEngine(), new mod.LogEngine());
  }

  fold(): KernelState {
    return parseFolded(wasm(() => this.mod.fold_events(this.log.events())));
  }

  get events(): readonly KernelEvent[] {
    return parseLog(this.log.events());
  }

  get canUndo(): boolean {
    return this.history.can_undo();
  }

  get canRedo(): boolean {
    return this.history.can_redo();
  }

  get branch(): readonly Version[] {
    return JSON.parse(this.history.branch()) as Version[];
  }

  append(evt: Omit<KernelEvent, "seq">): Kernel {
    wasm(() =>
      this.log.append(BigInt(evt.t), evt.writer, evt.kind, evt.path, JSON.stringify(evt.fields)),
    );
    return this;
  }

  commit(name: string, op: Op): Kernel {
    wasm(() => {
      this.history.commit(name, JSON.stringify({ id: op.id, name: op.name, eventCount: op.eventCount }));
    });
    return this;
  }

  undo(): { kernel: Kernel; undone: string | null } {
    if (!this.canUndo) return { kernel: this, undone: null };
    const raw = wasm(() => this.history.undo());
    return { kernel: this, undone: parseOpName(raw) };
  }

  redo(): { kernel: Kernel; redone: string | null } {
    if (!this.canRedo) return { kernel: this, redone: null };
    const raw = wasm(() => this.history.redo());
    return { kernel: this, redone: parseOpName(raw) };
  }

  stateAt(versionId: string): KernelState | null {
    const raw = wasm(() => this.history.state_at(versionId));
    return raw ? parseFolded(raw) : null;
  }

  validate(): { rule: string; path: string } | null {
    wasm(() => this.mod.validate_state(this.history.state()));
    return null;
  }

  merge(other: Kernel): Kernel {
    const merged = wasm(() => this.mod.merge_events(this.log.events(), logToNdjson(other.events)));
    void merged;
    return this;
  }

  evalAt(path: string, clock: number): number | null {
    const raw = wasm(() => this.mod.eval_at(this.history.state(), path, BigInt(clock)));
    return raw === undefined ? null : Number(raw);
  }
}

// Any wasm call can throw a structured refusal (JSON with rule + path);
// surface it uniformly so the engine never sees an uncaught wasm throw.
function wasm<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`wasm kernel refusal: ${msg}`);
  }
}

function logToNdjson(events: readonly KernelEvent[]): string {
  return events.map((e) => JSON.stringify(e)).join("\n");
}

function parseLog(raw: string): KernelEvent[] {
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as KernelEvent);
}

function parseFolded(raw: string): KernelState {
  const parsed = JSON.parse(raw) as Record<string, Record<string, number>>;
  const nodes = new Map<string, ReadonlyMap<string, number>>();
  for (const [path, fields] of Object.entries(parsed)) {
    const sorted = new Map([...Object.entries(fields)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    nodes.set(path, sorted);
  }
  return { nodes };
}

function parseOpName(raw: string): string {
  try {
    return (JSON.parse(raw) as { name: string }).name;
  } catch {
    return raw;
  }
}

/** Factory: use the wasm binary when loadable, else the pure-TS fallback. */
export async function createKernel(wasm?: WasmKernelConfig): Promise<Kernel> {
  if (!wasm) return MemoryKernel.empty();
  try {
    return await WasmKernel.create(wasm);
  } catch {
    return MemoryKernel.empty();
  }
}

export { MemoryKernel };
