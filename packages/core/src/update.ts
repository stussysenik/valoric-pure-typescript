// The update function — a pure reducer over (Model, Msg) → [Model, Effect].
// This is the engine's brain and its single most-tested surface. It never
// mutates: it returns a fresh model plus an Effect describing the side
// effects. The Msg switch is exhaustive (the `never` guard), so a new
// message is a compile-everywhere event — no silent no-ops.

import type { Effect } from "effect";
import type { Model } from "./model.js";
import type { Msg } from "./msg.js";
import { none, afterMutation, type Runtime } from "./effects.js";

export interface UpdateResult {
  readonly model: Model;
  // The error channel is `Error | never` — persist can fail (Error), pure
  // branches are `never`. One clean union return type for the reducer.
  readonly effect: Effect.Effect<void, Error, Runtime>;
}

export function update(model: Model, message: Msg): UpdateResult {
  switch (message.type) {
    case "SetPrompt":
      return { model: { ...model, prompt: message.text }, effect: none };

    case "ClearPrompt":
      return { model: { ...model, prompt: "" }, effect: none };

    case "ToggleTheme":
      return { model: { ...model, themeMode: model.themeMode === "dark" ? "light" : "dark" }, effect: none };

    case "SetView":
      return { model: { ...model, view: message.view }, effect: none };

    case "SelectPath":
      return { model: { ...model, selectedPath: message.path }, effect: none };

    case "Propose": {
      // Materialize the prompt as a document set, then clear the input.
      const prompt = model.prompt.trim();
      if (!prompt) return { model, effect: none };
      const kernel = model.kernel.append({
        t: 0,
        writer: "human",
        kind: "set",
        path: "doc/title",
        fields: { text: hashToI64(prompt) },
      });
      const next: Model = { ...model, kernel, prompt: "", document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "DocumentSet": {
      const kernel = model.kernel.append({
        t: 0,
        writer: message.writer,
        kind: "set",
        path: message.path,
        fields: { [message.field]: message.value },
      });
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "DocumentRemove": {
      const kernel = message.field
        ? model.kernel.append({ t: 0, writer: "human", kind: "remove", path: message.path, fields: { [message.field]: null } })
        : model.kernel.append({ t: 0, writer: "human", kind: "remove", path: message.path, fields: {} });
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "Undo": {
      const { kernel, undone } = model.kernel.undo();
      if (!undone) return { model, effect: none };
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "Redo": {
      const { kernel, redone } = model.kernel.redo();
      if (!redone) return { model, effect: none };
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "Commit": {
      const kernel = model.kernel.commit(message.name, {
        id: `${model.kernel.events.length}:${message.name}`,
        name: message.name,
        eventCount: 1,
      });
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "PipelineAdvance":
      // Pipeline progression is owned by the xstate machine in the engine;
      // this msg is a hook the shell uses to drive it. No local state change.
      return { model, effect: none };

    case "Tick":
      return { model: { ...model, readout: `${model.kernel.evalAt("doc/title", message.clock) ?? 0}` }, effect: none };

    case "KernelEvent": {
      const kernel = model.kernel.append({ t: 0, writer: "human", kind: message.kind, path: message.path, fields: message.fields });
      const next: Model = { ...model, kernel, document: kernel.fold() };
      return { model: next, effect: afterMutation(next) };
    }

    case "NoOp":
      return { model, effect: none };

    default: {
      // Exhaustiveness guard: if a Msg variant isn't handled, this is a
      // compile error, not a runtime silent-no-op. assertNever throws only
      // on the unreachable path; the return keeps the type checker happy.
      return assertNever(message);
    }
  }
}

/** Throws on the unreachable path; the return type is `never`. */
function assertNever(x: never): never {
  throw new Error(`unhandled Msg variant: ${JSON.stringify(x)}`);
}

/** Deterministic string → i64 fold for prompt materialization. */
function hashToI64(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >> 0;
}
