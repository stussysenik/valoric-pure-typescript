// Scene graph — the data structure the SDF renderer draws.
//
// The scene graph is plain immutable data: nodes are either shapes (rounded
// rect, circle) or groups (with transforms). Each node carries visual
// properties (fill, border, shadow) that the shader consumes.
//
// This is the "rich rendering" layer: unlike the kernel's i64 event log,
// the scene graph preserves strings (text content, font names, token names),
// colors (as RGBA arrays), and transforms (as 3x3 matrices). The IR→scene
// builder is the morphism that lifts the IR's semantic description into
// this renderable space.
//
// Type structure: SceneNode is a discriminated union on `kind`. This lets
// TypeScript narrow `if (node.kind === "shape")` to `ShapeNode` without casts.

export interface RGBA {
  readonly r: number; // 0-1
  readonly g: number; // 0-1
  readonly b: number; // 0-1
  readonly a: number; // 0-1
}

export interface BoxShadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blur: number;
  readonly spread: number;
  readonly color: RGBA;
  readonly inset: boolean;
}

/** Base properties shared by every scene node. */
interface SceneNodeBase {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rotation: number; // radians
  readonly opacity: number;
  readonly shadow?: BoxShadow;
  readonly children: readonly SceneNode[];
}

export interface ShapeNode extends SceneNodeBase {
  readonly kind: "shape";
  readonly shape: "roundrect" | "circle" | "rect";
  readonly cornerRadius: number;
  readonly fill: RGBA | null;
  readonly border: { readonly color: RGBA; readonly width: number } | null;
  readonly gradient?: {
    readonly type: "linear" | "radial";
    readonly stops: ReadonlyArray<{ readonly pos: number; readonly color: RGBA }>;
    readonly angle: number; // radians for linear
  };
}

export interface TextNode extends SceneNodeBase {
  readonly kind: "text";
  readonly content: string;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: number; // 100-900
  readonly color: RGBA;
  readonly align: "left" | "center" | "right";
  readonly lineHeight: number;
}

export interface ImageNode extends SceneNodeBase {
  readonly kind: "image";
  readonly src: string;
  readonly fit: "cover" | "contain" | "fill";
}

export interface GroupNode extends SceneNodeBase {
  readonly kind: "group";
}

/** Discriminated union — the `kind` field selects the variant. */
export type SceneNode = ShapeNode | TextNode | ImageNode | GroupNode;

export type Scene = {
  readonly root: SceneNode;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
};

// Factory functions — each returns a fresh node (immutable data).

export function shape(partial: Partial<ShapeNode> & Pick<ShapeNode, "id" | "x" | "y" | "w" | "h">): ShapeNode {
  return {
    kind: "shape",
    shape: "roundrect",
    cornerRadius: 0,
    fill: null,
    border: null,
    rotation: 0,
    opacity: 1,
    children: [],
    ...partial,
  };
}

export function text(partial: Partial<TextNode> & Pick<TextNode, "id" | "x" | "y" | "content">): TextNode {
  return {
    kind: "text",
    w: 0,
    h: 0,
    fontFamily: "Inter, system-ui, sans-serif",
    fontSize: 14,
    fontWeight: 400,
    color: { r: 0, g: 0, b: 0, a: 1 },
    align: "left",
    lineHeight: 1.5,
    rotation: 0,
    opacity: 1,
    children: [],
    ...partial,
  };
}

export function group(partial: Partial<GroupNode> & Pick<GroupNode, "id" | "x" | "y" | "w" | "h">): GroupNode {
  return {
    kind: "group",
    rotation: 0,
    opacity: 1,
    children: [],
    ...partial,
  };
}

export function image(partial: Partial<ImageNode> & Pick<ImageNode, "id" | "x" | "y" | "w" | "h">): ImageNode {
  return {
    kind: "image",
    src: "",
    fit: "cover",
    rotation: 0,
    opacity: 1,
    children: [],
    ...partial,
  };
}

export function scene(root: SceneNode, width: number, height: number, dpr = 1): Scene {
  return { root, width, height, dpr };
}
