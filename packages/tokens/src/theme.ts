// Theme = the resolved design surface contract. A surface is `UI = f(theme,
// document)` — every resolved value comes from here, never a literal
// invented at render time. Theme is a discriminated union; resolution is
// exhaustive, so adding a variant forces every consumer to handle it.

import { DARK, LIGHT, type ColorScale } from "./lib/color.js";
import { TYPE, LINE_HEIGHT, WEIGHT, type TypeToken } from "./lib/type.js";
import { SPACING, RADIUS, MOTION, EASING, type SpacingValue, type RadiusToken, type MotionToken, type Easing } from "./lib/space.js";

export type ThemeMode = "dark" | "light";

export interface Theme {
  readonly mode: ThemeMode;
  readonly color: ColorScale;
  readonly space: readonly SpacingValue[];
  readonly type: TypeToken[];
}

export function themeFor(mode: ThemeMode): Theme {
  return {
    mode,
    color: mode === "dark" ? DARK : LIGHT,
    space: SPACING,
    type: Object.keys(TYPE) as TypeToken[],
  };
}

// Exhaustive resolution over the mode union. The `never` guard below makes an
// unhandled mode a compile error.
export function resolveMode(mode: ThemeMode): ColorScale {
  switch (mode) {
    case "dark":
      return DARK;
    case "light":
      return LIGHT;
    default: {
      const _exhaustive: never = mode;
      throw new Error(`unhandled theme mode: ${String(_exhaustive)}`);
    }
  }
}

export interface ResolvedTokens {
  color: ColorScale;
  spacing: readonly SpacingValue[];
  radius: Readonly<typeof RADIUS>;
  motion: Readonly<typeof MOTION>;
  easing: Readonly<typeof EASING>;
  type: Readonly<typeof TYPE>;
  lineHeight: Readonly<typeof LINE_HEIGHT>;
  weight: Readonly<typeof WEIGHT>;
}

// The single seam a surface resolves against. One call yields every token
// class; the surface never reaches for a raw hex or px literal again.
export function resolve(mode: ThemeMode): ResolvedTokens {
  return {
    color: resolveMode(mode),
    spacing: SPACING,
    radius: RADIUS,
    motion: MOTION,
    easing: EASING,
    type: TYPE,
    lineHeight: LINE_HEIGHT,
    weight: WEIGHT,
  };
}

export {
  DARK,
  LIGHT,
  TYPE,
  LINE_HEIGHT,
  WEIGHT,
  SPACING,
  RADIUS,
  MOTION,
  EASING,
};
export type { TypeToken, SpacingValue, RadiusToken, MotionToken, Easing };
