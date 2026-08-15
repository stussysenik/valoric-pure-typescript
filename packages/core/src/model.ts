// The Model — all engine state in one immutable record. The engine is UI =
// f(model): the view is a pure function of this, every side effect is an
// Effect the runtime executes. No DOM, no framework types live here, so the
// engine runs in a browser shell, a Tauri webview, a test harness, or SSR.

import type { KernelState } from "@valoric/kernel";
import type { ThemeMode } from "@valoric/tokens";
import type { IRDocument, IRMetadata } from "./ir.js";
import type { IRCompiledOutput } from "./compile-ir.js";

export type SectionName = "workspace" | "chat" | "generate" | "diff" | "history" | "export";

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

export type ChatRole = "user" | "assistant" | "system";

export interface ChatMessage {
  readonly id: string;
  readonly role: ChatRole;
  readonly content: string;
  readonly timestamp: number;
}

export type GenerationMode = "greenfield" | "brownfield";
export type GenerationScope = "minimal" | "standard" | "comprehensive";
export type GenerationLength = "brief" | "standard" | "detailed";

export interface GenStage {
  readonly id: string;
  readonly label: string;
  readonly status: "pending" | "active" | "complete";
}

export interface HistoryEvent {
  readonly id: string;
  readonly seq: number;
  readonly writer: string;
  readonly kind: string;
  readonly path: string;
  readonly timestamp: number;
}

export interface Model {
  readonly kernel: import("@valoric/kernel").Kernel;
  readonly themeMode: ThemeMode;
  readonly section: SectionName;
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
  /** Sidebar collapsed state. */
  readonly sidebarCollapsed: boolean;
  /** Chat messages. */
  readonly chatMessages: readonly ChatMessage[];
  /** Whether the AI is currently streaming a response. */
  readonly chatStreaming: boolean;
  /** Generation mode: greenfield (new) or brownfield (existing). */
  readonly genMode: GenerationMode;
  /** Generation scope: minimal, standard, or comprehensive. */
  readonly genScope: GenerationScope;
  /** Generation length: brief, standard, or detailed. */
  readonly genLength: GenerationLength;
  /** Pipeline stages for the current generation. */
  readonly genStages: readonly GenStage[];
  /** Generated output text. */
  readonly genOutput: string;
  /** Whether a generation is currently running. */
  readonly genActive: boolean;
  /** Original code for brownfield diffing. */
  readonly diffOriginal: string;
  /** Modified code for brownfield diffing. */
  readonly diffModified: string;
  /** Whether the diff has been applied. */
  readonly diffApplied: boolean;
  /** Filter text for the history view. */
  readonly historyFilter: string;
  /** Selected history event id. */
  readonly historySelected: string | null;
  /** Active compilation target in the export view. */
  readonly exportTarget: import("./compile.js").TargetId;
  /** Prompt input bound to the Generate doorway. */
  readonly genPrompt: string;
  /** The generated IR document — the categorical kernel output. Null until a generation completes. */
  readonly irDoc: IRDocument | null;
  /** Compiled outputs for every target, derived from irDoc. */
  readonly irTargets: readonly IRCompiledOutput[];
  /** Metadata about the generated IR (node count, kinds, depth). */
  readonly irMetadata: IRMetadata | null;
  /** Raw JSON string of the generated IR — for the inspector/debug view. */
  readonly irRawJson: string;
  /** The last generation error, or null. */
  readonly genError: string | null;
}

export const DEFAULT_STAGES: readonly GenStage[] = [
  { id: "analyze", label: "Analyze", status: "pending" },
  { id: "plan", label: "Plan", status: "pending" },
  { id: "structure", label: "Structure", status: "pending" },
  { id: "content", label: "Content", status: "pending" },
  { id: "style", label: "Style", status: "pending" },
  { id: "review", label: "Review", status: "pending" },
];

export function initModel(kernel: import("@valoric/kernel").Kernel): Model {
  return {
    kernel,
    themeMode: "dark",
    section: "workspace",
    document: kernel.fold(),
    prompt: "",
    selectedPath: null,
    readout: "",
    kernelBackend: kernel.backend,
    sidebarCollapsed: false,
    chatMessages: [],
    chatStreaming: false,
    genMode: "greenfield",
    genScope: "standard",
    genLength: "standard",
    genStages: DEFAULT_STAGES,
    genOutput: "",
    genActive: false,
    diffOriginal: "",
    diffModified: "",
    diffApplied: false,
    historyFilter: "",
    historySelected: null,
    exportTarget: "typescript",
    genPrompt: "",
    irDoc: null,
    irTargets: [],
    irMetadata: null,
    irRawJson: "",
    genError: null,
  };
}
