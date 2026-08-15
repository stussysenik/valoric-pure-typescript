// Signed Distance Field (SDF) rendering engine — pure TypeScript, WebGL2.
//
// This is the "gaming rendering" layer: GPU-accelerated, resolution-independent
// shape rendering using fragment-shader SDF evaluation. Every shape is a
// distance function evaluated per-pixel — crisp edges at any zoom, real-time
// anti-aliasing via smoothstep, drop shadows and inner glows for free.
//
// Architecture:
//   SceneGraph → SceneBuilder → SDFRenderer (WebGL2) → Canvas
//
// The renderer is batch-aware: it groups draw calls by shader/program to
// minimize state changes. The scene graph is plain data — immutable, cloneable,
// serializable — so the engine stays UI-framework-agnostic.

// =============================================================================
// SDF PRIMITIVES — the distance functions the fragment shader evaluates.
// Each returns the signed distance from point p to the shape boundary.
// Negative = inside, positive = outside, zero = on the edge.
// =============================================================================

/** Signed distance to a rounded rectangle centered at origin. */
export function sdRoundRect(p: [number, number], size: [number, number], radius: number): number {
  const b: [number, number] = [size[0] * 0.5, size[1] * 0.5];
  const r = Math.min(radius, Math.min(b[0], b[1]));
  const qx = Math.abs(p[0]) - b[0] + r;
  const qy = Math.abs(p[1]) - b[1] + r;
  return Math.min(Math.max(qx, qy), 0.0) + Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) - r;
}

/** Signed distance to a circle centered at origin. */
export function sdCircle(p: [number, number], radius: number): number {
  return Math.sqrt(p[0] ** 2 + p[1] ** 2) - radius;
}

/** Signed distance to a line segment from a to b. */
export function sdSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const pax = p[0] - a[0];
  const pay = p[1] - a[1];
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Union of two SDFs (min). */
export function opUnion(d1: number, d2: number): number {
  return Math.min(d1, d2);
}

/** Subtraction of d2 from d1. */
export function opSubtract(d1: number, d2: number): number {
  return Math.max(d1, -d2);
}

/** Intersection of two SDFs. */
export function opIntersect(d1: number, d2: number): number {
  return Math.max(d1, d2);
}

/** Smooth minimum for blending shapes. */
export function opSmoothUnion(d1: number, d2: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (d2 - d1) / k));
  return d2 * (1 - h) + d1 * h - k * h * (1 - h);
}
