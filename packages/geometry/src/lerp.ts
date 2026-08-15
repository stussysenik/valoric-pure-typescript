// Linear interpolation — the base of the detailness spectrum.
//
// lerp(a, b, t) = a + t(b - a), t ∈ [0, 1]
//
// This is the simplest interpolation: constant velocity between two points.
// Every curve in the spectrum is built from lerps:
//   - Bézier = recursive lerp (de Casteljau)
//   - NURBS = weighted lerp with knot-vector parameterization
//
// For HCI, lerp is the "slider" primitive: one parameter, one value.
// The animation easing in CSS (cubic-bezier) is a Bézier — recursive lerp.
// The precision of NURBS is weighted lerp with non-uniform knots.

import { type Vec2, type Vec3, v2, v3 } from "./vec.js";

/** Scalar linear interpolation. t=0 → a, t=1 → b. */
export function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

/** Inverse lerp: given x between a and b, return t. */
export function inverseLerp(a: number, b: number, x: number): number {
  if (b - a === 0) return 0;
  return (x - a) / (b - a);
}

/** Remap x from [inMin, inMax] to [outMin, outMax]. */
export function remap(x: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  const t = inverseLerp(inMin, inMax, x);
  return lerp(outMin, outMax, t);
}

/** Clamp x to [min, max]. */
export function clamp(x: number, min: number, max: number): number {
  return Math.min(Math.max(x, min), max);
}

/** Smoothstep easing — Hermite interpolation, the "natural" lerp. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp(inverseLerp(edge0, edge1, x), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 2D linear interpolation between points. */
export function lerp2(a: Vec2, b: Vec2, t: number): Vec2 {
  return v2(lerp(a.x, b.x, t), lerp(a.y, b.y, t));
}

/** 3D linear interpolation between points. */
export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

/** Catmull-Rom interpolation between p1 and p2, using p0 and p3 as tangents. */
export function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/** Linear interpolation of an angle (shortest path). */
export function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return a + diff * t;
}
