// Closed spacing scale — strict 8-point grid (extended). Values are exact px.

export const SPACING = [2, 4, 8, 12, 16, 24, 32, 48, 64] as const;

export type SpacingValue = (typeof SPACING)[number];

export const RADIUS = {
  control: 2,
  card: 4,
  panel: 6,
  dialog: 8,
  pill: 999,
} as const;

export type RadiusToken = keyof typeof RADIUS;

// Motion durations — closed set, exact ms. Expression set is closed at
// 0..=3 (linear, ease, ease-out, ease-in); these are the timing tokens.
export const MOTION = {
  instant: 0,
  fast: 90,
  base: 150,
  slow: 240,
  deliberate: 360,
} as const;

export type MotionToken = keyof typeof MOTION;

export type Easing = "linear" | "ease" | "ease-out" | "ease-in";

export const EASING: Record<Easing, string> = {
  linear: "linear",
  ease: "ease",
  "ease-out": "ease-out",
  "ease-in": "ease-in",
} as const;
