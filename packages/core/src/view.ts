// The view layer — a pure function Model → ViewTree. It returns DATA, not
// DOM nodes: the engine stays shell-agnostic (browser, Tauri webview, SSR,
// test harness all consume the same tree). The shell's renderer turns the
// tree into pixels. This is UI = f(model) made literal — the view never reads
// the kernel, never mutates, never imports a framework.

import type { Model } from "./model.js";
import type { KernelState } from "@valoric/kernel";
import { canonicalState } from "@valoric/kernel";

/** A view tree is a plain-data IR: nodes, text, or holes for dynamic content. */
export type ViewTree =
  | { readonly kind: "node"; readonly tag: string; readonly attrs: Readonly<Record<string, string>>; readonly children: readonly ViewTree[] }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "hole"; readonly name: string };

export function view(model: Model): ViewTree {
  const shell: ViewTree = {
    kind: "node",
    tag: "div",
    attrs: { "data-view": model.view, "data-theme": model.themeMode, "data-backend": model.kernelBackend },
    children: [
      { kind: "node", tag: "header", attrs: { "data-region": "topbar" }, children: topbar(model) },
      { kind: "node", tag: "main", attrs: { "data-region": "canvas" }, children: canvas(model) },
      { kind: "node", tag: "footer", attrs: { "data-region": "status" }, children: statusbar(model) },
    ],
  };
  return shell;
}

/** Throws on the unreachable path; the return type is `never`. */
function assertViewNever(x: never): never {
  throw new Error(`unhandled ViewName variant: ${JSON.stringify(x)}`);
}

function topbar(model: Model): readonly ViewTree[] {
  return [
    { kind: "text", value: "valoric" },
    { kind: "node", tag: "nav", attrs: { "data-region": "doorways" }, children: viewTabs(model.view) },
    { kind: "node", tag: "button", attrs: { "data-action": "toggle-theme" }, children: [{ kind: "text", value: model.themeMode === "dark" ? "light" : "dark" }] },
  ];
}

function viewTabs(active: Model["view"]): readonly ViewTree[] {
  const tabs: ReadonlyArray<{ id: Model["view"]; label: string }> = [
    { id: "launch", label: "Launch" },
    { id: "checkpoint", label: "Checkpoint" },
    { id: "workspace", label: "Workspace" },
  ];
  return tabs.map((t) => ({
    kind: "node",
    tag: "button",
    attrs: { "data-view-tab": t.id, "data-active": String(t.id === active) },
    children: [{ kind: "text", value: t.label }],
  }));
}

function canvas(model: Model): readonly ViewTree[] {
  switch (model.view) {
    case "launch":
      return launchView(model);
    case "checkpoint":
      return checkpointView(model);
    case "workspace":
      return workspaceView(model);
    default: {
      // Exhaustiveness guard for the view switch.
      return assertViewNever(model.view);
    }
  }
}

function launchView(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "h1", attrs: {}, children: [{ kind: "text", value: "Two Doorways" }] },
    { kind: "node", tag: "form", attrs: { "data-region": "prompt" }, children: [
      { kind: "node", tag: "input", attrs: { "data-bind": "prompt", value: model.prompt, placeholder: "Describe what you want to make…" }, children: [] },
      { kind: "node", tag: "button", attrs: { "data-action": "propose" }, children: [{ kind: "text", value: "Propose" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "clear-prompt" }, children: [{ kind: "text", value: "Clear" }] },
    ] },
    ...readout(model),
  ];
}

function checkpointView(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "h1", attrs: {}, children: [{ kind: "text", value: "Checkpoint" }] },
    { kind: "node", tag: "dl", attrs: { "data-region": "versions" }, children: versionList(model) },
  ];
}

function workspaceView(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "h1", attrs: {}, children: [{ kind: "text", value: "Workspace" }] },
    { kind: "node", tag: "ul", attrs: { "data-region": "paths" }, children: pathList(model.document) },
    { kind: "node", tag: "pre", attrs: { "data-region": "document" }, children: [{ kind: "text", value: canonicalState(model.document) }] },
  ];
}

function readout(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "pre", attrs: { "data-region": "readout" }, children: [{ kind: "text", value: model.readout || "(empty)" }] },
  ];
}

function versionList(model: Model): readonly ViewTree[] {
  const b = model.kernel.branch;
  if (b.length === 0) return [{ kind: "text", value: "(no commits)" }];
  return b.map((v) => ({ kind: "node", tag: "div", attrs: { "data-version": v.id }, children: [{ kind: "text", value: `${v.label} — ${v.opName}` }] }));
}

function pathList(state: KernelState): readonly ViewTree[] {
  const paths = [...state.nodes.keys()];
  if (paths.length === 0) return [{ kind: "text", value: "(no paths)" }];
  return paths.map((p) => ({ kind: "node", tag: "li", attrs: { "data-path": p }, children: [{ kind: "text", value: p }] }));
}

function statusbar(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "span", attrs: { "data-region": "clock" }, children: [{ kind: "text", value: `events: ${model.kernel.events.length}` }] },
    { kind: "node", tag: "button", attrs: { "data-action": "undo", disabled: String(!model.kernel.canUndo) }, children: [{ kind: "text", value: "Undo" }] },
    { kind: "node", tag: "button", attrs: { "data-action": "redo", disabled: String(!model.kernel.canRedo) }, children: [{ kind: "text", value: "Redo" }] },
    { kind: "node", tag: "span", attrs: { "data-region": "backend" }, children: [{ kind: "text", value: model.kernelBackend }] },
  ];
}
