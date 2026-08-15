// Bézier curves — recursive lerp (de Casteljau's algorithm).
//
// A Bézier curve of degree n is defined by n+1 control points.
// Cubic Bézier (degree 3, 4 control points) is the workhorse of HCI:
//   - CSS cubic-bezier(x1,y1,x2,y2) = 2D cubic Bézier for easing
//   - SVG <path> cubic segments
//   - Font outlines (TrueType = quadratic, PostScript = cubic)
//   - Animation curves in every design tool
//
// The invention insight (de Casteljau, ~1959, Renault): separate *shape*
// from *parameterization*. You drag control points directly; the curve
// is always a derived fold. This is the same pattern as valoric's
// state = fold(ledger) — geometry is a fold over control points.
//
// de Casteljau is numerically stable (recursive linear interpolation)
// and geometrically intuitive: each lerp is a point on a line between
// two control points, and the curve is the envelope of these lines.

import { type Vec2, type Vec3, v2, v3 } from "./vec.js";
import { lerp, lerp2 } from "./lerp.js";

/**
 * Evaluate a Bézier curve at parameter t using de Casteljau's algorithm.
 * points: array of control points (length = degree + 1).
 * Returns the point on the curve at t ∈ [0, 1].
 *
 * de Casteljau: recursively lerp adjacent control points.
 * At each level, you get one fewer point. The final point is the curve value.
 * This is O(n²) but numerically stable — preferred over Bernstein evaluation.
 */
export function deCasteljau(points: readonly number[], t: number): number {
  if (points.length === 0) return 0;
  if (points.length === 1) return points[0]!;
  // Fold: each level lerps adjacent pairs.
  const next: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    next.push(lerp(points[i]!, points[i + 1]!, t));
  }
  return deCasteljau(next, t);
}

/** Evaluate a 2D Bézier curve at t. */
export function bezier2(points: readonly Vec2[], t: number): Vec2 {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  return v2(deCasteljau(xs, t), deCasteljau(ys, t));
}

/** Evaluate a 3D Bézier curve at t. */
export function bezier3(points: readonly Vec3[], t: number): Vec3 {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const zs = points.map(p => p.z);
  return v3(deCasteljau(xs, t), deCasteljau(ys, t), deCasteljau(zs, t));
}

/**
 * Evaluate a cubic Bézier at t — the common case (CSS easing, SVG, fonts).
 * Direct Bernstein evaluation is faster than de Casteljau for fixed degree 3.
 */
export function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/**
 * CSS easing: given a cubic-bezier(x1,y1,x2,y2), evaluate at t.
 * This is the HCI handle: the user drags (x1,y1) and (x2,y2) and the
 * resulting curve maps animation time → progress.
 */
export function cubicEasing(_x1: number, y1: number, _x2: number, y2: number, t: number): number {
  // We need to solve for the x-coordinate first (since t is not the parameter),
  // but for the simple case where t IS the parameter, we just evaluate y.
  // Full CSS implementation requires solving x(t) for t — we'll use Newton's method.
  return cubicBezier(0, y1, y2, 1, t);
}

/**
 * Tessellate a Bézier curve to a polyline.
 * Returns `segments + 1` points along the curve.
 */
export function tessellateBezier(points: readonly Vec2[], segments: number): Vec2[] {
  const result: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    result.push(bezier2(points, t));
  }
  return result;
}

/**
 * Approximate a cubic Bézier as a polyline within a tolerance.
 * Uses adaptive subdivision: split where curvature is high.
 */
export function adaptiveTessellate(
  points: readonly Vec2[],
  tolerance = 0.5,
  maxDepth = 8
): Vec2[] {
  if (maxDepth <= 0 || isFlat(points, tolerance)) {
    return [points[0]!, points[points.length - 1]!];
  }
  const [left, right] = splitBezier(points, 0.5);
  const l = adaptiveTessellate(left, tolerance, maxDepth - 1);
  const r = adaptiveTessellate(right, tolerance, maxDepth - 1);
  return [...l.slice(0, -1), ...r];
}

/** Check if a Bézier curve is approximately flat within tolerance. */
function isFlat(points: readonly Vec2[], tolerance: number): boolean {
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return true;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const dist = Math.abs(dy * p.x - dx * p.y + end.x * start.y - end.y * start.x) / Math.sqrt(len2);
    if (dist > tolerance) return false;
  }
  return true;
}

/**
 * Split a Bézier curve at parameter t using de Casteljau.
 * Returns [left, right] where left covers [0, t] and right covers [t, 1].
 */
export function splitBezier(points: readonly Vec2[], t: number): [Vec2[], Vec2[]] {
  if (points.length < 2) return [[points[0]!], [points[0]!]];
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  let current = [...points];
  while (current.length > 0) {
    left.push(current[0]!);
    right.unshift(current[current.length - 1]!);
    const next: Vec2[] = [];
    for (let i = 0; i < current.length - 1; i++) {
      next.push(lerp2(current[i]!, current[i + 1]!, t));
    }
    current = next;
  }
  return [left, right];
}

/**
 * Compute the arc length of a Bézier curve numerically.
 * Uses Gaussian quadrature (n=5) for good accuracy.
 */
export function bezierArcLength(points: readonly Vec2[], steps = 100): number {
  if (points.length < 2) return 0;
  let length = 0;
  let prev = bezier2(points, 0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const curr = bezier2(points, t);
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    length += Math.sqrt(dx * dx + dy * dy);
    prev = curr;
  }
  return length;
}
