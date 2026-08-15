// Scene builder — the IR → Scene Graph morphism.
//
// This is the key insight: instead of routing IR through the kernel's i64
// event log (which hashes all string values into meaningless numbers), we
// build a rich scene graph directly from the IR document. The scene graph
// preserves strings, colors, and transforms — everything the SDF renderer
// needs to draw beautiful, resolution-independent UI.

import type {
  IRDocument, IRNode, IRFrame, IRText, IRButton, IRImage,
  IRInput, IRStack, IRGrid, IRSpacer, IRIcon, IRStyle, TokenRef,
} from "@valoric/core";
import { shape, text, scene, type ShapeNode, type TextNode, type Scene, type SceneNode, type RGBA } from "./scene-graph.js";

// Token resolution — maps design token names to concrete RGBA values.
// This is the "theme" layer: swapping themes is a data change, not a code change.

const COLOR_TOKENS: ReadonlyMap<string, RGBA> = new Map<string, RGBA>([
  ["bg", { r: 0.055, g: 0.055, b: 0.063, a: 1 }],
  ["surface", { r: 0.086, g: 0.086, b: 0.102, a: 1 }],
  ["surface2", { r: 0.118, g: 0.118, b: 0.141, a: 1 }],
  ["surface3", { r: 0.149, g: 0.149, b: 0.180, a: 1 }],
  ["text", { r: 0.929, g: 0.929, b: 0.941, a: 1 }],
  ["text-dim", { r: 0.604, g: 0.604, b: 0.651, a: 1 }],
  ["text-faint", { r: 0.388, g: 0.388, b: 0.431, a: 1 }],
  ["accent", { r: 0.361, g: 0.486, b: 1.0, a: 1 }],
  ["accent-hover", { r: 0.443, g: 0.573, b: 1.0, a: 1 }],
  ["danger", { r: 1.0, g: 0.361, b: 0.361, a: 1 }],
  ["success", { r: 0.400, g: 0.737, b: 0.412, a: 1 }],
  ["border", { r: 0.176, g: 0.176, b: 0.208, a: 1 }],
  ["border-strong", { r: 0.227, g: 0.227, b: 0.271, a: 1 }],
]);

function resolveColor(tok: TokenRef | undefined): RGBA | null {
  if (tok === undefined) return null;
  const t = String(tok);
  return COLOR_TOKENS.get(t) ?? null;
}

function resolveSpacing(v: TokenRef | undefined, fallback = 0): number {
  if (v === undefined) return fallback;
  if (typeof v === "number") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function resolveRadius(v: TokenRef | undefined, fallback = 0): number {
  if (v === undefined) return fallback;
  if (typeof v === "number") return v;
  const t = String(v);
  if (t === "sm") return 4;
  if (t === "md") return 6;
  if (t === "lg") return 8;
  if (t === "full") return 999;
  const n = Number(t);
  return Number.isFinite(n) ? n : fallback;
}

function styleToShape(s: IRStyle): Partial<ShapeNode> {
  return {
    cornerRadius: resolveRadius(s.radius),
    fill: resolveColor(s.bg),
    border: s.border ? { color: resolveColor(s.border) ?? { r: 0.2, g: 0.2, b: 0.25, a: 1 }, width: 1 } : null,
  };
}

/**
 * Build a scene graph from an IR document. This is the core morphism:
 * IRDocument → Scene. The scene graph preserves all rich data (text, colors,
 * transforms) that the kernel's i64 event log would hash away.
 */
export function irToScene(doc: IRDocument, width = 800, height = 600): Scene {
  const root = buildNode(doc.root, 0, 0, width, height);
  return scene(root, width, height);
}

function buildNode(node: IRNode, x: number, y: number, w: number, h: number): SceneNode {
  switch (node.kind) {
    case "frame": return frameToShape(node, x, y, w, h);
    case "stack": return stackToShape(node, x, y, w, h);
    case "grid": return gridToShape(node, x, y, w, h);
    case "text": return textToShape(node, x, y, w, h);
    case "button": return buttonToShape(node, x, y, w, h);
    case "image": return imageToShape(node, x, y, w, h);
    case "input": return inputToShape(node, x, y, w, h);
    case "spacer": return spacerToShape(node, x, y, w, h);
    case "icon": return iconToShape(node, x, y, w, h);
    case "surface":
      return shape({
        id: node.id,
        x, y, w, h,
        shape: "rect",
        cornerRadius: 4,
        fill: null,
        border: { color: { r: 0.4, g: 0.6, b: 1, a: 0.5 }, width: 1 },
      });
    default: {
      const _x: never = node;
      throw new Error(`unhandled IR node: ${JSON.stringify(_x)}`);
    }
  }
}

function frameToShape(f: IRFrame, x: number, y: number, w: number, h: number): ShapeNode {
  const padding = resolveSpacing(f.padding, 0);
  const gap = resolveSpacing(f.gap, 8);
  const children = layoutChildren(f.children, x + padding, y + padding, w - padding * 2, h - padding * 2, f.direction ?? "column", gap);
  return shape({
    id: f.id,
    x, y, w, h,
    shape: "roundrect",
    ...styleToShape(f.style ?? {}),
    children,
  });
}

function stackToShape(s: IRStack, x: number, y: number, w: number, h: number): ShapeNode {
  const padding = resolveSpacing(s.padding, 0);
  const gap = resolveSpacing(s.gap, 8);
  const children = layoutChildren(s.children, x + padding, y + padding, w - padding * 2, h - padding * 2, s.direction, gap);
  return shape({
    id: s.id,
    x, y, w, h,
    shape: "roundrect",
    cornerRadius: 0,
    fill: null,
    border: null,
    children,
  });
}

function gridToShape(g: IRGrid, x: number, y: number, w: number, h: number): ShapeNode {
  const padding = resolveSpacing(g.padding, 0);
  const gap = resolveSpacing(g.gap, 8);
  const cols = g.columns;
  const rows = Math.ceil(g.children.length / cols);
  const cellW = (w - padding * 2 - gap * (cols - 1)) / cols;
  const cellH = (h - padding * 2 - gap * (rows - 1)) / rows;
  const children = g.children.map((child, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return buildNode(child, x + padding + col * (cellW + gap), y + padding + row * (cellH + gap), cellW, cellH);
  });
  return shape({
    id: g.id,
    x, y, w, h,
    shape: "roundrect",
    cornerRadius: 0,
    fill: null,
    border: null,
    children,
  });
}

function layoutChildren(
  children: readonly IRNode[],
  x: number, y: number, w: number, h: number,
  direction: "row" | "column",
  gap: number,
): readonly SceneNode[] {
  if (children.length === 0) return [];
  const totalGap = gap * (children.length - 1);
  if (direction === "row") {
    const childW = (w - totalGap) / children.length;
    return children.map((child, i) => buildNode(child, x + i * (childW + gap), y, childW, h));
  } else {
    const childH = (h - totalGap) / children.length;
    return children.map((child, i) => buildNode(child, x, y + i * (childH + gap), w, childH));
  }
}

function textToShape(t: IRText, x: number, y: number, w: number, _h: number): TextNode {
  const fontSize = roleToSize(t.role);
  return text({
    id: t.id,
    x, y, w, h: fontSize * 1.5,
    content: t.content,
    fontSize,
    fontWeight: weightToNumber(t.weight),
    color: resolveColor(t.color) ?? COLOR_TOKENS.get("text")!,
    align: t.align ?? "left",
    lineHeight: 1.5,
  });
}

function buttonToShape(b: IRButton, x: number, y: number, w: number, h: number): ShapeNode {
  const variant = b.variant ?? "primary";
  const bg = variant === "primary" ? COLOR_TOKENS.get("accent")! :
    variant === "secondary" ? COLOR_TOKENS.get("surface2")! :
    variant === "danger" ? COLOR_TOKENS.get("danger")! :
    COLOR_TOKENS.get("surface")!;
  const fg = variant === "primary" ? { r: 1, g: 1, b: 1, a: 1 } : COLOR_TOKENS.get("text")!;
  return shape({
    id: b.id,
    x, y, w, h: h || 36,
    shape: "roundrect",
    cornerRadius: 6,
    fill: bg,
    border: null,
    children: [
      text({
        id: `${b.id}-label`,
        x: x + w / 2,
        y: y + (h || 36) / 2 - 8,
        w, h: 16,
        content: b.label,
        fontSize: 14,
        fontWeight: 600,
        color: fg,
        align: "center",
        lineHeight: 1.5,
      }),
    ],
  });
}

function imageToShape(img: IRImage, x: number, y: number, w: number, h: number): ShapeNode {
  return shape({
    id: img.id,
    x, y, w, h: h || 200,
    shape: "roundrect",
    cornerRadius: 8,
    fill: COLOR_TOKENS.get("surface2")!,
    border: null,
  });
}

function inputToShape(i: IRInput, x: number, y: number, w: number, h: number): ShapeNode {
  return shape({
    id: i.id,
    x, y, w, h: h || 40,
    shape: "roundrect",
    cornerRadius: 6,
    fill: COLOR_TOKENS.get("bg")!,
    border: { color: COLOR_TOKENS.get("border")!, width: 1 },
    children: i.placeholder ? [
      text({
        id: `${i.id}-placeholder`,
        x: x + 12,
        y: y + (h || 40) / 2 - 7,
        w: w - 24,
        h: 14,
        content: i.placeholder,
        fontSize: 14,
        fontWeight: 400,
        color: COLOR_TOKENS.get("text-faint")!,
        align: "left",
        lineHeight: 1.5,
      }),
    ] : [],
  });
}

function spacerToShape(_s: IRSpacer, x: number, y: number, w: number, h: number): ShapeNode {
  return shape({
    id: _s.id,
    x, y, w, h,
    shape: "rect",
    cornerRadius: 0,
    fill: null,
    border: null,
  });
}

function iconToShape(i: IRIcon, x: number, y: number, _w: number, _h: number): ShapeNode {
  return shape({
    id: i.id,
    x, y, w: 24, h: 24,
    shape: "circle",
    cornerRadius: 12,
    fill: COLOR_TOKENS.get("text-faint")!,
    border: null,
  });
}

function roleToSize(role?: IRText["role"]): number {
  switch (role) {
    case "display": return 32;
    case "heading": return 24;
    case "subheading": return 18;
    case "body": return 14;
    case "caption": return 11;
    case "label": return 12;
    default: return 14;
  }
}

function weightToNumber(w?: IRText["weight"]): number {
  switch (w) {
    case "regular": return 400;
    case "medium": return 500;
    case "semibold": return 600;
    case "bold": return 700;
    default: return 400;
  }
}
