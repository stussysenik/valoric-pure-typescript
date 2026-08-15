// The view layer — a pure function Model → ViewTree. It returns DATA, not
// DOM nodes: the engine stays shell-agnostic (browser, Tauri webview, SSR,
// test harness all consume the same tree). The shell's renderer turns the
// tree into pixels. This is UI = f(model) made literal — the view never reads
// the kernel, never mutates, never imports a framework.
//
// Styling is utility-first: every node carries a `class` attribute composed
// of Tachyons-inspired utility + component classes from styles.css. Inline
// styles are reserved for truly dynamic values (position, dimension).
// This keeps the view declarative, the design system consistent, and the
// CSS the single source of visual truth.

import type { Model } from "./model.js";
import { interpretAsVisual } from "./visual.js";
import { compileAll, TARGETS, type TargetId } from "./compile.js";
import type { IRCompiledOutput } from "./compile-ir.js";
import { irToViewTree } from "./ir-view.js";

/** A view tree is a plain-data IR: nodes, text, or holes for dynamic content. */
export type ViewTree =
  | { readonly kind: "node"; readonly tag: string; readonly attrs: Record<string, string | undefined>; readonly children: readonly ViewTree[] }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "hole"; readonly name: string };

export function view(model: Model): ViewTree {
  return {
    kind: "node",
    tag: "div",
    attrs: { "data-section": model.section, "data-theme": model.themeMode, "data-backend": model.kernelBackend, class: "app-root" },
    children: [
      { kind: "node", tag: "header", attrs: { "data-region": "topbar", class: "topbar" }, children: topbar(model) },
      { kind: "node", tag: "div", attrs: { "data-region": "body", class: "app-body" }, children: body(model) },
      { kind: "node", tag: "footer", attrs: { "data-region": "status", class: "statusbar" }, children: statusbar(model) },
    ],
  };
}

function topbar(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "span", attrs: { class: "topbar-brand" }, children: [
      { kind: "node", tag: "span", attrs: { class: "lang-logo lang-logo-ts" }, children: [{ kind: "text", value: "V" }] },
      { kind: "text", value: "Valoric" },
    ] },
    { kind: "node", tag: "span", attrs: { class: "badge badge-accent fw-semibold", style: "letter-spacing:.02em" }, children: [{ kind: "text", value: model.section }] },
    { kind: "node", tag: "nav", attrs: { class: "topbar-nav" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "new-project", class: "btn btn-ghost btn-sm", title: "Start a new project" }, children: [{ kind: "text", value: "New Project" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "toggle-theme", class: "btn btn-ghost btn-sm", title: "Toggle theme" }, children: [{ kind: "text", value: model.themeMode === "dark" ? "Light" : "Dark" }] },
    ] },
  ];
}

function body(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "aside", attrs: { "data-region": "sidebar", class: `sidebar ${model.sidebarCollapsed ? "sidebar-collapsed" : "sidebar-expanded"}` }, children: sidebar(model) },
    { kind: "node", tag: "main", attrs: { "data-region": "canvas", class: "canvas" }, children: [
      { kind: "node", tag: "div", attrs: { class: "canvas-inner" }, children: canvas(model) },
    ] },
  ];
}

function sidebar(model: Model): readonly ViewTree[] {
  const items: ReadonlyArray<{ id: Model["section"]; label: string; icon: string }> = [
    { id: "workspace", label: "Workspace", icon: "▦" },
    { id: "chat", label: "Chat", icon: "💬" },
    { id: "generate", label: "Generate", icon: "⚡" },
    { id: "diff", label: "Diff", icon: "⇄" },
    { id: "history", label: "History", icon: "◷" },
    { id: "export", label: "Export", icon: "⤓" },
  ];
  return [
    { kind: "node", tag: "div", attrs: { "data-region": "sidebar-header", class: "sidebar-header" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "toggle-sidebar", class: "btn btn-ghost btn-icon", title: "Toggle sidebar" }, children: [{ kind: "text", value: model.sidebarCollapsed ? "»" : "«" }] },
      ...(model.sidebarCollapsed ? [] : [
        { kind: "node" as const, tag: "span", attrs: { class: "sidebar-section-label" }, children: [{ kind: "text" as const, value: "Sections" }] },
      ]),
    ] },
    ...items.map((item) => {
      const active = model.section === item.id;
      return {
        kind: "node" as const,
        tag: "button",
        attrs: {
          "data-action": "set-section",
          "data-section": item.id,
          class: `sidebar-item ${active ? "sidebar-item-active" : ""}`,
        },
        children: [
          { kind: "node" as const, tag: "span", attrs: { class: "sidebar-icon" }, children: [{ kind: "text" as const, value: item.icon }] },
          ...(model.sidebarCollapsed ? [] : [
            { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: item.label }] },
          ]),
        ],
      };
    }),
  ];
}

function canvas(model: Model): readonly ViewTree[] {
  switch (model.section) {
    case "workspace": return workspaceView(model);
    case "chat": return chatView(model);
    case "generate": return generateView(model);
    case "diff": return diffView(model);
    case "history": return historyView(model);
    case "export": return exportView(model);
    default: {
      const _exhaustive: never = model.section;
      throw new Error(`unhandled section: ${String(_exhaustive)}`);
    }
  }
}

function inspectNode(model: Model): readonly { path: string; field: string; label: string; value: number }[] {
  const selected = model.selectedPath;
  if (!selected) return [];
  const prefix = `node/${selected}/`;
  const fields: { path: string; field: string; label: string; value: number }[] = [];
  for (const [path, fieldMap] of model.document.nodes) {
    if (!path.startsWith(prefix)) continue;
    const label = path.slice(prefix.length);
    const value = fieldMap.get("v");
    if (value !== undefined) fields.push({ path, field: "v", label, value });
  }
  return fields.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

function workspaceView(model: Model): readonly ViewTree[] {
  const irPreview: ViewTree[] = model.irDoc
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "ir-preview-wrap" }, children: [irToViewTree(model.irDoc)] }]
    : [];

  const hasPreview = irPreview.length > 0;
  const elements = hasPreview ? [] : interpretAsVisual(model.document, model.selectedPath);
  const canvas: ViewTree[] = hasPreview
    ? irPreview
    : elements.map((el) => ({
        kind: "node" as const,
        tag: "div",
        attrs: {
          "data-action": "select-element",
          "data-element-id": el.id,
          class: `workspace-element ${el.selected ? "workspace-element-selected" : ""}`,
          style: `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px`,
        },
        children: [
          { kind: "node" as const, tag: "span", attrs: { class: "workspace-element-kind" }, children: [{ kind: "text" as const, value: el.kind }] },
          { kind: "node" as const, tag: "span", attrs: { class: "workspace-element-label truncate", style: `font-size:${Math.max(11, Math.min(el.fontSize, 16))}px` }, children: [{ kind: "text" as const, value: el.label }] },
        ],
      }));
  const empty: ViewTree[] = !hasPreview && elements.length === 0
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "workspace-canvas-empty" }, children: [{ kind: "text" as const, value: "No elements. Seed data or add a node to begin." }] }]
    : [];

  const fields = inspectNode(model);
  const inspectorBody: readonly ViewTree[] = model.selectedPath
    ? [
        { kind: "node", tag: "span", attrs: { class: "badge badge-accent fw-mono" }, children: [{ kind: "text", value: model.selectedPath }] },
        ...fields.map((f): ViewTree => ({ kind: "node", tag: "div", attrs: { class: "inspector-row" }, children: [
          { kind: "node", tag: "label", attrs: { class: "inspector-label" }, children: [{ kind: "text", value: f.label }] },
          { kind: "node", tag: "input", attrs: { "data-action": "inspector-set", "data-path": f.path, "data-field": f.field, type: "number", value: String(f.value), class: "inspector-input" }, children: [] },
        ] })),
        { kind: "node", tag: "button", attrs: { "data-action": "element-remove", class: "btn btn-danger btn-sm mt-3" }, children: [{ kind: "text", value: "Remove element" }] },
      ]
    : [{ kind: "node", tag: "span", attrs: { class: "text-faint fs-label" }, children: [{ kind: "text", value: "Select an element to inspect." }] }];

  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Workspace" }] },
    { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "The live document as visual elements. Click to select, edit values in the inspector." }] },
    { kind: "node", tag: "div", attrs: { class: "workspace-stage" }, children: [
      { kind: "node", tag: "div", attrs: { class: "workspace-canvas-wrap" }, children: [...canvas, ...empty] },
      { kind: "node", tag: "div", attrs: { "data-region": "inspector", class: "card" }, children: [
        { kind: "node", tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text", value: "Inspector" }] },
        ...inspectorBody,
      ] },
    ] },
  ];
}

function chatView(model: Model): readonly ViewTree[] {
  const messages: ViewTree[] = model.chatMessages.length === 0
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "chat-empty" }, children: [{ kind: "text" as const, value: "No messages yet. Describe what you want to make." }] }]
    : model.chatMessages.map((msg) => ({
        kind: "node" as const,
        tag: "div",
        attrs: { "data-msg-id": msg.id, class: `chat-bubble ${msg.role === "user" ? "chat-bubble-user" : "chat-bubble-assistant"}` },
        children: [
          { kind: "node" as const, tag: "span", attrs: { class: "chat-bubble-role" }, children: [{ kind: "text" as const, value: msg.role }] },
          { kind: "node" as const, tag: "span", attrs: { class: "chat-bubble-content" }, children: [{ kind: "text" as const, value: msg.content }] },
        ],
      }));
  const streaming: ViewTree[] = model.chatStreaming
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "chat-streaming-indicator" }, children: [
        { kind: "node" as const, tag: "span", attrs: { class: "chat-dots" }, children: [{ kind: "text" as const, value: "●●●" }] },
        { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: "Valoric is thinking..." }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Chat" }] },
    { kind: "node", tag: "div", attrs: { class: "chat-container" }, children: [
      { kind: "node", tag: "div", attrs: { class: "chat-messages" }, children: messages },
      ...streaming,
      { kind: "node", tag: "div", attrs: { class: "chat-input-area" }, children: [
        { kind: "node", tag: "textarea", attrs: { "data-bind": "prompt", placeholder: "Describe what you want to make…", value: model.prompt, rows: "2", class: "textarea" }, children: [] },
        { kind: "node", tag: "button", attrs: { "data-action": "chat-send", class: "btn btn-primary" }, children: [{ kind: "text", value: "Send" }] },
        { kind: "node", tag: "button", attrs: { "data-action": "chat-clear", class: "btn btn-ghost" }, children: [{ kind: "text", value: "Clear" }] },
      ] },
    ] },
  ];
}

function generateView(model: Model): readonly ViewTree[] {
  const controls: ViewTree[] = [
    { kind: "node", tag: "div", attrs: { class: "gen-control-row" }, children: [
      { kind: "node", tag: "span", attrs: { class: "gen-control-label" }, children: [{ kind: "text", value: "Mode" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-set-mode", "data-mode": "greenfield", class: `btn btn-sm ${model.genMode === "greenfield" ? "btn-active" : "btn-ghost"}` }, children: [{ kind: "text", value: "Greenfield" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-set-mode", "data-mode": "brownfield", class: `btn btn-sm ${model.genMode === "brownfield" ? "btn-active" : "btn-ghost"}` }, children: [{ kind: "text", value: "Brownfield" }] },
    ] },
    { kind: "node", tag: "div", attrs: { class: "gen-control-row" }, children: [
      { kind: "node", tag: "span", attrs: { class: "gen-control-label" }, children: [{ kind: "text", value: "Scope" }] },
      ...(["minimal", "standard", "comprehensive"] as const).map((scope) => ({
        kind: "node" as const, tag: "button", attrs: { "data-action": "gen-set-scope", "data-scope": scope, class: `btn btn-sm ${model.genScope === scope ? "btn-active" : "btn-ghost"}` }, children: [{ kind: "text" as const, value: scope }],
      })),
    ] },
    { kind: "node", tag: "div", attrs: { class: "gen-control-row" }, children: [
      { kind: "node", tag: "span", attrs: { class: "gen-control-label" }, children: [{ kind: "text", value: "Length" }] },
      ...(["brief", "standard", "detailed"] as const).map((length) => ({
        kind: "node" as const, tag: "button", attrs: { "data-action": "gen-set-length", "data-length": length, class: `btn btn-sm ${model.genLength === length ? "btn-active" : "btn-ghost"}` }, children: [{ kind: "text" as const, value: length }],
      })),
    ] },
    { kind: "node", tag: "div", attrs: { class: "gen-control-row" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "gen-start", disabled: String(model.genActive), class: "btn btn-primary" }, children: [{ kind: "text", value: model.genActive ? "Generating..." : "Start Generation" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-reset", class: "btn btn-ghost" }, children: [{ kind: "text", value: "Reset" }] },
    ] },
  ];
  const stages: ViewTree[] = model.genStages.map((stage, i) => ({
    kind: "node" as const,
    tag: "span",
    attrs: { "data-stage": stage.id, class: `gen-stage gen-stage-${stage.status}` },
    children: [
      { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: stage.status === "complete" ? "✓" : stage.status === "active" ? "→" : `${i + 1}` }] },
      { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: stage.label }] },
    ],
  }));
  const output: ViewTree[] = model.genOutput
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "gen-output mt-5" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text" as const, value: "Output" }] },
        { kind: "node" as const, tag: "pre", attrs: {}, children: [{ kind: "text" as const, value: model.genOutput }] },
      ] }]
    : [];
  const irOutput: ViewTree[] = model.irDoc
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "gen-output mt-4" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text" as const, value: "Generated IR" }] },
        { kind: "node" as const, tag: "p", attrs: { class: "text-dim fs-label mb-3" }, children: [{ kind: "text" as const, value: `${model.irMetadata?.nodeCount ?? 0} nodes, depth ${model.irMetadata?.depth ?? 0}, kinds: ${model.irMetadata?.kinds.join(", ") ?? ""}` }] },
        { kind: "node" as const, tag: "p", attrs: { class: "fs-label text-dim mb-2" }, children: [{ kind: "text" as const, value: "The generated UI is rendered in the Workspace canvas. View compiled targets in Export." }] },
        { kind: "node" as const, tag: "details", attrs: {}, children: [
          { kind: "node" as const, tag: "summary", attrs: { class: "fs-caption text-faint uppercase tracking-wide cursor-pointer" }, children: [{ kind: "text" as const, value: "Raw IR JSON" }] },
          { kind: "node" as const, tag: "pre", attrs: { class: "mt-2 font-mono", style: "font-size:10px;max-height:200px;overflow:auto" }, children: [{ kind: "text" as const, value: model.irRawJson }] },
        ]},
      ] }]
    : [];
  const errorOutput: ViewTree[] = model.genError
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "gen-error mt-4" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text" as const, value: "Generation Error" }] },
        { kind: "node" as const, tag: "pre", attrs: {}, children: [{ kind: "text" as const, value: model.genError }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Generate" }] },
    { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "Greenfield creates from scratch. Brownfield modifies existing code." }] },
    { kind: "node", tag: "div", attrs: { class: "mb-5" }, children: [
      { kind: "node", tag: "label", attrs: { class: "section-label" }, children: [{ kind: "text", value: "What do you want to build?" }] },
      { kind: "node", tag: "textarea", attrs: { "data-bind": "gen-prompt", placeholder: "A landing page with a hero section, feature grid, and CTA button…", value: model.genPrompt, rows: "3", class: "textarea mt-2" }, children: [] },
    ] },
    { kind: "node", tag: "div", attrs: { class: "mb-5" }, children: [
      { kind: "node", tag: "label", attrs: { class: "section-label" }, children: [{ kind: "text", value: "Or load an example" }] },
      { kind: "node", tag: "div", attrs: { class: "flex gap-3 mt-2" }, children: [
        { kind: "node" as const, tag: "button", attrs: { "data-action": "load-example", "data-example-id": "analytics-dashboard", class: "btn btn-ghost btn-sm" }, children: [{ kind: "text" as const, value: "📊 Dashboard" }] },
        { kind: "node" as const, tag: "button", attrs: { "data-action": "load-example", "data-example-id": "social-feed", class: "btn btn-ghost btn-sm" }, children: [{ kind: "text" as const, value: "💬 Social Feed" }] },
        { kind: "node" as const, tag: "button", attrs: { "data-action": "load-example", "data-example-id": "kanban-board", class: "btn btn-ghost btn-sm" }, children: [{ kind: "text" as const, value: "📋 Kanban" }] },
      ]},
    ] },
    { kind: "node", tag: "div", attrs: { class: "gen-controls mb-6" }, children: controls },
    { kind: "node", tag: "div", attrs: { class: "mb-5" }, children: [
      { kind: "node", tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text", value: "Pipeline" }] },
      { kind: "node", tag: "div", attrs: { class: "gen-stages" }, children: stages },
    ] },
    ...output,
    ...irOutput,
    ...errorOutput,
  ];
}

function diffView(model: Model): readonly ViewTree[] {
  const hasDiff = model.diffOriginal || model.diffModified;
  const diffResult: ViewTree[] = hasDiff
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "diff-result mb-5" }, children: [
        { kind: "node" as const, tag: "div", attrs: { class: "diff-result-header" }, children: [
          { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold" }, children: [{ kind: "text" as const, value: "Changes" }] },
          { kind: "node" as const, tag: "div", attrs: { class: "diff-stats" }, children: [
            { kind: "node" as const, tag: "span", attrs: { class: "diff-add" }, children: [{ kind: "text" as const, value: `+${countLines(model.diffModified) - countCommonLines(model.diffOriginal, model.diffModified)}` }] },
            { kind: "node" as const, tag: "span", attrs: { class: "diff-remove" }, children: [{ kind: "text" as const, value: `-${countLines(model.diffOriginal) - countCommonLines(model.diffOriginal, model.diffModified)}` }] },
          ] },
        ] },
        { kind: "node" as const, tag: "pre", attrs: {}, children: [{ kind: "text" as const, value: computeDiff(model.diffOriginal, model.diffModified) }] },
      ] }]
    : [];
  const actions: ViewTree[] = hasDiff
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "flex gap-3" }, children: [
        { kind: "node" as const, tag: "button", attrs: { "data-action": "diff-apply", disabled: String(model.diffApplied), class: `btn ${model.diffApplied ? "btn-ghost" : "btn-primary"}` }, children: [{ kind: "text" as const, value: model.diffApplied ? "Applied ✓" : "Apply Changes" }] },
        { kind: "node" as const, tag: "button", attrs: { "data-action": "diff-reject", class: "btn btn-danger" }, children: [{ kind: "text" as const, value: "Reject" }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Diff" }] },
    { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "Paste original and modified code to see the diff. Apply changes to commit them to the document log." }] },
    { kind: "node", tag: "div", attrs: { class: "diff-inputs mb-5" }, children: [
      { kind: "node", tag: "div", attrs: { class: "diff-input-group" }, children: [
        { kind: "node", tag: "label", attrs: { class: "section-label" }, children: [{ kind: "text", value: "Original" }] },
        { kind: "node", tag: "textarea", attrs: { "data-bind": "diff-original", placeholder: "Paste original code here…", rows: "8", class: "textarea mt-2 font-mono" }, children: [] },
      ] },
      { kind: "node", tag: "div", attrs: { class: "diff-input-group" }, children: [
        { kind: "node", tag: "label", attrs: { class: "section-label" }, children: [{ kind: "text", value: "Modified" }] },
        { kind: "node", tag: "textarea", attrs: { "data-bind": "diff-modified", placeholder: "Paste modified code here…", rows: "8", class: "textarea mt-2 font-mono" }, children: [] },
      ] },
    ] },
    { kind: "node", tag: "div", attrs: { class: "flex gap-3 mb-5" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "diff-load", class: "btn btn-primary" }, children: [{ kind: "text", value: "Compute Diff" }] },
    ] },
    ...diffResult,
    ...actions,
  ];
}

function countLines(text: string): number {
  if (!text) return 0;
  return text.split("\n").length;
}

function countCommonLines(a: string, b: string): number {
  const aLines = a ? a.split("\n") : [];
  const bLines = b ? b.split("\n") : [];
  const aSet = new Set(aLines);
  let common = 0;
  for (const line of bLines) {
    if (aSet.has(line)) common++;
  }
  return common;
}

function computeDiff(original: string, modified: string): string {
  if (!original && !modified) return "(no diff)";
  const origLines = original ? original.split("\n") : [];
  const modLines = modified ? modified.split("\n") : [];
  const origSet = new Set(origLines);
  const modSet = new Set(modLines);
  const allLines = [...new Set([...origLines, ...modLines])];
  let result = "";
  for (const line of allLines) {
    const inOrig = origSet.has(line);
    const inMod = modSet.has(line);
    if (inOrig && inMod) {
      result += `  ${line}\n`;
    } else if (inOrig) {
      result += `- ${line}\n`;
    } else {
      result += `+ ${line}\n`;
    }
  }
  return result.trimEnd();
}

function historyView(model: Model): readonly ViewTree[] {
  const events = kernelEventsToHistory(model);
  const filtered = model.historyFilter
    ? events.filter((e) => e.path.toLowerCase().includes(model.historyFilter.toLowerCase()) || e.writer.toLowerCase().includes(model.historyFilter.toLowerCase()) || e.kind.toLowerCase().includes(model.historyFilter.toLowerCase()))
    : events;
  const selected = filtered.find((e) => e.id === model.historySelected);
  const eventList: ViewTree[] = filtered.length === 0
    ? [{ kind: "text" as const, value: "(no events match filter)" }]
    : filtered.map((evt) => ({
        kind: "node" as const,
        tag: "div",
        attrs: { "data-action": "history-select", "data-event-id": evt.id, class: `history-event ${evt.id === model.historySelected ? "history-event-selected" : ""}` },
        children: [
          { kind: "node" as const, tag: "span", attrs: { class: "history-event-seq" }, children: [{ kind: "text" as const, value: `#${evt.seq}` }] },
          { kind: "node" as const, tag: "span", attrs: { class: `badge ${evt.writer === "human" ? "badge-neutral" : evt.writer === "golem" ? "badge-accent" : "badge-danger"}` }, children: [{ kind: "text" as const, value: evt.writer }] },
          { kind: "node" as const, tag: "span", attrs: { class: "history-event-kind" }, children: [{ kind: "text" as const, value: evt.kind }] },
          { kind: "node" as const, tag: "span", attrs: { class: "history-event-path" }, children: [{ kind: "text" as const, value: evt.path }] },
        ],
      }));
  const detail: ViewTree[] = selected
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "history-detail" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text" as const, value: "Event Detail" }] },
        { kind: "node" as const, tag: "dl", attrs: {}, children: [
          { kind: "node" as const, tag: "dt", attrs: {}, children: [{ kind: "text" as const, value: "seq" }] },
          { kind: "node" as const, tag: "dd", attrs: {}, children: [{ kind: "text" as const, value: String(selected.seq) }] },
          { kind: "node" as const, tag: "dt", attrs: {}, children: [{ kind: "text" as const, value: "writer" }] },
          { kind: "node" as const, tag: "dd", attrs: {}, children: [{ kind: "text" as const, value: selected.writer }] },
          { kind: "node" as const, tag: "dt", attrs: {}, children: [{ kind: "text" as const, value: "kind" }] },
          { kind: "node" as const, tag: "dd", attrs: {}, children: [{ kind: "text" as const, value: selected.kind }] },
          { kind: "node" as const, tag: "dt", attrs: {}, children: [{ kind: "text" as const, value: "path" }] },
          { kind: "node" as const, tag: "dd", attrs: {}, children: [{ kind: "text" as const, value: selected.path }] },
        ] },
      ] }]
    : [];
  const commits: ViewTree[] = model.kernel.branch.length > 0
    ? [{ kind: "node" as const, tag: "div", attrs: { class: "history-commits" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { class: "fs-heading fw-semibold mb-3" }, children: [{ kind: "text" as const, value: "Commits" }] },
        ...model.kernel.branch.map((v) => ({ kind: "node" as const, tag: "div", attrs: { "data-version": v.id, class: "history-commit" }, children: [
          { kind: "node" as const, tag: "span", attrs: { class: "history-commit-dot" }, children: [{ kind: "text" as const, value: "◆" }] },
          { kind: "node" as const, tag: "span", attrs: { class: "history-commit-label" }, children: [{ kind: "text" as const, value: v.label }] },
          { kind: "node" as const, tag: "span", attrs: { class: "history-commit-op" }, children: [{ kind: "text" as const, value: v.opName }] },
        ] })),
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "History" }] },
    { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "Every event in the append-only log. Full traceability — every prompt, every generation, every diff. Infinite history." }] },
    { kind: "node", tag: "div", attrs: { class: "flex gap-3 mb-5 items-center" }, children: [
      { kind: "node", tag: "input", attrs: { "data-bind": "history-filter", placeholder: "Filter by path, writer, or kind…", value: model.historyFilter, class: "input" }, children: [] },
      { kind: "node", tag: "span", attrs: { class: "fs-caption text-faint font-mono" }, children: [{ kind: "text", value: `${filtered.length} events` }] },
    ] },
    { kind: "node", tag: "div", attrs: { class: "history-list mb-5" }, children: eventList },
    ...detail,
    ...commits,
  ];
}

const LOGO: Readonly<Record<TargetId, { readonly monogram: string; readonly cls: string }>> = {
  typescript: { monogram: "TS", cls: "lang-logo-ts" },
  rust: { monogram: "Rs", cls: "lang-logo-rs" },
  swift: { monogram: "Sw", cls: "lang-logo-sw" },
  html: { monogram: "H", cls: "lang-logo-html" },
};

function languageLogo(id: TargetId): ViewTree {
  const logo = LOGO[id];
  return {
    kind: "node",
    tag: "span",
    attrs: { "data-logo": id, class: `lang-logo ${logo.cls}` },
    children: [{ kind: "text", value: logo.monogram }],
  };
}

function exportView(model: Model): readonly ViewTree[] {
  // Use IR targets when a generation has happened, otherwise compile kernel state.
  // IR targets are the meaningful output: real component source, not hash-encoded nodes.
  type ExportOut = { readonly target: TargetId; readonly name: string; readonly source: string };
  const irOutputs: readonly ExportOut[] = model.irTargets
    .filter((o): o is IRCompiledOutput & { target: TargetId } =>
      o.target === "typescript" || o.target === "rust" || o.target === "swift" || o.target === "html"
    )
    .map((o) => ({ target: o.target, name: o.name, source: o.source }));
  const fallbackOutputs: readonly ExportOut[] = compileAll(model.document).map((o) => ({ target: o.target, name: o.name, source: o.source }));
  const outputs: readonly ExportOut[] = irOutputs.length > 0 ? irOutputs : fallbackOutputs;
  const selected = outputs.find((o) => o.target === model.exportTarget) ?? outputs[0];
  if (!selected) {
    return [
      { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Export" }] },
      { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "Generate a UI first to see compiled output." }] },
    ];
  }
  const tabs: ViewTree[] = outputs.map((out) => {
    const active = out.target === model.exportTarget;
    return {
      kind: "node" as const,
      tag: "button",
      attrs: {
        "data-action": "export-select",
        "data-target": out.target,
        class: `export-tab ${active ? "export-tab-active" : ""}`,
      },
      children: [languageLogo(out.target), { kind: "text" as const, value: out.name }],
    };
  });
  return [
    { kind: "node", tag: "h1", attrs: { class: "section-heading" }, children: [{ kind: "text", value: "Export" }] },
    { kind: "node", tag: "p", attrs: { class: "section-subtitle" }, children: [{ kind: "text", value: "Compile the live document to a target language. The document is the truth — each tab is one projection." }] },
    { kind: "node", tag: "div", attrs: { "data-region": "export-tabs", class: "export-tabs mb-5" }, children: tabs },
    { kind: "node", tag: "div", attrs: { "data-region": "export-output", class: "export-output" }, children: [
      { kind: "node", tag: "div", attrs: { class: "export-output-header" }, children: [
        languageLogo(selected.target),
        { kind: "node" as const, tag: "span", attrs: { class: "fw-semibold fs-label" }, children: [{ kind: "text" as const, value: selected.name }] },
        { kind: "node" as const, tag: "span", attrs: { class: "ml-auto fs-caption text-faint font-mono" }, children: [{ kind: "text" as const, value: `.${TARGETS[selected.target].extension}` }] },
        { kind: "node" as const, tag: "button", attrs: { "data-action": "export-copy", class: "btn btn-ghost btn-sm", title: "Copy to clipboard" }, children: [{ kind: "text" as const, value: "Copy" }] },
      ] },
      { kind: "node", tag: "pre", attrs: {}, children: [{ kind: "text", value: selected.source }] },
    ] },
  ];
}

function kernelEventsToHistory(model: Model): readonly { id: string; seq: number; writer: string; kind: string; path: string; timestamp: number }[] {
  return model.kernel.events.map((e) => ({
    id: `evt-${e.seq}`,
    seq: e.seq,
    writer: e.writer,
    kind: e.kind,
    path: e.path,
    timestamp: Date.now() - (model.kernel.events.length - e.seq) * 1000,
  }));
}

function statusbar(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "span", attrs: { "data-region": "clock" }, children: [{ kind: "text", value: `events: ${model.kernel.events.length}` }] },
    { kind: "node", tag: "button", attrs: { "data-action": "undo", disabled: String(!model.kernel.canUndo), class: "btn btn-ghost btn-sm" }, children: [{ kind: "text", value: "Undo" }] },
    { kind: "node", tag: "button", attrs: { "data-action": "redo", disabled: String(!model.kernel.canRedo), class: "btn btn-ghost btn-sm" }, children: [{ kind: "text", value: "Redo" }] },
    { kind: "node", tag: "span", attrs: { "data-region": "backend" }, children: [{ kind: "text", value: model.kernelBackend }] },
    { kind: "node", tag: "span", attrs: { class: "ml-auto text-faint" }, children: [{ kind: "text", value: `${model.kernel.branch.length} commits` }] },
  ];
}
