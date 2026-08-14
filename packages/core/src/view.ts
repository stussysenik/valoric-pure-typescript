// The view layer — a pure function Model → ViewTree. It returns DATA, not
// DOM nodes: the engine stays shell-agnostic (browser, Tauri webview, SSR,
// test harness all consume the same tree). The shell's renderer turns the
// tree into pixels. This is UI = f(model) made literal — the view never reads
// the kernel, never mutates, never imports a framework.

import type { Model } from "./model.js";
import { interpretAsVisual } from "./visual.js";
import { compileAll, TARGET_ORDER, TARGETS, type TargetId } from "./compile.js";

/** A view tree is a plain-data IR: nodes, text, or holes for dynamic content. */
export type ViewTree =
  | { readonly kind: "node"; readonly tag: string; readonly attrs: Readonly<Record<string, string>>; readonly children: readonly ViewTree[] }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "hole"; readonly name: string };

export function view(model: Model): ViewTree {
  return {
    kind: "node",
    tag: "div",
    attrs: { "data-section": model.section, "data-theme": model.themeMode, "data-backend": model.kernelBackend },
    children: [
      { kind: "node", tag: "header", attrs: { "data-region": "topbar" }, children: topbar(model) },
      { kind: "node", tag: "div", attrs: { "data-region": "body", style: "display:flex;flex:1;overflow:hidden;" }, children: body(model) },
      { kind: "node", tag: "footer", attrs: { "data-region": "status" }, children: statusbar(model) },
    ],
  };
}

function assertViewNever(x: never): never {
  throw new Error(`unhandled SectionName variant: ${JSON.stringify(x)}`);
}

function topbar(model: Model): readonly ViewTree[] {
  return [
    { kind: "text", value: "valoric" },
    { kind: "node", tag: "span", attrs: { "data-region": "section-title", style: "margin-left:auto;margin-right:var(--space-5);color:var(--text-dim);font-size:12px;text-transform:uppercase;letter-spacing:0.05em;" }, children: [{ kind: "text", value: model.section }] },
    { kind: "node", tag: "button", attrs: { "data-action": "toggle-theme" }, children: [{ kind: "text", value: model.themeMode === "dark" ? "light" : "dark" }] },
  ];
}

function body(model: Model): readonly ViewTree[] {
  return [
    { kind: "node", tag: "aside", attrs: { "data-region": "sidebar", "data-collapsed": String(model.sidebarCollapsed), style: model.sidebarCollapsed ? "width:48px;transition:width 150ms ease;" : "width:200px;transition:width 150ms ease;" }, children: sidebar(model) },
    { kind: "node", tag: "main", attrs: { "data-region": "canvas", style: "flex:1;overflow:auto;padding:var(--space-6);" }, children: canvas(model) },
  ];
}

function sidebar(model: Model): readonly ViewTree[] {
  const items: ReadonlyArray<{ id: Model["section"]; label: string; icon: string }> = [
    { id: "workspace", label: "Workspace", icon: "workspace" },
    { id: "chat", label: "Chat", icon: "chat" },
    { id: "generate", label: "Generate", icon: "generate" },
    { id: "diff", label: "Diff", icon: "diff" },
    { id: "history", label: "History", icon: "history" },
    { id: "export", label: "Export", icon: "export" },
  ];
  const headerChildren: ViewTree[] = [
    { kind: "node", tag: "button", attrs: { "data-action": "toggle-sidebar", style: "padding:var(--space-2);background:transparent;border:none;color:var(--text);cursor:pointer;font-size:14px;" }, children: [{ kind: "text", value: model.sidebarCollapsed ? "»" : "«" }] },
  ];
  if (!model.sidebarCollapsed) {
    headerChildren.push({ kind: "node", tag: "span", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-dim);" }, children: [{ kind: "text", value: "Sections" }] });
  }
  const navItems: ViewTree[] = items.map((item) => {
    const active = model.section === item.id;
    const navChildren: ViewTree[] = [
      { kind: "node", tag: "span", attrs: { "data-icon": item.icon, style: "font-size:14px;width:16px;text-align:center;flex-shrink:0;" }, children: [{ kind: "text", value: iconChar(item.icon) }] },
    ];
    if (!model.sidebarCollapsed) {
      navChildren.push({ kind: "node", tag: "span", attrs: {}, children: [{ kind: "text", value: item.label }] });
    }
    return {
      kind: "node" as const,
      tag: "button",
      attrs: {
        "data-action": "set-section",
        "data-section": item.id,
        "data-active": String(active),
        style: `display:flex;align-items:center;gap:var(--space-3);width:100%;padding:var(--space-3) var(--space-4);background:${active ? "var(--surface2)" : "transparent"};border:none;border-left:2px solid ${active ? "var(--accent)" : "transparent"};color:${active ? "var(--text)" : "var(--text-dim)"};cursor:pointer;font-size:12px;text-align:left;border-radius:0;transition:background 90ms ease;`,
      },
      children: navChildren,
    };
  });
  return [
    { kind: "node", tag: "div", attrs: { "data-region": "sidebar-header", style: "padding:var(--space-4);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:var(--space-3);" }, children: headerChildren },
    ...navItems,
  ];
}

function iconChar(icon: string): string {
  switch (icon) {
    case "workspace": return "▦";
    case "chat": return "💬";
    case "generate": return "⚡";
    case "diff": return "⇄";
    case "history": return "◷";
    case "export": return "⤓";
    default: return "•";
  }
}

function canvas(model: Model): readonly ViewTree[] {
  switch (model.section) {
    case "workspace": return workspaceView(model);
    case "chat": return chatView(model);
    case "generate": return generateView(model);
    case "diff": return diffView(model);
    case "history": return historyView(model);
    case "export": return exportView(model);
    default: return assertViewNever(model.section);
  }
}

/** Reconstruct a node's fields from the folded document for the inspector. */
interface InspectorField {
  readonly path: string;
  readonly field: string;
  readonly label: string;
  readonly value: number;
}
function inspectNode(model: Model): readonly InspectorField[] {
  const selected = model.selectedPath;
  if (!selected) return [];
  const prefix = `node/${selected}/`;
  const fields: InspectorField[] = [];
  for (const [path, fieldMap] of model.document.nodes) {
    if (!path.startsWith(prefix)) continue;
    const label = path.slice(prefix.length);
    const value = fieldMap.get("v");
    if (value !== undefined) fields.push({ path, field: "v", label, value });
  }
  return fields.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

function workspaceView(model: Model): readonly ViewTree[] {
  const elements = interpretAsVisual(model.document, model.selectedPath);
  const canvas: ViewTree[] = elements.map((el) => {
    const children: ViewTree[] = [
      { kind: "node" as const, tag: "span", attrs: { style: "font-size:10px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);font-family:var(--font-mono);display:block;" }, children: [{ kind: "text" as const, value: el.kind }] },
      { kind: "node" as const, tag: "span", attrs: { style: `font-size:${Math.max(11, Math.min(el.fontSize, 16))}px;font-weight:600;color:var(--text);` }, children: [{ kind: "text" as const, value: el.label }] },
    ];
    return {
      kind: "node" as const,
      tag: "div",
      attrs: {
        "data-action": "select-element",
        "data-element-id": el.id,
        "data-selected": String(el.selected),
        style: `position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;display:flex;flex-direction:column;justify-content:center;gap:var(--space-1);padding:var(--space-3);background:var(--surface);border:1px solid ${el.selected ? "var(--accent)" : "var(--border)"};border-radius:var(--radius-card);box-shadow:${el.selected ? "0 0 0 1px var(--accent)" : "none"};`,
      },
      children,
    };
  });
  const empty: ViewTree[] = elements.length === 0
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "workspace-empty", style: "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--text-faint);font-size:13px;" }, children: [{ kind: "text" as const, value: "No elements. Seed data or add a node to begin." }] }]
    : [];

  const fields = inspectNode(model);
  // Built as a separately-typed constant so each literal is contextually typed
  // at creation (a bare conditional spread inside the parent array trips TS's
  // literal inference and widens every attr to optional-undefined).
  const inspectorBody: readonly ViewTree[] = model.selectedPath
    ? [
        { kind: "node", tag: "span", attrs: { style: "font-family:var(--font-mono);font-size:11px;color:var(--accent);" }, children: [{ kind: "text", value: model.selectedPath }] },
        ...fields.map((f): ViewTree => ({ kind: "node", tag: "div", attrs: { style: "display:grid;grid-template-columns:80px 1fr;gap:var(--space-2);align-items:center;" }, children: [
          { kind: "node", tag: "label", attrs: { style: "font-size:11px;color:var(--text-dim);font-family:var(--font-mono);" }, children: [{ kind: "text", value: f.label }] },
          { kind: "node", tag: "input", attrs: { "data-action": "inspector-set", "data-path": f.path, "data-field": f.field, type: "number", value: String(f.value), style: "font-family:var(--font-mono);font-size:11px;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-control);padding:var(--space-2) var(--space-3);width:100%;" }, children: [] },
        ] })),
        { kind: "node", tag: "button", attrs: { "data-action": "element-remove", style: "padding:var(--space-2) var(--space-4);color:var(--danger);background:transparent;border:1px solid var(--danger);border-radius:var(--radius-control);cursor:pointer;font-size:11px;margin-top:var(--space-2);" }, children: [{ kind: "text", value: "Remove element" }] },
      ]
    : [{ kind: "node", tag: "span", attrs: { style: "color:var(--text-faint);font-size:12px;" }, children: [{ kind: "text", value: "Select an element to inspect." }] }];
  const inspector: ViewTree[] = [
    { kind: "node", tag: "div", attrs: { "data-region": "inspector", style: "background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:var(--space-5);display:flex;flex-direction:column;gap:var(--space-4);" }, children: [
      { kind: "node", tag: "h2", attrs: { style: "margin:0;" }, children: [{ kind: "text", value: "Inspector" }] },
      ...inspectorBody,
    ] },
  ];

  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "Workspace" }] },
    { kind: "node", tag: "p", attrs: { style: "color:var(--text-dim);margin-bottom:var(--space-5);font-size:13px;" }, children: [{ kind: "text", value: "The live document as visual elements. Click to select, edit values in the inspector." }] },
    { kind: "node", tag: "div", attrs: { "data-region": "workspace-stage", style: "display:grid;grid-template-columns:1fr 240px;gap:var(--space-5);flex:1;min-height:420px;" }, children: [
      { kind: "node", tag: "div", attrs: { "data-region": "canvas-visual", style: "position:relative;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-card);overflow:hidden;min-height:420px;" }, children: [...canvas, ...empty] },
      ...inspector,
    ] },
  ];
}

function chatView(model: Model): readonly ViewTree[] {
  const messages: ViewTree[] = model.chatMessages.length === 0
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "chat-empty", style: "color:var(--text-faint);font-size:13px;text-align:center;padding:var(--space-8);" }, children: [{ kind: "text" as const, value: "No messages yet. Describe what you want to make." }] }]
    : model.chatMessages.map((msg) => {
        const bubble: ViewTree[] = [
          { kind: "node" as const, tag: "span", attrs: { style: "font-size:10px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);font-weight:600;" }, children: [{ kind: "text" as const, value: msg.role }] },
          { kind: "node" as const, tag: "span", attrs: { style: "white-space:pre-wrap;word-break:break-word;" }, children: [{ kind: "text" as const, value: msg.content }] },
        ];
        return { kind: "node" as const, tag: "div", attrs: { "data-msg-id": msg.id, "data-msg-role": msg.role, style: `display:flex;flex-direction:column;gap:var(--space-2);padding:var(--space-3) var(--space-4);border-radius:var(--radius-card);background:${msg.role === "user" ? "var(--surface2)" : "var(--surface)"};border:1px solid var(--border);max-width:85%;align-self:${msg.role === "user" ? "flex-end" : "flex-start"};` }, children: bubble };
      });
  const streaming: ViewTree[] = model.chatStreaming
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "chat-streaming", style: "display:flex;align-items:center;gap:var(--space-2);color:var(--text-dim);font-size:12px;" }, children: [
        { kind: "node" as const, tag: "span", attrs: { "data-dots": "streaming", style: "display:inline-block;" }, children: [{ kind: "text" as const, value: "●●●" }] },
        { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: "Valoric is thinking..." }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "Chat" }] },
    { kind: "node", tag: "div", attrs: { "data-region": "chat-messages", style: "display:flex;flex-direction:column;gap:var(--space-4);margin-bottom:var(--space-5);" }, children: messages },
    ...streaming,
    { kind: "node", tag: "form", attrs: { "data-region": "prompt", style: "display:flex;gap:var(--space-3);align-items:flex-end;" }, children: [
      { kind: "node", tag: "textarea", attrs: { "data-bind": "prompt", placeholder: "Describe what you want to make…", value: model.prompt, rows: "2", style: "flex:1;resize:none;font-family:inherit;font-size:13px;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-control);padding:var(--space-3) var(--space-4);outline:none;transition:border-color 90ms ease;" }, children: [] },
      { kind: "node", tag: "button", attrs: { "data-action": "chat-send", style: "padding:var(--space-3) var(--space-5);background:var(--accent);color:#fff;border:none;border-radius:var(--radius-control);cursor:pointer;font-size:12px;font-weight:500;" }, children: [{ kind: "text", value: "Send" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "chat-clear", style: "padding:var(--space-3) var(--space-4);" }, children: [{ kind: "text", value: "Clear" }] },
    ] },
  ];
}

function generateView(model: Model): readonly ViewTree[] {
  const controls: ViewTree[] = [
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);align-items:center;" }, children: [
      { kind: "node", tag: "span", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);width:80px;" }, children: [{ kind: "text", value: "Mode" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-set-mode", "data-mode": "greenfield", "data-active": String(model.genMode === "greenfield"), style: `padding:var(--space-2) var(--space-4);font-size:12px;border:1px solid ${model.genMode === "greenfield" ? "var(--accent)" : "var(--border)"};background:${model.genMode === "greenfield" ? "var(--accent)" : "var(--surface2)"};color:${model.genMode === "greenfield" ? "#fff" : "var(--text)"};border-radius:var(--radius-control);cursor:pointer;` }, children: [{ kind: "text", value: "Greenfield" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-set-mode", "data-mode": "brownfield", "data-active": String(model.genMode === "brownfield"), style: `padding:var(--space-2) var(--space-4);font-size:12px;border:1px solid ${model.genMode === "brownfield" ? "var(--accent)" : "var(--border)"};background:${model.genMode === "brownfield" ? "var(--accent)" : "var(--surface2)"};color:${model.genMode === "brownfield" ? "#fff" : "var(--text)"};border-radius:var(--radius-control);cursor:pointer;` }, children: [{ kind: "text", value: "Brownfield" }] },
    ] },
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);align-items:center;" }, children: [
      { kind: "node", tag: "span", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);width:80px;" }, children: [{ kind: "text", value: "Scope" }] },
      ...(["minimal", "standard", "comprehensive"] as const).map((scope) => ({
        kind: "node" as const, tag: "button", attrs: { "data-action": "gen-set-scope", "data-scope": scope, "data-active": String(model.genScope === scope), style: `padding:var(--space-2) var(--space-4);font-size:12px;border:1px solid ${model.genScope === scope ? "var(--accent)" : "var(--border)"};background:${model.genScope === scope ? "var(--accent)" : "var(--surface2)"};color:${model.genScope === scope ? "#fff" : "var(--text)"};border-radius:var(--radius-control);cursor:pointer;` }, children: [{ kind: "text" as const, value: scope }],
      })),
    ] },
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);align-items:center;" }, children: [
      { kind: "node", tag: "span", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);width:80px;" }, children: [{ kind: "text", value: "Length" }] },
      ...(["brief", "standard", "detailed"] as const).map((length) => ({
        kind: "node" as const, tag: "button", attrs: { "data-action": "gen-set-length", "data-length": length, "data-active": String(model.genLength === length), style: `padding:var(--space-2) var(--space-4);font-size:12px;border:1px solid ${model.genLength === length ? "var(--accent)" : "var(--border)"};background:${model.genLength === length ? "var(--accent)" : "var(--surface2)"};color:${model.genLength === length ? "#fff" : "var(--text)"};border-radius:var(--radius-control);cursor:pointer;` }, children: [{ kind: "text" as const, value: length }],
      })),
    ] },
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);align-items:center;" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "gen-start", disabled: String(model.genActive), style: `padding:var(--space-3) var(--space-5);background:var(--accent);color:#fff;border:none;border-radius:var(--radius-control);cursor:pointer;font-size:12px;font-weight:500;${model.genActive ? "opacity:0.5;cursor:not-allowed;" : ""}` }, children: [{ kind: "text", value: model.genActive ? "Generating..." : "Start Generation" }] },
      { kind: "node", tag: "button", attrs: { "data-action": "gen-reset", style: "padding:var(--space-3) var(--space-4);" }, children: [{ kind: "text", value: "Reset" }] },
    ] },
  ];
  const stages: ViewTree[] = model.genStages.map((stage, i) => {
    const stageNode: ViewTree[] = [
      { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: stage.status === "complete" ? "✓" : stage.status === "active" ? "→" : `${i + 1}` }] },
      { kind: "node" as const, tag: "span", attrs: {}, children: [{ kind: "text" as const, value: stage.label }] },
    ];
    return { kind: "node" as const, tag: "li", attrs: { "data-stage": stage.id, "data-status": stage.status, style: `display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-3);font-size:11px;border-radius:var(--radius-control);border:1px solid ${stage.status === "complete" ? "var(--accent)" : stage.status === "active" ? "var(--accent)" : "var(--border)"};background:${stage.status === "complete" ? "var(--accent)" : stage.status === "active" ? "var(--surface2)" : "transparent"};color:${stage.status === "complete" ? "#fff" : stage.status === "active" ? "var(--text)" : "var(--text-faint)"};font-weight:${stage.status === "active" ? "600" : "400"};` }, children: stageNode };
  });
  const output: ViewTree[] = model.genOutput
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "gen-output", style: "background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:var(--space-5);" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { style: "margin-bottom:var(--space-3);" }, children: [{ kind: "text" as const, value: "Output" }] },
        { kind: "node" as const, tag: "pre", attrs: { style: "margin:0;white-space:pre-wrap;word-break:break-word;" }, children: [{ kind: "text" as const, value: model.genOutput }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "Generate" }] },
    { kind: "node", tag: "p", attrs: { style: "color:var(--text-dim);margin-bottom:var(--space-6);font-size:13px;" }, children: [{ kind: "text", value: "Greenfield creates from scratch. Brownfield modifies existing code." }] },
    { kind: "node", tag: "div", attrs: { "data-region": "gen-controls", style: "display:flex;flex-direction:column;gap:var(--space-5);margin-bottom:var(--space-6);padding:var(--space-5);background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);" }, children: controls },
    { kind: "node", tag: "div", attrs: { "data-region": "gen-stages", style: "margin-bottom:var(--space-5);" }, children: [
      { kind: "node", tag: "h2", attrs: { style: "margin-bottom:var(--space-3);" }, children: [{ kind: "text", value: "Pipeline" }] },
      { kind: "node", tag: "ol", attrs: { style: "display:flex;gap:var(--space-2);list-style:none;padding:0;margin:0;flex-wrap:wrap;" }, children: stages },
    ] },
    ...output,
  ];
}

function diffView(model: Model): readonly ViewTree[] {
  const hasDiff = model.diffOriginal || model.diffModified;
  const diffResult: ViewTree[] = hasDiff
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "diff-result", style: "background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:var(--space-5);margin-bottom:var(--space-5);" }, children: [
        { kind: "node" as const, tag: "div", attrs: { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-4);" }, children: [
          { kind: "node" as const, tag: "h2", attrs: { style: "margin:0;" }, children: [{ kind: "text" as const, value: "Changes" }] },
          { kind: "node" as const, tag: "div", attrs: { style: "display:flex;gap:var(--space-2);font-size:11px;font-family:var(--font-mono);" }, children: [
            { kind: "node" as const, tag: "span", attrs: { style: "color:var(--accent);font-weight:600;" }, children: [{ kind: "text" as const, value: `+${countLines(model.diffModified) - countCommonLines(model.diffOriginal, model.diffModified)}` }] },
            { kind: "node" as const, tag: "span", attrs: { style: "color:var(--danger);font-weight:600;" }, children: [{ kind: "text" as const, value: `-${countLines(model.diffOriginal) - countCommonLines(model.diffOriginal, model.diffModified)}` }] },
          ] },
        ] },
        { kind: "node" as const, tag: "pre", attrs: { style: "font-size:11px;line-height:1.7;margin:0;white-space:pre-wrap;word-break:break-word;font-family:var(--font-mono);" }, children: [{ kind: "text" as const, value: computeDiff(model.diffOriginal, model.diffModified) }] },
      ] }]
    : [];
  const actions: ViewTree[] = hasDiff
    ? [{ kind: "node" as const, tag: "div", attrs: { style: "display:flex;gap:var(--space-3);" }, children: [
        { kind: "node" as const, tag: "button", attrs: { "data-action": "diff-apply", disabled: String(model.diffApplied), style: `padding:var(--space-3) var(--space-5);background:${model.diffApplied ? "var(--border)" : "var(--accent)"};color:#fff;border:none;border-radius:var(--radius-control);cursor:pointer;font-size:12px;font-weight:500;${model.diffApplied ? "opacity:0.5;cursor:not-allowed;" : ""}` }, children: [{ kind: "text" as const, value: model.diffApplied ? "Applied ✓" : "Apply Changes" }] },
        { kind: "node" as const, tag: "button", attrs: { "data-action": "diff-reject", style: "padding:var(--space-3) var(--space-4);color:var(--danger);background:transparent;border:1px solid var(--danger);border-radius:var(--radius-control);cursor:pointer;font-size:12px;" }, children: [{ kind: "text" as const, value: "Reject" }] },
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "Diff" }] },
    { kind: "node", tag: "p", attrs: { style: "color:var(--text-dim);margin-bottom:var(--space-5);font-size:13px;" }, children: [{ kind: "text", value: "Paste original and modified code to see the diff. Apply changes to commit them to the document log." }] },
    { kind: "node", tag: "div", attrs: { "data-region": "diff-inputs", style: "display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4);margin-bottom:var(--space-5);" }, children: [
      { kind: "node", tag: "div", attrs: { style: "display:flex;flex-direction:column;gap:var(--space-2);" }, children: [
        { kind: "node", tag: "label", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);" }, children: [{ kind: "text", value: "Original" }] },
        { kind: "node", tag: "textarea", attrs: { "data-bind": "diff-original", placeholder: "Paste original code here…", rows: "8", style: "resize:vertical;font-family:var(--font-mono);font-size:11px;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-control);padding:var(--space-3) var(--space-4);outline:none;transition:border-color 90ms ease;" }, children: [] },
      ] },
      { kind: "node", tag: "div", attrs: { style: "display:flex;flex-direction:column;gap:var(--space-2);" }, children: [
        { kind: "node", tag: "label", attrs: { style: "font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-faint);" }, children: [{ kind: "text", value: "Modified" }] },
        { kind: "node", tag: "textarea", attrs: { "data-bind": "diff-modified", placeholder: "Paste modified code here…", rows: "8", style: "resize:vertical;font-family:var(--font-mono);font-size:11px;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-control);padding:var(--space-3) var(--space-4);outline:none;transition:border-color 90ms ease;" }, children: [] },
      ] },
    ] },
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);margin-bottom:var(--space-5);" }, children: [
      { kind: "node", tag: "button", attrs: { "data-action": "diff-load", style: "padding:var(--space-3) var(--space-5);background:var(--accent);color:#fff;border:none;border-radius:var(--radius-control);cursor:pointer;font-size:12px;font-weight:500;" }, children: [{ kind: "text", value: "Compute Diff" }] },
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
    : filtered.map((evt) => {
        const eventChildren: ViewTree[] = [
          { kind: "node" as const, tag: "span", attrs: { style: "color:var(--text-faint);width:32px;text-align:right;flex-shrink:0;" }, children: [{ kind: "text" as const, value: `#${evt.seq}` }] },
          { kind: "node" as const, tag: "span", attrs: { style: `padding:1px 6px;border-radius:2px;font-weight:600;flex-shrink:0;background:${evt.writer === "human" ? "var(--surface2)" : evt.writer === "golem" ? "rgba(92,124,255,0.15)" : "rgba(255,92,92,0.1)"};color:${evt.writer === "human" ? "var(--text-dim)" : evt.writer === "golem" ? "var(--accent)" : "var(--danger)"};` }, children: [{ kind: "text" as const, value: evt.writer }] },
          { kind: "node" as const, tag: "span", attrs: { style: "padding:1px 6px;border-radius:2px;background:var(--bg);color:var(--text-faint);flex-shrink:0;" }, children: [{ kind: "text" as const, value: evt.kind }] },
          { kind: "node" as const, tag: "span", attrs: { style: "color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" }, children: [{ kind: "text" as const, value: evt.path }] },
        ];
        return { kind: "node" as const, tag: "div", attrs: { "data-action": "history-select", "data-event-id": evt.id, "data-selected": String(evt.id === model.historySelected), style: `display:flex;align-items:center;gap:var(--space-3);padding:var(--space-2) var(--space-3);border-radius:var(--radius-control);cursor:pointer;font-family:var(--font-mono);font-size:11px;border:1px solid ${evt.id === model.historySelected ? "var(--accent)" : "transparent"};background:${evt.id === model.historySelected ? "var(--surface2)" : "transparent"};` }, children: eventChildren };
      });
  const detail: ViewTree[] = selected
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "history-detail", style: "background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:var(--space-5);" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { style: "margin-bottom:var(--space-3);" }, children: [{ kind: "text" as const, value: "Event Detail" }] },
        { kind: "node" as const, tag: "dl", attrs: { style: "display:grid;grid-template-columns:80px 1fr;gap:var(--space-2) var(--space-4);font-family:var(--font-mono);font-size:11px;margin:0;" }, children: [
          { kind: "node" as const, tag: "dt", attrs: { style: "color:var(--text-dim);" }, children: [{ kind: "text" as const, value: "seq" }] },
          { kind: "node" as const, tag: "dd", attrs: { style: "margin:0;color:var(--text);" }, children: [{ kind: "text" as const, value: String(selected.seq) }] },
          { kind: "node" as const, tag: "dt", attrs: { style: "color:var(--text-dim);" }, children: [{ kind: "text" as const, value: "writer" }] },
          { kind: "node" as const, tag: "dd", attrs: { style: "margin:0;color:var(--text);" }, children: [{ kind: "text" as const, value: selected.writer }] },
          { kind: "node" as const, tag: "dt", attrs: { style: "color:var(--text-dim);" }, children: [{ kind: "text" as const, value: "kind" }] },
          { kind: "node" as const, tag: "dd", attrs: { style: "margin:0;color:var(--text);" }, children: [{ kind: "text" as const, value: selected.kind }] },
          { kind: "node" as const, tag: "dt", attrs: { style: "color:var(--text-dim);" }, children: [{ kind: "text" as const, value: "path" }] },
          { kind: "node" as const, tag: "dd", attrs: { style: "margin:0;color:var(--text);" }, children: [{ kind: "text" as const, value: selected.path }] },
        ] },
      ] }]
    : [];
  const commits: ViewTree[] = model.kernel.branch.length > 0
    ? [{ kind: "node" as const, tag: "div", attrs: { "data-region": "history-commits", style: "margin-top:var(--space-5);" }, children: [
        { kind: "node" as const, tag: "h2", attrs: { style: "margin-bottom:var(--space-3);" }, children: [{ kind: "text" as const, value: "Commits" }] },
        ...model.kernel.branch.map((v) => ({ kind: "node" as const, tag: "div", attrs: { "data-version": v.id, style: "display:flex;align-items:center;gap:var(--space-3);padding:var(--space-2) 0;font-family:var(--font-mono);font-size:11px;border-bottom:1px solid var(--border);" }, children: [
          { kind: "node" as const, tag: "span", attrs: { style: "color:var(--accent);flex-shrink:0;" }, children: [{ kind: "text" as const, value: "◆" }] },
          { kind: "node" as const, tag: "span", attrs: { style: "color:var(--text);flex:1;" }, children: [{ kind: "text" as const, value: v.label }] },
          { kind: "node" as const, tag: "span", attrs: { style: "color:var(--text-faint);" }, children: [{ kind: "text" as const, value: v.opName }] },
        ] })),
      ] }]
    : [];
  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "History" }] },
    { kind: "node", tag: "p", attrs: { style: "color:var(--text-dim);margin-bottom:var(--space-5);font-size:13px;" }, children: [{ kind: "text", value: "Every event in the append-only log. Full traceability — every prompt, every generation, every diff. Infinite history." }] },
    { kind: "node", tag: "div", attrs: { style: "display:flex;gap:var(--space-3);margin-bottom:var(--space-5);align-items:center;" }, children: [
      { kind: "node", tag: "input", attrs: { "data-bind": "history-filter", placeholder: "Filter by path, writer, or kind…", value: model.historyFilter, style: "flex:1;font-family:inherit;font-size:13px;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-control);padding:var(--space-3) var(--space-4);outline:none;transition:border-color 90ms ease;" }, children: [] },
      { kind: "node", tag: "span", attrs: { style: "font-size:11px;color:var(--text-faint);font-family:var(--font-mono);" }, children: [{ kind: "text", value: `${filtered.length} events` }] },
    ] },
    { kind: "node", tag: "div", attrs: { "data-region": "history-list", style: "display:flex;flex-direction:column;gap:var(--space-2);margin-bottom:var(--space-5);" }, children: eventList },
    ...detail,
    ...commits,
  ];
}

// Brand marks for the compile targets — a monogram on the language's brand
// color. Rendered as a plain span (not SVG) so the ViewTree IR stays
// shell-agnostic: the same tree paints in a browser, a Tauri webview, or SSR.
const LOGO: Readonly<Record<TargetId, { readonly monogram: string; readonly brand: string }>> = {
  typescript: { monogram: "TS", brand: "#3178c6" },
  rust: { monogram: "Rs", brand: "#b7410e" },
  swift: { monogram: "Sw", brand: "#fa7343" },
  html: { monogram: "H", brand: "#e34f26" },
};

function languageLogo(id: TargetId): ViewTree {
  const logo = LOGO[id];
  return {
    kind: "node",
    tag: "span",
    attrs: {
      "data-logo": id,
      style: `display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;background:${logo.brand};color:#fff;font-size:10px;font-weight:700;font-family:var(--font-mono);flex-shrink:0;letter-spacing:-0.02em;`,
    },
    children: [{ kind: "text", value: logo.monogram }],
  };
}

function exportView(model: Model): readonly ViewTree[] {
  const outputs = compileAll(model.document);
  const selected = outputs.find((o) => o.target === model.exportTarget) ?? outputs[0]!;
  const tabs: ViewTree[] = TARGET_ORDER.map((id) => {
    const out = outputs.find((o) => o.target === id)!;
    const active = id === model.exportTarget;
    return {
      kind: "node" as const,
      tag: "button",
      attrs: {
        "data-action": "export-select",
        "data-target": id,
        "data-active": String(active),
        style: `display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-4);background:${active ? "var(--surface2)" : "transparent"};border:1px solid ${active ? "var(--accent)" : "var(--border)"};border-radius:var(--radius-control);cursor:pointer;font-size:12px;color:${active ? "var(--text)" : "var(--text-dim)"};`,
      },
      children: [languageLogo(id), { kind: "text" as const, value: out.name }],
    };
  });
  const headerChildren: ViewTree[] = [
    languageLogo(selected.target),
    { kind: "node" as const, tag: "span", attrs: { style: "font-size:12px;font-weight:600;" }, children: [{ kind: "text" as const, value: selected.name }] },
    { kind: "node" as const, tag: "span", attrs: { style: "margin-left:auto;font-family:var(--font-mono);font-size:10px;color:var(--text-faint);text-transform:lowercase;" }, children: [{ kind: "text" as const, value: `.${TARGETS[selected.target].extension}` }] },
  ];
  return [
    { kind: "node", tag: "h1", attrs: { style: "margin-bottom:var(--space-4);" }, children: [{ kind: "text", value: "Export" }] },
    { kind: "node", tag: "p", attrs: { style: "color:var(--text-dim);margin-bottom:var(--space-5);font-size:13px;" }, children: [{ kind: "text", value: "Compile the live document to a target language. The document is the truth — each tab is one projection." }] },
    { kind: "node", tag: "div", attrs: { "data-region": "export-tabs", style: "display:flex;gap:var(--space-2);flex-wrap:wrap;margin-bottom:var(--space-5);" }, children: tabs },
    { kind: "node", tag: "div", attrs: { "data-region": "export-output", style: "background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);overflow:hidden;" }, children: [
      { kind: "node", tag: "div", attrs: { style: "display:flex;align-items:center;gap:var(--space-3);padding:var(--space-3) var(--space-4);border-bottom:1px solid var(--border);" }, children: headerChildren },
      { kind: "node", tag: "pre", attrs: { style: "margin:0;padding:var(--space-5);white-space:pre-wrap;word-break:break-word;font-family:var(--font-mono);font-size:11px;line-height:1.7;color:var(--text);" }, children: [{ kind: "text", value: selected.source }] },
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
    { kind: "node", tag: "button", attrs: { "data-action": "undo", disabled: String(!model.kernel.canUndo) }, children: [{ kind: "text", value: "Undo" }] },
    { kind: "node", tag: "button", attrs: { "data-action": "redo", disabled: String(!model.kernel.canRedo) }, children: [{ kind: "text", value: "Redo" }] },
    { kind: "node", tag: "span", attrs: { "data-region": "backend" }, children: [{ kind: "text", value: model.kernelBackend }] },
    { kind: "node", tag: "span", attrs: { "data-region": "commits", style: "margin-left:auto;color:var(--text-faint);" }, children: [{ kind: "text", value: `${model.kernel.branch.length} commits` }] },
  ];
}
