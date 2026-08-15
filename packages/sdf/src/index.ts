// The SDF rendering engine — WebGL2-accelerated, resolution-independent
// shape rendering using Signed Distance Fields. This is the "gaming
// rendering" layer: GPU-accelerated, real-time anti-aliased shapes with
// drop shadows, gradients, and borders.

export { sdRoundRect, sdCircle, sdSegment, opUnion, opSubtract, opIntersect, opSmoothUnion } from "./sdf-primitives.js";
export { irToScene } from "./scene-builder.js";
export { SDFRenderer } from "./sdf-renderer.js";
export type { Scene, SceneNode, ShapeNode, TextNode, ImageNode, GroupNode, RGBA, BoxShadow } from "./scene-graph.js";
export { shape, text, group, image, scene } from "./scene-graph.js";
