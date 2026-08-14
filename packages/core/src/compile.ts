// The compilation seam — a pure fold over the folded document that emits
// target-language source. It says nothing about HOW the source leaves the
// app (download, copy, save); it only says WHAT: KernelState → source for a
// given target. Each target is a plug-in (the seam); adding a language means
// adding a CompileTarget, never touching the fold. This is the "export
// compilation modes" surface: the document is the truth, these are its
// projections.

import { interpretAsVisual, type VisualElement } from "./visual.js";

export interface CompiledOutput {
  readonly target: TargetId;
  readonly name: string;
  readonly source: string;
}

export interface CompileTarget {
  readonly id: TargetId;
  readonly name: string;
  /** File extension for the emitted source (no dot). */
  readonly extension: string;
  /** Compile the document's visual nodes into this target's source text. */
  readonly compile: (nodes: VisualElement[]) => string;
}

export type TargetId = "typescript" | "rust" | "swift" | "html";

/** Sanitize a node id into a valid identifier for any of the targets. */
function ident(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_]/g, "_");
  return /^[a-zA-Z]/.test(safe) ? safe : `_${safe}`;
}

function escapeStr(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const TYPE_SCRIPT: CompileTarget = {
  id: "typescript",
  name: "TypeScript",
  extension: "ts",
  compile(nodes) {
    if (nodes.length === 0) return "// Compiled from Valoric document — no nodes.\n";
    const interfaces = nodes
      .map((n) => `export interface ${ident(n.id)} {\n  kind: "${escapeStr(n.kind)}";\n  x: number;\n  y: number;\n  w: number;\n  h: number;\n  label: string;\n  fontSize: number;\n}`)
      .join("\n\n");
    const scene = nodes
      .map((n) => `  "${escapeStr(n.id)}": ${ident(n.id)} { kind: "${escapeStr(n.kind)}", x: ${n.x}, y: ${n.y}, w: ${n.w}, h: ${n.h}, label: "${escapeStr(n.label)}", fontSize: ${n.fontSize} },`)
      .join("\n");
    return `// Compiled from Valoric document — ${nodes.length} node(s)\n\n${interfaces}\n\nexport const scene = {\n${scene}\n} as const;\n`;
  },
};

const RUST: CompileTarget = {
  id: "rust",
  name: "Rust",
  extension: "rs",
  compile(nodes) {
    if (nodes.length === 0) return "// Compiled from Valoric document — no nodes.\n";
    const body = nodes
      .map((n) => `    Node { kind: "${escapeStr(n.kind)}".into(), x: ${n.x}, y: ${n.y}, w: ${n.w}, h: ${n.h}, label: "${escapeStr(n.label)}".into(), font_size: ${n.fontSize} },`)
      .join("\n");
    return `// Compiled from Valoric document — ${nodes.length} node(s)\n\n#[derive(Debug)]\npub struct Node {\n    pub kind: String,\n    pub x: i64,\n    pub y: i64,\n    pub w: i64,\n    pub h: i64,\n    pub label: String,\n    pub font_size: i64,\n}\n\npub fn scene() -> Vec<Node> {\n    vec![\n${body}\n    ]\n}\n`;
  },
};

const SWIFT: CompileTarget = {
  id: "swift",
  name: "Swift",
  extension: "swift",
  compile(nodes) {
    if (nodes.length === 0) return "// Compiled from Valoric document — no nodes.\n";
    const body = nodes
      .map((n) => `    Node(kind: "${escapeStr(n.kind)}", x: ${n.x}, y: ${n.y}, w: ${n.w}, h: ${n.h}, label: "${escapeStr(n.label)}", fontSize: ${n.fontSize})`)
      .join(",\n");
    return `// Compiled from Valoric document — ${nodes.length} node(s)\n\nstruct Node {\n    let kind: String\n    let x: Int\n    let y: Int\n    let w: Int\n    let h: Int\n    let label: String\n    let fontSize: Int\n}\n\nlet scene: [Node] = [\n${body}\n]\n`;
  },
};

const HTML: CompileTarget = {
  id: "html",
  name: "HTML",
  extension: "html",
  compile(nodes) {
    if (nodes.length === 0) return "<!-- Compiled from Valoric document  -->\n<div class=\"scene\"></div>\n";
    const body = nodes
      .map((n) => `  <div style="position:absolute;left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;display:flex;align-items:center;justify-content:center;background:#17171c;border:1px solid #2c2c35;border-radius:4px;color:#ededf0;font-size:${Math.max(11, n.fontSize)}px;">${escapeHtml(n.label)}</div>`)
      .join("\n");
    return `<!-- Compiled from Valoric document — ${nodes.length} node(s) -->\n<div class="scene" style="position:relative;width:100%;height:100%;">\n${body}\n</div>\n`;
  },
};

export const TARGETS: Readonly<Record<TargetId, CompileTarget>> = {
  typescript: TYPE_SCRIPT,
  rust: RUST,
  swift: SWIFT,
  html: HTML,
};

export const TARGET_ORDER: readonly TargetId[] = ["typescript", "rust", "swift", "html"];

/** Compile the document into every target's source. Pure. */
export function compileAll(state: import("@valoric/kernel").KernelState): readonly CompiledOutput[] {
  const nodes = interpretAsVisual(state, null);
  return TARGET_ORDER.map((id) => {
    const t = TARGET_TARGETS[id];
    return { target: id, name: t.name, source: t.compile(nodes) };
  });
}

// Local alias keeps the map-read narrow (noUncheckedIndexedAccess).
const TARGET_TARGETS: Readonly<Record<TargetId, CompileTarget>> = TARGETS;

/** Compile the document into a single target's source. Pure. */
export function compileTo(
  state: import("@valoric/kernel").KernelState,
  target: TargetId,
): CompiledOutput {
  const t = TARGET_TARGETS[target];
  const nodes = interpretAsVisual(state, null);
  return { target, name: t.name, source: t.compile(nodes) };
}
