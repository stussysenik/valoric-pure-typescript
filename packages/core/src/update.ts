// The update function — a pure reducer over (Model, Msg) → [Model, Effect].
// This is the engine's brain and its single most-tested surface. It never
// mutates: it returns a fresh model plus an Effect describing the side
// effects. The Msg switch is exhaustive (the `never` guard), so a new
// message is a compile-everywhere event — no silent no-ops.

import type { Effect } from "effect";
import type { Model } from "./model.js";
import type { Msg } from "./msg.js";
import { none, afterMutation, generateUI, type Runtime } from "./effects.js";

export interface UpdateResult {
  readonly model: Model;
  // The error channel is `Error | never` — persist can fail (Error), pure
  // branches are `never`. One clean union return type for the reducer.
  readonly effect: Effect.Effect<void, Error, Runtime>;
}

let chatIdCounter = 0;
function chatId(): string {
  return `msg-${Date.now()}-${chatIdCounter++}`;
}

export function update(model: Model, message: Msg): UpdateResult {
  switch (message.type) {
    case "SetPrompt":
      return { model: { ...model, prompt: message.text }, effect: none };

    case "ClearPrompt":
      return { model: { ...model, prompt: "" }, effect: none };

    case "ToggleTheme":
      return { model: { ...model, themeMode: model.themeMode === "dark" ? "light" : "dark" }, effect: none };

    case "SetSection":
      return { model: { ...model, section: message.section }, effect: none };

    case "SelectPath":
      return { model: { ...model, selectedPath: message.path }, effect: none };

    case "ToggleSidebar":
      return { model: { ...model, sidebarCollapsed: !model.sidebarCollapsed }, effect: none };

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

    case "ChatSend": {
      const text = model.prompt.trim();
      if (!text) return { model, effect: none };
      const userMsg: { id: string; role: "user"; content: string; timestamp: number } = {
        id: chatId(),
        role: "user",
        content: text,
        timestamp: Date.now(),
      };
      const next: Model = {
        ...model,
        chatMessages: [...model.chatMessages, userMsg],
        prompt: "",
        chatStreaming: true,
      };
      return { model: next, effect: generateUI(text) };
    }

    case "ChatReceive": {
      const aiMsg: { id: string; role: "assistant"; content: string; timestamp: number } = {
        id: chatId(),
        role: "assistant",
        content: message.content,
        timestamp: Date.now(),
      };
      const next: Model = {
        ...model,
        chatMessages: [...model.chatMessages, aiMsg],
        chatStreaming: false,
      };
      return { model: next, effect: none };
    }

    case "ChatClear":
      return { model: { ...model, chatMessages: [] }, effect: none };

    case "GenSetMode":
      return { model: { ...model, genMode: message.mode }, effect: none };

    case "GenSetScope":
      return { model: { ...model, genScope: message.scope }, effect: none };

    case "GenSetLength":
      return { model: { ...model, genLength: message.length }, effect: none };

    case "GenStageComplete": {
      const idx = model.genStages.findIndex((s) => s.id === message.stage);
      if (idx < 0) return { model, effect: none };
      const stages = model.genStages.map((s, i) => {
        if (i < idx) return { ...s, status: "complete" as const };
        if (i === idx) return { ...s, status: "complete" as const };
        if (i === idx + 1) return { ...s, status: "active" as const };
        return s;
      });
      return { model: { ...model, genStages: stages }, effect: none };
    }

    case "GenFinish":
      return {
        model: {
          ...model,
          genActive: false,
          genOutput: message.output,
          genStages: model.genStages.map((s) => ({ ...s, status: "complete" as const })),
        },
        effect: none,
      };

    case "GenReset":
      return {
        model: {
          ...model,
          genActive: false,
          genOutput: "",
          genStages: model.genStages.map((s) => ({ ...s, status: "pending" as const })),
          genError: null,
        },
        effect: none,
      };

    case "SetGenPrompt":
      return { model: { ...model, genPrompt: message.text }, effect: none };

    case "GenStart": {
      const prompt = model.genPrompt.trim();
      if (!prompt) return { model, effect: none };
      const next: Model = {
        ...model,
        genActive: true,
        genOutput: "",
        genError: null,
        genStages: model.genStages.map((s, i) => ({ ...s, status: i === 0 ? "active" : "pending" })),
      };
      return { model: next, effect: generateUI(prompt) };
    }

    case "GenIRReady": {
      const result = message.result;
      // Apply the IR's kernel events to the document so the canvas renders the generated UI.
      let kernel = model.kernel;
      for (const evt of result.events) {
        kernel = kernel.append(evt);
      }
      // If generation was triggered from chat, add an assistant confirmation
      // and auto-switch to workspace so the user sees the preview immediately.
      const fromChat = model.chatStreaming;
      const next: Model = {
        ...model,
        genActive: false,
        genOutput: `Generated ${result.metadata.nodeCount} nodes (${result.metadata.kinds.join(", ")})`,
        genStages: model.genStages.map((s) => ({ ...s, status: "complete" as const })),
        irDoc: result.ir,
        irTargets: result.targets,
        irMetadata: result.metadata,
        irRawJson: JSON.stringify(result.ir, null, 2),
        kernel,
        document: kernel.fold(),
        genError: null,
        chatStreaming: false,
        chatMessages: fromChat
          ? [...model.chatMessages, { id: chatId(), role: "assistant" as const, content: "Generated! Viewing in workspace.", timestamp: Date.now() }]
          : model.chatMessages,
        section: fromChat ? "workspace" as const : model.section,
      };
      return { model: next, effect: afterMutation(next) };
    }

    case "GenError":
      return {
        model: {
          ...model,
          genActive: false,
          genError: message.error,
          genStages: model.genStages.map((s) => ({ ...s, status: "pending" as const })),
        },
        effect: none,
      };

    case "DiffLoad":
      return { model: { ...model, diffOriginal: message.original, diffModified: message.modified, diffApplied: false }, effect: none };

    case "DiffApply": {
      const kernel = model.kernel.append({
        t: 0,
        writer: "golem",
        kind: "set",
        path: "doc/modified",
        fields: { text: hashToI64(model.diffModified) },
      });
      const next: Model = { ...model, kernel, document: kernel.fold(), diffApplied: true };
      return { model: next, effect: afterMutation(next) };
    }

    case "DiffReject":
      return { model: { ...model, diffModified: "", diffOriginal: "", diffApplied: false }, effect: none };

    case "ElementRemove": {
      const prefix = `node/${message.id}/`;
      let kernel = model.kernel;
      for (const path of model.document.nodes.keys()) {
        if (path.startsWith(prefix)) {
          kernel = kernel.append({ t: 0, writer: "human", kind: "remove", path, fields: {} });
        }
      }
      const next: Model = { ...model, kernel, document: kernel.fold(), selectedPath: null };
      return { model: next, effect: afterMutation(next) };
    }

    case "ExportSelect":
      return { model: { ...model, exportTarget: message.target }, effect: none };

    case "HistoryFilter":
      return { model: { ...model, historyFilter: message.filter }, effect: none };

    case "HistorySelect":
      return { model: { ...model, historySelected: message.id }, effect: none };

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
