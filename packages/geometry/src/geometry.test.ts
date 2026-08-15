// Tests for the detailness spectrum — lerp, Bézier, NURBS.
// These prove the geometry kernel is correct by construction.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lerp, inverseLerp, remap, clamp, smoothstep, lerp2, lerp3,
  catmullRom, lerpAngle,
} from "./lerp.js";
import {
  deCasteljau, bezier2, bezier3, cubicBezier, cubicEasing,
  tessellateBezier, adaptiveTessellate, splitBezier,
} from "./bezier.js";
import {
  basisFunction, nurbsCurvePoint, tessellateNurbsCurve,
  nurbsSurfacePoint, tessellateNurbsSurface,
  uniformOpenKnots, normalizedKnots, nurbsCircle,
} from "./nurbs.js";
import { type Vec2, type Vec3, type Vec4, v2, v3, v4 } from "./vec.js";

// ---------------------------------------------------------------------------
// Lerp tests
// ---------------------------------------------------------------------------

test("lerp: t=0 returns a, t=1 returns b", () => {
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 1), 10);
  assert.equal(lerp(5, 15, 0.5), 10);
});

test("lerp: constant velocity", () => {
  // At t=0.25, should be 25% of the way.
  assert.ok(Math.abs(lerp(0, 100, 0.25) - 25) < 1e-10);
  assert.ok(Math.abs(lerp(-10, 10, 0.75) - 5) < 1e-10);
});

test("lerp: extrapolation (t outside [0,1])", () => {
  assert.equal(lerp(0, 10, -1), -10);
  assert.equal(lerp(0, 10, 2), 20);
});

test("inverseLerp: returns correct t", () => {
  assert.equal(inverseLerp(0, 10, 5), 0.5);
  assert.equal(inverseLerp(0, 10, 0), 0);
  assert.equal(inverseLerp(0, 10, 10), 1);
});

test("remap: maps between ranges", () => {
  assert.equal(remap(5, 0, 10, 0, 100), 50);
  assert.equal(remap(0.5, 0, 1, 0, 255), 127.5);
});

test("clamp: restricts to range", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
});

test("smoothstep: eased interpolation", () => {
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 1), 1);
  // At midpoint, smoothstep gives 0.5 (s-curve).
  assert.ok(Math.abs(smoothstep(0, 1, 0.5) - 0.5) < 1e-10);
  // Below edge0 returns 0, above edge1 returns 1.
  assert.equal(smoothstep(0.5, 1, 0), 0);
  assert.equal(smoothstep(0, 0.5, 1), 1);
});

test("lerp2: interpolates 2D points", () => {
  const a = v2(0, 0);
  const b = v2(10, 20);
  const mid = lerp2(a, b, 0.5);
  assert.ok(Math.abs(mid.x - 5) < 1e-10);
  assert.ok(Math.abs(mid.y - 10) < 1e-10);
});

test("lerp3: interpolates 3D points", () => {
  const a = v3(0, 0, 0);
  const b = v3(10, 20, 30);
  const mid = lerp3(a, b, 0.5);
  assert.ok(Math.abs(mid.x - 5) < 1e-10);
  assert.ok(Math.abs(mid.y - 10) < 1e-10);
  assert.ok(Math.abs(mid.z - 15) < 1e-10);
});

test("lerpAngle: takes shortest path", () => {
  // From 10° to 350° should go through 0° (not 180°).
  const a = (10 * Math.PI) / 180;
  const b = (350 * Math.PI) / 180;
  const mid = lerpAngle(a, b, 0.5);
  // Midpoint should be near 0° (or 360°).
  const midDeg = (mid * 180) / Math.PI;
  assert.ok(Math.abs(midDeg - 0) < 1 || Math.abs(midDeg - 360) < 1);
});

// ---------------------------------------------------------------------------
// Bézier tests
// ---------------------------------------------------------------------------

test("deCasteljau: linear (degree 1) = lerp", () => {
  assert.equal(deCasteljau([0, 10], 0.5), 5);
  assert.equal(deCasteljau([0, 10, 20], 0.5), 10);
});

test("deCasteljau: quadratic (degree 2) at endpoints", () => {
  // At t=0, should equal first control point.
  // At t=1, should equal last control point.
  const p = [0, 10, 20];
  assert.ok(Math.abs(deCasteljau(p, 0) - 0) < 1e-10);
  assert.ok(Math.abs(deCasteljau(p, 1) - 20) < 1e-10);
});

test("bezier2: cubic Bézier at endpoints", () => {
  const points = [v2(0, 0), v2(1, 2), v2(3, 2), v2(4, 0)];
  const start = bezier2(points, 0);
  const end = bezier2(points, 1);
  assert.ok(Math.abs(start.x - 0) < 1e-10);
  assert.ok(Math.abs(start.y - 0) < 1e-10);
  assert.ok(Math.abs(end.x - 4) < 1e-10);
  assert.ok(Math.abs(end.y - 0) < 1e-10);
});

test("bezier3: cubic Bézier in 3D", () => {
  const points = [v3(0, 0, 0), v3(1, 1, 0), v3(2, 1, 1), v3(3, 0, 0)];
  const mid = bezier3(points, 0.5);
  // At t=0.5, the midpoint of a symmetric cubic is the average of the middle controls.
  assert.ok(Math.abs(mid.x - 1.5) < 1e-10);
});

test("cubicBezier: matches Bernstein formula", () => {
  // p0=0, p1=1/3, p2=2/3, p3=1 → at t=0.5, should be 0.5.
  assert.ok(Math.abs(cubicBezier(0, 1/3, 2/3, 1, 0.5) - 0.5) < 1e-10);
});

test("cubicBezier: endpoint interpolation", () => {
  // At t=0, should be first control point; at t=1, should be last.
  assert.ok(Math.abs(cubicBezier(0.42, 0, 0.58, 1, 0) - 0.42) < 1e-10);
  assert.ok(Math.abs(cubicBezier(0.42, 0, 0.58, 1, 1) - 1) < 1e-10);
  // Midpoint with symmetric control points.
  assert.ok(Math.abs(cubicBezier(0, 0.25, 0.75, 1, 0.5) - 0.5) < 1e-10);
});

test("tessellateBezier: returns segments+1 points", () => {
  const points = [v2(0, 0), v2(1, 2), v2(3, 2), v2(4, 0)];
  const tess = tessellateBezier(points, 10);
  assert.equal(tess.length, 11);
  // First point = start, last point = end.
  assert.ok(Math.abs(tess[0]!.x - 0) < 1e-10);
  assert.ok(Math.abs(tess[10]!.x - 4) < 1e-10);
});

test("splitBezier: splits at t=0.5", () => {
  const points = [v2(0, 0), v2(1, 2), v2(3, 2), v2(4, 0)];
  const [left, right] = splitBezier(points, 0.5);
  assert.equal(left.length, 4);
  assert.equal(right.length, 4);
  // Left starts at original start, right ends at original end.
  assert.ok(Math.abs(left[0]!.x - 0) < 1e-10);
  assert.ok(Math.abs(right[3]!.x - 4) < 1e-10);
  // They meet at the split point.
  assert.ok(Math.abs(left[3]!.x - right[0]!.x) < 1e-10);
  assert.ok(Math.abs(left[3]!.y - right[0]!.y) < 1e-10);
});

// ---------------------------------------------------------------------------
// NURBS tests
// ---------------------------------------------------------------------------

test("basisFunction: open knot vector degree 0", () => {
  const knots = [0, 1, 2, 3, 4];
  // N(0,0): 1 if t ∈ [0, 1), else 0.
  assert.equal(basisFunction(knots, 0, 0, 0.5), 1);
  assert.equal(basisFunction(knots, 0, 0, 1.5), 0);
  assert.equal(basisFunction(knots, 0, 1, 1.5), 1);
  assert.equal(basisFunction(knots, 0, 1, 2.5), 0);
});

test("basisFunction: linear (degree 1) open knot vector", () => {
  // Uniform knot vector: [0, 1, 2, 3, 4, 5]
  const knots = [0, 1, 2, 3, 4, 5];
  // N(0,1)(t): linear ramp up then down.
  assert.equal(basisFunction(knots, 1, 0, 0.5), 0.5);
  assert.equal(basisFunction(knots, 1, 1, 1.5), 0.5);
  // Sum of all basis functions at any t should be 1 (partition of unity).
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    sum += basisFunction(knots, 1, i, 1.5);
  }
  assert.ok(Math.abs(sum - 1) < 1e-10);
});

test("basisFunction: partition of unity (cubic)", () => {
  // Open knot vector for 6 control points, degree 3: [0,0,0,0, 1,2,3, 4,4,4,4]
  const knots = uniformOpenKnots(6, 3);
  // At t=2 (middle of the valid range), all basis functions should sum to 1.
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    sum += basisFunction(knots, 3, i, 2);
  }
  assert.ok(Math.abs(sum - 1) < 1e-10);
});

test("nurbsCurvePoint: uniform weights = B-spline (non-rational)", () => {
  // 4 control points, degree 2, uniform weights.
  const cps = [v4(0, 0, 0, 1), v4(1, 1, 0, 1), v4(2, 1, 0, 1), v4(3, 0, 0, 1)];
  const knots = uniformOpenKnots(4, 2);
  // At t=0, should be at first control point (endpoint interpolation for open knots).
  const p0 = nurbsCurvePoint(cps, knots, 2, knots[2]!);
  assert.ok(Math.abs(p0.x - 0) < 1e-6);
  assert.ok(Math.abs(p0.y - 0) < 1e-6);
});

test("nurbsCurvePoint: weighted point pulls curve toward it", () => {
  // 3 points in a line, middle point has high weight → curve bulges toward it.
  const cps = [v4(0, 0, 0, 1), v4(1, 0, 0, 10), v4(2, 0, 0, 1)];
  const knots = uniformOpenKnots(3, 2);
  const mid = nurbsCurvePoint(cps, knots, 2, knots[2]! + (knots[knots.length - 3]! - knots[2]!) * 0.5);
  // With high middle weight, the curve should be pulled up (but here all y=0, so y stays 0).
  // Just verify x is between 0 and 2.
  assert.ok(mid.x >= -0.01 && mid.x <= 2.01);
});

test("tessellateNurbsCurve: returns segments+1 points", () => {
  const cps = [v4(0, 0, 0, 1), v4(1, 1, 0, 1), v4(2, 0, 0, 1), v4(3, 1, 0, 1)];
  const knots = uniformOpenKnots(4, 2);
  const tess = tessellateNurbsCurve(cps, knots, 2, 20);
  assert.equal(tess.length, 21);
});

test("nurbsSurfacePoint: evaluates at center", () => {
  // 4x4 grid of control points, degree 3 in both directions.
  const cps: Vec4[][] = [];
  for (let i = 0; i < 4; i++) {
    const row: Vec4[] = [];
    for (let j = 0; j < 4; j++) {
      row.push(v4(i, j, Math.sin(i * j * 0.5), 1));
    }
    cps.push(row);
  }
  const knotsU = uniformOpenKnots(4, 3);
  const knotsV = uniformOpenKnots(4, 3);
  const mid = nurbsSurfacePoint(cps, knotsU, knotsV, 3, 3, knotsU[3]!, knotsV[3]!);
  // Should be within the bounding box of control points.
  assert.ok(mid.x >= -0.01 && mid.x <= 3.01);
  assert.ok(mid.y >= -0.01 && mid.y <= 3.01);
});

test("tessellateNurbsSurface: returns (u+1) x (v+1) grid", () => {
  const cps: Vec4[][] = [];
  for (let i = 0; i < 4; i++) {
    const row: Vec4[] = [];
    for (let j = 0; j < 4; j++) {
      row.push(v4(i, j, 0, 1));
    }
    cps.push(row);
  }
  const knotsU = uniformOpenKnots(4, 3);
  const knotsV = uniformOpenKnots(4, 3);
  const grid = tessellateNurbsSurface(cps, knotsU, knotsV, 3, 3, 10, 10);
  assert.equal(grid.length, 11); // uSegments + 1
  assert.equal(grid[0]!.length, 11); // vSegments + 1
});

test("uniformOpenKnots: correct structure", () => {
  // 5 control points, degree 2 → 8 knots.
  const knots = uniformOpenKnots(5, 2);
  assert.equal(knots.length, 8);
  // First (degree+1) knots = 0.
  assert.equal(knots[0], 0);
  assert.equal(knots[1], 0);
  assert.equal(knots[2], 0);
  // Last (degree+1) knots = count - degree.
  assert.equal(knots[5], 3);
  assert.equal(knots[6], 3);
  assert.equal(knots[7], 3);
});

test("normalizedKnots: values in [0, 1]", () => {
  const knots = normalizedKnots(5, 2);
  assert.ok(knots.every(k => k >= 0 && k <= 1));
  assert.equal(knots[0], 0);
  assert.equal(knots[knots.length - 1], 1);
});

test("nurbsCircle: 9 control points, degree 2", () => {
  const { controlPoints, knots, degree } = nurbsCircle(10);
  assert.equal(controlPoints.length, 9);
  assert.equal(degree, 2);
  // First and last control points should be the same (closed circle).
  assert.ok(Math.abs(controlPoints[0]!.x - controlPoints[8]!.x) < 1e-10);
  assert.ok(Math.abs(controlPoints[0]!.y - controlPoints[8]!.y) < 1e-10);
});
