// IR → ViewTree — renders a generated IR document as a structured view
// tree the DOM renderer paints. This is the "preview projection" of the
// IR: the same IR that compiles to target source drives the live canvas.
//
// Mapping is exhaustive over IRNode (the `never` guard forces it), so a
// new node kind is a compile-everywhere event — no silent drops.

import type { ViewTree } from "./view.js";
import type {
  IRDocument, IRNode, IRFrame, IRText, IRButton, IRImage,
  IRInput, IRStack, IRGrid, IRSpacer, IRIcon, IRStyle, TokenRef,
} from "./ir.js";

const SPACING = [0, 2, 4, 8, 12, 16, 24, 32] as const;

function spacing(prefix: string, v: TokenRef | undefined): string {
  if (v === undefined) return "";
  const n = typeof v === "number" ? v : 0;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < SPACING.length; i++) {
    const s = SPACING[i];
    if (s === undefined) continue;
    const d = Math.abs(n - s);
    if (d < bestDiff) { best = i; bestDiff = d; }
  }
  return `${prefix}${best}`;
}

function bgClass(tok: TokenRef | undefined): string {
  if (tok === undefined) return "";
  const t = String(tok);
  if (t === "bg") return "bg-bg";
  if (t === "surface") return "bg-surface";
  if (t === "surface2") return "bg-surface2";
  if (t === "surface3") return "bg-surface3";
  if (t === "accent") return "bg-accent";
  if (t === "accent-bg") return "bg-accent-bg";
  if (t === "danger" || t === "danger-bg") return "bg-danger-bg";
  if (t === "success" || t === "success-bg") return "bg-success-bg";
  return `bg-${t}`;
}

function radiusClass(tok: TokenRef | undefined): string {
  if (tok === undefined) return "";
  const t = String(tok);
  if (t === "sm") return "rounded-control";
  if (t === "md") return "rounded-card";
  if (t === "lg") return "rounded-panel";
  if (t === "full") return "rounded-pill";
  return `rounded-${t}`;
}

function textColor(tok: TokenRef | undefined): string {
  if (tok === undefined) return "";
  const t = String(tok);
  if (t === "text") return "text";
  if (t === "text-dim" || t === "dim") return "text-dim";
  if (t === "text-faint" || t === "faint") return "text-faint";
  if (t === "accent") return "text-accent";
  if (t === "danger") return "text-danger";
  if (t === "success") return "text-success";
  return `text-${t}`;
}

function inlineStyle(s: IRStyle): string {
  const p: string[] = [];
  if (s.width === "full") p.push("width:100%");
  else if (typeof s.width === "number") p.push(`width:${s.width}px`);
  if (s.height === "full") p.push("height:100%");
  else if (typeof s.height === "number") p.push(`height:${s.height}px`);
  return p.join(";");
}

function styleClasses(cls: string[], s: IRStyle): void {
  const b = bgClass(s.bg); if (b) cls.push(b);
  const r = radiusClass(s.radius); if (r) cls.push(r);
  if (s.shadow) cls.push(`shadow-${s.shadow}`);
}

export function irToViewTree(ir: IRDocument): ViewTree {
  return { kind: "node", tag: "div", attrs: { class: "ir-preview" }, children: [node(ir.root)] };
}

function node(n: IRNode): ViewTree {
  switch (n.kind) {
    case "frame": return frame(n);
    case "stack": return stack(n);
    case "grid": return grid(n);
    case "text": return text(n);
    case "button": return button(n);
    case "image": return image(n);
    case "input": return input(n);
    case "spacer": return spacer(n);
    case "icon": return icon(n);
    case "surface":
      return { kind: "node", tag: "div", attrs: { class: "surface-placeholder", title: `NURBS surface: ${n.id}` }, children: [{ kind: "node", tag: "span", attrs: { class: "surface-icon" }, children: [{ kind: "text", value: "◈" }] }, { kind: "node", tag: "span", attrs: { class: "surface-label" }, children: [{ kind: "text", value: ` ${n.id}` }] }] };
    default: { const _x: never = n; throw new Error(`unhandled IR: ${JSON.stringify(_x)}`); }
  }
}

function frame(f: IRFrame): ViewTree {
  const cls = ["flex", f.direction === "row" ? "flex-row" : "flex-col"];
  if (f.align) cls.push(`items-${f.align}`);
  if (f.justify) cls.push(`justify-${f.justify}`);
  const g = spacing("gap", f.gap); if (g) cls.push(g);
  const p = spacing("p", f.padding); if (p) cls.push(p);
  styleClasses(cls, f.style ?? {});
  const style = inlineStyle(f.style ?? {});
  return { kind: "node", tag: "div", attrs: { class: cls.join(" "), ...(style ? { style } : {}) }, children: f.children.map(node) };
}

function stack(s: IRStack): ViewTree {
  const cls = ["flex", s.direction === "row" ? "flex-row" : "flex-col"];
  if (s.align) cls.push(`items-${s.align}`);
  if (s.justify) cls.push(`justify-${s.justify}`);
  const g = spacing("gap", s.gap); if (g) cls.push(g);
  const p = spacing("p", s.padding); if (p) cls.push(p);
  return { kind: "node", tag: "div", attrs: { class: cls.join(" ") }, children: s.children.map(node) };
}

function grid(g: IRGrid): ViewTree {
  const cls = ["grid"];
  if (g.columns === 2) cls.push("grid-cols-2");
  else if (g.columns === 3) cls.push("grid-cols-3");
  else if (g.columns === 4) cls.push("grid-cols-4");
  const gapCls = spacing("gap", g.gap); if (gapCls) cls.push(gapCls);
  const p = spacing("p", g.padding); if (p) cls.push(p);
  return { kind: "node", tag: "div", attrs: { class: cls.join(" ") }, children: g.children.map(node) };
}

function text(t: IRText): ViewTree {
  const cls: string[] = [];
  switch (t.role) {
    case "display": cls.push("fs-display", "fw-bold"); break;
    case "heading": cls.push("fs-heading", "fw-semibold"); break;
    case "subheading": cls.push("fs-title", "fw-semibold"); break;
    case "body": cls.push("fs-body"); break;
    case "caption": cls.push("fs-caption"); break;
    case "label": cls.push("fs-label", "fw-medium"); break;
    default: cls.push("fs-body");
  }
  if (t.weight === "regular") cls.push("fw-regular");
  else if (t.weight === "medium") cls.push("fw-medium");
  else if (t.weight === "semibold") cls.push("fw-semibold");
  else if (t.weight === "bold") cls.push("fw-bold");
  if (t.align === "center") cls.push("tc");
  else if (t.align === "right") cls.push("tr");
  else cls.push("tl");
  const c = textColor(t.color); if (c) cls.push(c);
  const tag = t.role === "display" || t.role === "heading" ? "h2" : "p";
  return { kind: "node", tag, attrs: { class: cls.join(" ") }, children: [{ kind: "text", value: t.content }] };
}

function button(b: IRButton): ViewTree {
  const cls = ["btn"];
  if (b.variant === "primary") cls.push("btn-primary");
  else if (b.variant === "ghost") cls.push("btn-ghost");
  else if (b.variant === "danger") cls.push("btn-danger");
  if (b.size === "sm") cls.push("btn-sm");
  else if (b.size === "lg") cls.push("btn-lg");
  return { kind: "node", tag: "button", attrs: { class: cls.join(" ") }, children: [{ kind: "text", value: b.label }] };
}

function image(img: IRImage): ViewTree {
  const s = {
    ...(img.width !== undefined ? { width: img.width } : {}),
    ...(img.height !== undefined ? { height: img.height } : {}),
  } as IRStyle;
  const style = inlineStyle(s);
  return { kind: "node", tag: "img", attrs: { src: img.src ?? "", alt: img.alt ?? "", class: "rounded-card", ...(style ? { style } : {}) }, children: [] };
}

function input(i: IRInput): ViewTree {
  return { kind: "node", tag: "input", attrs: { type: i.type ?? "text", placeholder: i.placeholder ?? "", class: "input" }, children: [] };
}

function spacer(_s: IRSpacer): ViewTree {
  return { kind: "node", tag: "div", attrs: { class: "flex-1" }, children: [] };
}

function icon(i: IRIcon): ViewTree {
  return { kind: "node", tag: "span", attrs: { class: `icon icon-${i.name}` }, children: [] };
}
