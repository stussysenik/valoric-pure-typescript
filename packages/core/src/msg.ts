// The Msg union — every intent the surface can dispatch. A discriminated
// union, so the update switch is exhaustive: adding a message forces every
// handler to deal with it (no silent no-ops). This is the engine's API
// surface; the UI shell never calls update internals, only dispatches Msgs.

import type { EventKind, Writer } from "@valoric/kernel";
import type { GenerationLength, GenerationMode, GenerationScope, SectionName } from "./model.js";
import type { GenerationResult } from "./generate.js";

export type Msg =
  | { readonly type: "SetPrompt"; readonly text: string }
  | { readonly type: "Propose" }
  | { readonly type: "ClearPrompt" }
  | { readonly type: "SetSection"; readonly section: SectionName }
  | { readonly type: "ToggleTheme" }
  | { readonly type: "SelectPath"; readonly path: string | null }
  | { readonly type: "DocumentSet"; readonly path: string; readonly field: string; readonly value: number; readonly writer: Writer }
  | { readonly type: "DocumentRemove"; readonly path: string; readonly field: string | null }
  | { readonly type: "Undo" }
  | { readonly type: "Redo" }
  | { readonly type: "Commit"; readonly name: string }
  | { readonly type: "Tick"; readonly clock: number }
  | { readonly type: "PipelineAdvance" }
  | { readonly type: "NoOp" }
  | { readonly type: "KernelEvent"; readonly kind: EventKind; readonly path: string; readonly fields: Record<string, number | null> }
  | { readonly type: "ToggleSidebar" }
  | { readonly type: "ChatSend" }
  | { readonly type: "ChatClear" }
  | { readonly type: "ChatReceive"; readonly content: string }
  | { readonly type: "GenSetMode"; readonly mode: GenerationMode }
  | { readonly type: "GenSetScope"; readonly scope: GenerationScope }
  | { readonly type: "GenSetLength"; readonly length: GenerationLength }
  | { readonly type: "GenStart" }
  | { readonly type: "GenStageComplete"; readonly stage: string }
  | { readonly type: "GenFinish"; readonly output: string }
  | { readonly type: "GenReset" }
  | { readonly type: "DiffLoad"; readonly original: string; readonly modified: string }
  | { readonly type: "DiffApply" }
  | { readonly type: "DiffReject" }
  | { readonly type: "HistoryFilter"; readonly filter: string }
  | { readonly type: "HistorySelect"; readonly id: string | null }
  | { readonly type: "ElementRemove"; readonly id: string }
  | { readonly type: "ExportSelect"; readonly target: import("./compile.js").TargetId }
  | { readonly type: "SetGenPrompt"; readonly text: string }
  | { readonly type: "GenIRReady"; readonly result: GenerationResult }
  | { readonly type: "GenError"; readonly error: string };

export function msg(type: Msg["type"], rest?: Omit<Msg, "type">): Msg {
  return { type, ...rest } as Msg;
}
