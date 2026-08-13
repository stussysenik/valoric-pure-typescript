// The Model — all engine state in one immutable record. The engine is UI =
// f(model): the view is a pure function of this, every side effect is an
// Effect the runtime executes. No DOM, no framework types live here, so the
// engine runs in a browser shell, a Tauri webview, a test harness, or SSR.

import type { KernelState } from "@valoric/kernel";
import type { ThemeMode } from "@valoric/tokens";

export type ViewName = "launch" | "checkpoint" | "workspace";

/** The generative pipeline phases (Doorway 1, System A's left rail). */
export type PipelineStage =
  | "idle"
  | "ingest"
  | "editorial"
  | "graphics"
  | "audio"
  | "review"
  | "playout"
  | "archive"
  | "rights"
  | "qc";

export interface Model {
  readonly kernel: import("@valoric/kernel").Kernel;
  readonly themeMode: ThemeMode;
  readonly view: ViewName;
  /** Live document the canvas renders — a read of the kernel. */
  readonly document: KernelState;
  /** Prompt input bound to the active doorway. */
  readonly prompt: string;
  /** Path selected in the inspector, or null. */
  readonly selectedPath: string | null;
  /** The folded document's canonical text — the devtools readout. */
  readonly readout: string;
  /** Whether the wasm kernel resolved (vs pure-TS fallback). */
  readonly kernelBackend: "memory" | "wasm";
}

export function initModel(kernel: import("@valoric/kernel").Kernel): Model {
  return {
    kernel,
    themeMode: "dark",
    view: "launch",
    document: kernel.fold(),
    prompt: "",
    selectedPath: null,
    readout: "",
    kernelBackend: kernel.backend,
  };
}
