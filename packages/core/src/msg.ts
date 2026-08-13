// The Msg union — every intent the surface can dispatch. A discriminated
// union, so the update switch is exhaustive: adding a message forces every
// handler to deal with it (no silent no-ops). This is the engine's API
// surface; the UI shell never calls update internals, only dispatches Msgs.

import type { EventKind, Writer } from "@valoric/kernel";

export type Msg =
  | { readonly type: "SetPrompt"; readonly text: string }
  | { readonly type: "Propose" }
  | { readonly type: "ClearPrompt" }
  | { readonly type: "SetView"; readonly view: import("./model.js").ViewName }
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
  | { readonly type: "KernelEvent"; readonly kind: EventKind; readonly path: string; readonly fields: Record<string, number | null> };

export function msg(type: Msg["type"], rest?: Omit<Msg, "type">): Msg {
  return { type, ...rest } as Msg;
}
