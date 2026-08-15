// NURBS — Non-Uniform Rational B-Splines.
//
// This is the precision tier of the detailness spectrum. NURBS (Boeing/SDRC,
// ~1980s) add two things to Bézier curves:
//   1. WEIGHTS (rational): each control point has a w coordinate. When w=1,
//      the curve passes closer to that point. When w→∞, the point pulls the
//      curve toward itself. This is how a circle is represented exactly —
//      Bézier curves can't do that, NURBS can.
//   2. NON-UNIFORM KNOTS: the parameter space is divided by a knot vector
//      that lets you control where each control point has influence. This
//      lets a single NURBS curve contain both analytic (circle, plane) and
//      free-form patches.
//
// For HCI: the user manipulates sparse weighted handles; the dense curve/
// surface is always a derived fold. MIT CSAIL's NURBSforms (2017) made this
// physical — shape-memory alloy modules that hold NURBS curvature.
//
// The Cox-de Boor recursion evaluates the basis functions — it's the
// NURBS equivalent of de Casteljau for Bézier, but with knot spans.

import { type Vec2, type Vec3, type Vec4, v2, v3, v4 } from "./vec.js";
import { lerp } from "./lerp.js";

// ---------------------------------------------------------------------------
// NURBS Curves
// ---------------------------------------------------------------------------

/**
 * Evaluate a B-spline basis function using Cox-de Boor recursion.
 *
 * knots: the knot vector (non-decreasing sequence, length = n + degree + 1)
 * degree: the polynomial degree (1=linear, 2=quadratic, 3=cubic)
 * i: the basis function index (0..n-1)
 * t: the parameter value (within [knots[degree], knots[n]])
 *
 * Cox-de Boor is the workhorse:
 *   N(i, 0)(t) = 1 if knots[i] ≤ t < knots[i+1], else 0
 *   N(i, p)(t) = ((t - knots[i]) / (knots[i+p] - knots[i])) * N(i, p-1)(t)
 *              + ((knots[i+p+1] - t) / (knots[i+p+1] - knots[i+1])) * N(i+1, p-1)(t)
 *
 * For HCI: this is the "influence profile" of each handle — it says how much
 * each control point contributes at each parameter value.
 */
export function basisFunction(
  knots: readonly number[],
  degree: number,
  i: number,
  t: number
): number {
  // Base case: degree 0 — indicator function for the knot span.
  if (degree === 0) {
    return (t >= knots[i]! && t < knots[i + 1]!) ? 1 : 0;
  }
  // Handle the rightmost endpoint: include the last knot.
  if (i === knots.length - degree - 2 && t === knots[knots.length - 1]) {
    return 1;
  }

  const leftDenom = knots[i + degree]! - knots[i]!;
  const rightDenom = knots[i + degree + 1]! - knots[i + 1]!;

  let result = 0;

  // Left term: contribution from the left recursive call.
  if (leftDenom > 1e-10) {
    const left = (t - knots[i]!) / leftDenom * basisFunction(knots, degree - 1, i, t);
    result += left;
  }

  // Right term: contribution from the right recursive call.
  if (rightDenom > 1e-10) {
    const right = (knots[i + degree + 1]! - t) / rightDenom * basisFunction(knots, degree - 1, i + 1, t);
    result += right;
  }

  return result;
}

/**
 * Evaluate a NURBS curve at parameter t.
 *
 * controlPoints: array of Vec4 (x, y, z, w) — w is the weight.
 * knots: the knot vector (length = controlPoints.length + degree + 1).
 * degree: the polynomial degree.
 * t: the parameter value.
 *
 * NURBS formula: C(t) = Σ (N(i,p)(t) * w_i * P_i) / Σ (N(i,p)(t) * w_i)
 * This is the weighted average of control points, where weights are the
 * basis functions times the control point weights.
 */
export function nurbsCurvePoint(
  controlPoints: readonly Vec4[],
  knots: readonly number[],
  degree: number,
  t: number
): Vec3 {
  let x = 0, y = 0, z = 0, wSum = 0;

  for (let i = 0; i < controlPoints.length; i++) {
    const basis = basisFunction(knots, degree, i, t);
    const cp = controlPoints[i]!;
    const weightedBasis = basis * cp.w;

    x += weightedBasis * cp.x;
    y += weightedBasis * cp.y;
    z += weightedBasis * cp.z;
    wSum += weightedBasis;
  }

  // Project from homogeneous coordinates back to 3D.
  // wSum = 0 only when all basis functions are 0 (outside the knot range).
  if (wSum < 1e-10) return v3(0, 0, 0);

  const inv = 1 / wSum;
  return v3(x * inv, y * inv, z * inv);
}

/**
 * Tessellate a NURBS curve to a polyline.
 * Returns `segments + 1` points along the curve.
 */
export function tessellateNurbsCurve(
  controlPoints: readonly Vec4[],
  knots: readonly number[],
  degree: number,
  segments: number
): Vec3[] {
  const result: Vec3[] = [];
  const tMin = knots[degree]!;
  const tMax = knots[knots.length - degree - 1]!;

  for (let i = 0; i <= segments; i++) {
    const t = lerp(tMin, tMax, i / segments);
    result.push(nurbsCurvePoint(controlPoints, knots, degree, t));
  }

  return result;
}

// ---------------------------------------------------------------------------
// NURBS Surfaces
// ---------------------------------------------------------------------------

/**
 * Evaluate a NURBS surface at parameters (u, v).
 *
 * controlGrid: 2D array of Vec4 [uCount][vCount] — weighted control points.
 * knotsU: knot vector in the u direction.
 * knotsV: knot vector in the v direction.
 * degreeU: polynomial degree in u.
 * degreeV: polynomial degree in v.
 * u, v: surface parameters.
 *
 * Surface formula: S(u,v) = ΣΣ N(i,p)(u) * N(j,q)(v) * w_ij * P_ij / ΣΣ (basis * weight)
 * This is the tensor product of two NURBS curves — the 2D generalization.
 */
export function nurbsSurfacePoint(
  controlGrid: readonly (readonly Vec4[])[],
  knotsU: readonly number[],
  knotsV: readonly number[],
  degreeU: number,
  degreeV: number,
  u: number,
  v: number
): Vec3 {
  let x = 0, y = 0, z = 0, wSum = 0;

  for (let i = 0; i < controlGrid.length; i++) {
    const basisU = basisFunction(knotsU, degreeU, i, u);
    if (basisU < 1e-10) continue;

    for (let j = 0; j < controlGrid[i]!.length; j++) {
      const basisV = basisFunction(knotsV, degreeV, j, v);
      if (basisV < 1e-10) continue;

      const cp = controlGrid[i]![j]!;
      const weightedBasis = basisU * basisV * cp.w;

      x += weightedBasis * cp.x;
      y += weightedBasis * cp.y;
      z += weightedBasis * cp.z;
      wSum += weightedBasis;
    }
  }

  if (wSum < 1e-10) return v3(0, 0, 0);

  const inv = 1 / wSum;
  return v3(x * inv, y * inv, z * inv);
}

/**
 * Tessellate a NURBS surface to a triangle mesh.
 *
 * Returns a grid of points [segmentsU + 1][segmentsV + 1].
 * To render, connect adjacent points into quads, then split each quad into
 * two triangles.
 */
export function tessellateNurbsSurface(
  controlGrid: readonly (readonly Vec4[])[],
  knotsU: readonly number[],
  knotsV: readonly number[],
  degreeU: number,
  degreeV: number,
  segmentsU: number,
  segmentsV: number
): Vec3[][] {
  const tMinU = knotsU[degreeU]!;
  const tMaxU = knotsU[knotsU.length - degreeU - 1]!;
  const tMinV = knotsV[degreeV]!;
  const tMaxV = knotsV[knotsV.length - degreeV - 1]!;

  const grid: Vec3[][] = [];

  for (let i = 0; i <= segmentsU; i++) {
    const u = lerp(tMinU, tMaxU, i / segmentsU);
    const row: Vec3[] = [];
    for (let j = 0; j <= segmentsV; j++) {
      const v = lerp(tMinV, tMaxV, j / segmentsV);
      row.push(nurbsSurfacePoint(controlGrid, knotsU, knotsV, degreeU, degreeV, u, v));
    }
    grid.push(row);
  }

  return grid;
}

// ---------------------------------------------------------------------------
// Knot vector utilities
// ---------------------------------------------------------------------------

/**
 * Create a uniform open knot vector for NURBS.
 *
 * An open knot vector has `degree + 1` repeated knots at each end.
 * This makes the curve pass through the first and last control points
// — a property called "endpoint interpolation" that designers expect.
 *
 * count: number of control points.
 * degree: the polynomial degree.
 * Returns: knot vector of length count + degree + 1.
 */
export function uniformOpenKnots(count: number, degree: number): number[] {
  const knots: number[] = [];
  const n = count + degree + 1;

  for (let i = 0; i < n; i++) {
    if (i <= degree) {
      knots.push(0);
    } else if (i >= count) {
      knots.push(count - degree);
    } else {
      knots.push(i - degree);
    }
  }

  return knots;
}

/**
 * Create a uniform clamped knot vector with values in [0, 1].
 * Same as uniformOpenKnots but normalized to [0, 1].
 */
export function normalizedKnots(count: number, degree: number): number[] {
  const knots = uniformOpenKnots(count, degree);
  const max = knots[knots.length - 1]!;
  if (max === 0) return knots;
  return knots.map(k => k / max);
}

// ---------------------------------------------------------------------------
// Common NURBS shapes
// ---------------------------------------------------------------------------

/**
 * Generate control points for a NURBS circle of given radius.
 *
 * A circle cannot be represented exactly by a Bézier curve — only approximated.
 * NURBS can represent a circle exactly using quadratic basis functions
 * and carefully chosen weights (√2/2 for the diagonal control points).
 *
 * This is the canonical example of why NURBS > Bézier for precision work.
 */
export function nurbsCircle(radius: number, _segments = 8): {
  controlPoints: Vec4[];
  knots: number[];
  degree: number;
} {
  // For a full circle, we need at least 9 control points (quadratic NURBS).
  // The pattern is: 9 points, weights alternate between 1 and √2/2.
  const controlPoints: Vec4[] = [];
  const degree = 2;

  // 9 control points for a full circle (quadratic NURBS).
  // This is the standard NURBS circle representation from The NURBS Book.
  const w = Math.SQRT2 / 2; // ≈ 0.7071

  // Points go around the circle at 45° intervals.
  const positions: Vec2[] = [
    v2(radius, 0),
    v2(radius, radius),
    v2(0, radius),
    v2(-radius, radius),
    v2(-radius, 0),
    v2(-radius, -radius),
    v2(0, -radius),
    v2(radius, -radius),
    v2(radius, 0), // Close the circle (duplicate first point)
  ];

  // Weights: 1, w, 1, w, 1, w, 1, w, 1
  const weights = [1, w, 1, w, 1, w, 1, w, 1];

  for (let i = 0; i < 9; i++) {
    const p = positions[i]!;
    controlPoints.push(v4(p.x, p.y, 0, weights[i]!));
  }

  // Knot vector for a full circle: [0,0,0, 1,1, 2,2, 3,3, 4,4,4]
  // (clamped, degree 2, 9 control points → 12 knots)
  const knotValues = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4];

  return { controlPoints, knots: knotValues, degree };
}

/**
 * Generate a NURBS surface from a 2D grid of control points.
 * This is the factory for the "surface" node in the IR.
 */
export function createNurbsSurface(
  points: readonly { readonly x: number; readonly y: number; readonly z: number; readonly w: number }[],
  uCount: number,
  vCount: number,
  degreeU: number,
  degreeV: number
): {
  controlGrid: Vec4[][];
  knotsU: number[];
  knotsV: number[];
} {
  const controlGrid: Vec4[][] = [];
  const knotsU = uniformOpenKnots(uCount, degreeU);
  const knotsV = uniformOpenKnots(vCount, degreeV);

  for (let i = 0; i < uCount; i++) {
    const row: Vec4[] = [];
    for (let j = 0; j < vCount; j++) {
      const p = points[i * vCount + j]!;
      row.push(v4(p.x, p.y, p.z, p.w));
    }
    controlGrid.push(row);
  }

  return { controlGrid, knotsU, knotsV };
}
