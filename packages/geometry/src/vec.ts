// Vector primitives — the raw material for the detailness spectrum.
// All functions are pure: same input → same output, no mutation.

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Vec4 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const v4 = (x: number, y: number, z: number, w: number): Vec4 => ({ x, y, z, w });

// --- Vec2 ---

export const add2 = (a: Vec2, b: Vec2): Vec2 => v2(a.x + b.x, a.y + b.y);
export const sub2 = (a: Vec2, b: Vec2): Vec2 => v2(a.x - b.x, a.y - b.y);
export const scale2 = (a: Vec2, s: number): Vec2 => v2(a.x * s, a.y * s);
export const dot2 = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const length2 = (a: Vec2): number => Math.sqrt(dot2(a, a));
export const distance2 = (a: Vec2, b: Vec2): number => length2(sub2(a, b));
export const normalize2 = (a: Vec2): Vec2 => {
  const len = length2(a);
  return len > 1e-10 ? scale2(a, 1 / len) : v2(0, 0);
};

// --- Vec3 ---

export const add3 = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub3 = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale3 = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s);
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const length3 = (a: Vec3): number => Math.sqrt(dot3(a, a));
export const distance3 = (a: Vec3, b: Vec3): number => length3(sub3(a, b));
export const normalize3 = (a: Vec3): Vec3 => {
  const len = length3(a);
  return len > 1e-10 ? scale3(a, 1 / len) : v3(0, 0, 0);
};
export const cross3 = (a: Vec3, b: Vec3): Vec3 => v3(
  a.y * b.z - a.z * b.y,
  a.z * b.x - a.x * b.z,
  a.x * b.y - a.y * b.x
);

// --- Vec4 (for homogeneous control points — w is the weight) ---

export const add4 = (a: Vec4, b: Vec4): Vec4 => v4(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w);
export const scale4 = (a: Vec4, s: number): Vec4 => v4(a.x * s, a.y * s, a.z * s, a.w * s);
export const dot4 = (a: Vec4, b: Vec4): number => a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
