// The formal IR — a categorical ADT for UI descriptions.
//
// This is the "categorical kernel": the single source of truth that compiles
// to multiple targets through pure morphisms. The IR is an algebraic data
// type (a category of UI descriptions); each compilation target is a functor
// from IR → Target. Compilation is total and deterministic — every IR node
// compiles to something, and the same IR always produces the same output.
//
// The IR never holds raw style values. Every color, spacing, radius, and
// typography reference is a *token name* — the design tokens are the single
// source of truth for visual values. This is what makes the IR portable:
// the same IR compiles to a dark or light surface by swapping the token
// resolution, not by changing the IR.

// ---------------------------------------------------------------------------
// Core node algebra — the IR is a discriminated union (sum type). Each variant
// is a product type of its fields. The union is closed: adding a node kind is
// a compile-everywhere event (the `never` guard in each functor forces it).
// ---------------------------------------------------------------------------

export type IRNode =
  | IRFrame
  | IRText
  | IRButton
  | IRImage
  | IRInput
  | IRSpacer
  | IRIcon
  | IRStack
  | IRGrid
  | IRSurface;

export interface IRDocument {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly root: IRNode;
}

/** Container — the most common node. Children laid out by `layout`. */
export interface IRFrame {
  readonly kind: "frame";
  readonly id: string;
  readonly layout: "stack" | "grid" | "absolute";
  readonly direction?: "row" | "column";
  readonly align?: "start" | "center" | "end" | "stretch";
  readonly justify?: "start" | "center" | "end" | "between" | "around";
  readonly gap?: TokenRef;
  readonly padding?: TokenRef;
  readonly children: readonly IRNode[];
  readonly style?: IRStyle;
}

export interface IRText {
  readonly kind: "text";
  readonly id: string;
  readonly content: string;
  readonly role?: "display" | "heading" | "subheading" | "body" | "caption" | "label";
  readonly weight?: "regular" | "medium" | "semibold" | "bold";
  readonly align?: "left" | "center" | "right";
  readonly color?: TokenRef;
}

export interface IRButton {
  readonly kind: "button";
  readonly id: string;
  readonly label: string;
  readonly variant?: "primary" | "secondary" | "ghost" | "danger";
  readonly size?: "sm" | "md" | "lg";
  readonly action?: string;
}

export interface IRImage {
  readonly kind: "image";
  readonly id: string;
  readonly src?: string;
  readonly alt?: string;
  readonly fit?: "cover" | "contain" | "fill";
  readonly width?: number;
  readonly height?: number;
}

export interface IRInput {
  readonly kind: "input";
  readonly id: string;
  readonly placeholder?: string;
  readonly label?: string;
  readonly type?: "text" | "email" | "password" | "number";
}

export interface IRSpacer {
  readonly kind: "spacer";
  readonly id: string;
  readonly size?: TokenRef;
}

export interface IRIcon {
  readonly kind: "icon";
  readonly id: string;
  readonly name: string;
  readonly size?: TokenRef;
}

export interface IRStack {
  readonly kind: "stack";
  readonly id: string;
  readonly direction: "row" | "column";
  readonly align?: "start" | "center" | "end" | "stretch";
  readonly justify?: "start" | "center" | "end" | "between" | "around";
  readonly gap?: TokenRef;
  readonly padding?: TokenRef;
  readonly children: readonly IRNode[];
}

export interface IRGrid {
  readonly kind: "grid";
  readonly id: string;
  readonly columns: number;
  readonly gap?: TokenRef;
  readonly padding?: TokenRef;
  readonly children: readonly IRNode[];
}

/**
 * NURBS surface — the precision tier of the detailness spectrum.
 *
 * A NURBS (Non-Uniform Rational B-Spline) surface is defined by:
 *   - A 2D grid of control points (each with x, y, z, w — w is the weight)
 *   - Two knot vectors (u and v directions)
 *   - Two polynomial degrees (u and v directions)
 *
 * The surface is evaluated using the Cox-de Boor recursion (in @valoric/geometry)
 * and tessellated to a triangle mesh for rendering.
 *
 * For HCI: the user manipulates sparse weighted handles; the dense surface is
 * always a derived fold. This is the geometry analog of state = fold(ledger).
 *
 * Blender is the authoring surface for these; Valoric owns the web emit.
 */
export interface IRSurfaceControlPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface IRSurface {
  readonly kind: "surface";
  readonly id: string;
  readonly degreeU: number;
  readonly degreeV: number;
  readonly knotsU: readonly number[];
  readonly knotsV: readonly number[];
  readonly controlPoints: readonly IRSurfaceControlPoint[];
  readonly segmentsU: number;
  readonly segmentsV: number;
}

// ---------------------------------------------------------------------------
// Style — every value is a token reference, never a raw hex/px. The token
// is resolved at compile time by the active theme. This is what makes the
// IR portable across themes.
// ---------------------------------------------------------------------------

/** A token reference — a name into the design token system, or a raw px number. */
export type TokenRef = string | number;

export interface IRStyle {
  readonly bg?: TokenRef;
  readonly fg?: TokenRef;
  readonly border?: TokenRef;
  readonly radius?: TokenRef;
  readonly shadow?: "sm" | "md" | "lg";
  readonly width?: number | "full";
  readonly height?: number | "full";
}

// ---------------------------------------------------------------------------
// Node kind registry — the closed set of kinds the system knows about.
// A new kind is added here, then every functor below handles it.
// ---------------------------------------------------------------------------

export type IRNodeKind = IRNode["kind"];

export const IR_KINDS: readonly IRNodeKind[] = [
  "frame", "text", "button", "image", "input", "spacer", "icon", "stack", "grid", "surface",
];

// ---------------------------------------------------------------------------
// IR → Kernel events morphism. Compiles the IR into a set of kernel events
// that the canvas renders. This is the "workspace projection" of the IR —
// the same IR that compiles to target source also drives the live canvas.
// ---------------------------------------------------------------------------

import type { KernelEvent } from "@valoric/kernel";

/**
 * Compile the IR document into kernel events for the canvas. Each node
 * becomes a set of `set` events at `node/<id>/<field>`. The canvas's
 * existing visual interpreter reads these back as visual elements.
 *
 * This is a pure morphism: IRDocument → KernelEvent[]. No kernel state,
 * no side effects — just a fold over the IR tree.
 */
export function irToEvents(doc: IRDocument): readonly Omit<KernelEvent, "seq" | "id">[] {
  const events: Omit<KernelEvent, "seq" | "id">[] = [];
  let counter = 0;

  function visit(node: IRNode): void {
    const seq = counter++;
    const base = `node/${node.id}`;

    switch (node.kind) {
      case "frame": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("frame") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.id) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/layout`, fields: { v: hash(node.layout) } });
        if (node.style?.bg) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/bg`, fields: { v: hash(String(node.style.bg)) } });
        if (node.style?.radius) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/radius`, fields: { v: hash(String(node.style.radius)) } });
        if (node.style?.width === "full") events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/w`, fields: { v: 800 } });
        else if (node.style?.width !== undefined) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/w`, fields: { v: Number(node.style.width) } });
        if (node.style?.height === "full") events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/h`, fields: { v: 600 } });
        else if (node.style?.height !== undefined) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/h`, fields: { v: Number(node.style.height) } });
        if (node.layout === "stack" && node.direction) {
          events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/direction`, fields: { v: hash(node.direction) } });
        }
        for (const child of node.children) visit(child);
        break;
      }
      case "text": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("text") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/text`, fields: { v: hash(node.content) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.content) } });
        if (node.role) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/role`, fields: { v: hash(node.role) } });
        if (node.weight) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/weight`, fields: { v: hash(node.weight) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/size`, fields: { v: textRoleToSize(node.role) } });
        break;
      }
      case "button": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("button") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/text`, fields: { v: hash(node.label) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.label) } });
        if (node.variant) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/variant`, fields: { v: hash(node.variant) } });
        if (node.action) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/action`, fields: { v: hash(node.action) } });
        break;
      }
      case "image": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("image") } });
        if (node.alt) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.alt) } });
        if (node.src) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/src`, fields: { v: hash(node.src) } });
        break;
      }
      case "input": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("input") } });
        if (node.label) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.label) } });
        if (node.placeholder) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/placeholder`, fields: { v: hash(node.placeholder) } });
        break;
      }
      case "spacer": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("spacer") } });
        if (node.size !== undefined) events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/size`, fields: { v: Number(node.size) } });
        break;
      }
      case "icon": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("icon") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.name) } });
        break;
      }
      case "stack": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("frame") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.id) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/layout`, fields: { v: hash("stack") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/direction`, fields: { v: hash(node.direction) } });
        for (const child of node.children) visit(child);
        break;
      }
      case "grid": {
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("frame") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.id) } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/layout`, fields: { v: hash("grid") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/columns`, fields: { v: node.columns } });
        for (const child of node.children) visit(child);
        break;
      }
      case "surface": {
        // NURBS surface — a 3D primitive. Emits a lightweight node marker;
        // the dense geometry is a fold over the control points in the
        // Three.js emit target, not a kernel event. The canvas renders it
        // in the 3D viewport, not the 2D workspace.
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/kind`, fields: { v: hash("surface") } });
        events.push({ t: seq, writer: "golem", kind: "set", path: `${base}/name`, fields: { v: hash(node.id) } });
        break;
      }
      default: {
        // Exhaustiveness guard — if a new node kind is added to the union
        // without a handler above, this is a compile error.
        const _exhaustive: never = node;
        throw new Error(`unhandled IR node kind: ${JSON.stringify(_exhaustive)}`);
      }
    }
  }

  visit(doc.root);
  return events;
}

function textRoleToSize(role?: IRText["role"]): number {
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

// ---------------------------------------------------------------------------
// IR JSON parsing — the boundary where LLM output becomes typed IR. This is
// the only place `as` is allowed (parse boundary, per CLAUDE.md §4).
// ---------------------------------------------------------------------------

export function parseIR(json: string): IRDocument {
  const raw = JSON.parse(json) as unknown;
  if (!isIRDocumentRaw(raw)) {
    throw new Error("IR parse: invalid document structure");
  }
  return raw as IRDocument;
}

function isIRDocumentRaw(x: unknown): x is IRDocument {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.title === "string" && isIRNodeRaw(r.root);
}

function isIRNodeRaw(x: unknown): x is IRNode {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r.kind === "string" && typeof r.id === "string" &&
    (r.kind === "frame" || r.kind === "text" || r.kind === "button" ||
     r.kind === "image" || r.kind === "input" || r.kind === "spacer" ||
     r.kind === "icon" || r.kind === "stack" || r.kind === "grid" ||
     r.kind === "surface");
}

// ---------------------------------------------------------------------------
// Deterministic string → i64 hash (shared with visual.ts).
// ---------------------------------------------------------------------------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >> 0;
}

// ---------------------------------------------------------------------------
// IR metadata helpers — used by the compilation targets to describe the
// generated UI.
// ---------------------------------------------------------------------------

export interface IRMetadata {
  readonly nodeCount: number;
  readonly kinds: readonly IRNodeKind[];
  readonly depth: number;
}

/** Compute metadata about an IR document — pure fold over the tree. */
export function irMetadata(doc: IRDocument): IRMetadata {
  const kinds = new Set<IRNodeKind>();
  let count = 0;
  let maxDepth = 0;

  function visit(node: IRNode, depth: number): void {
    count++;
    kinds.add(node.kind);
    if (depth > maxDepth) maxDepth = depth;
    const children = nodeChildren(node);
    for (const child of children) visit(child, depth + 1);
  }

  visit(doc.root, 1);
  return { nodeCount: count, kinds: [...kinds], depth: maxDepth };
}

function nodeChildren(node: IRNode): readonly IRNode[] {
  switch (node.kind) {
    case "frame": return node.children;
    case "stack": return node.children;
    case "grid": return node.children;
    default: return [];
  }
}
