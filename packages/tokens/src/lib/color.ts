// Closed color scale — dark-first, one accent. Values are exact hex; nothing
// is a range, ratio, or placeholder. A new color is a decision, not a
// convenience (DESIGN.md §Token Scales).

export interface ColorScale {
  readonly bg: string;
  readonly surface: string;
  readonly surface2: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly text: string;
  readonly textDim: string;
  readonly textFaint: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentPressed: string;
  readonly danger: string;
}

export const DARK: ColorScale = {
  bg: "#0e0e10",
  surface: "#17171c",
  surface2: "#1f1f26",
  border: "#2c2c35",
  borderStrong: "#3a3a45",
  text: "#ededf0",
  textDim: "#9a9aa6",
  textFaint: "#63636e",
  accent: "#5c7cff",
  accentHover: "#7192ff",
  accentPressed: "#4665e0",
  danger: "#ff5c5c",
} as const;

export const LIGHT: ColorScale = {
  bg: "#ffffff",
  surface: "#f7f7f8",
  surface2: "#e5e5e8",
  border: "#d4d4d9",
  borderStrong: "#c2c2cc",
  text: "#111118",
  textDim: "#575766",
  textFaint: "#8e8e99",
  accent: "#5c7cff",
  accentHover: "#4665e0",
  accentPressed: "#2c4299",
  danger: "#e53935",
} as const;

// The closed set of color tokens a consumer can ask for. Exhaustive over the
// scale — adding a field to ColorScale without handling it here is a compile
// error where resolution is defined.
export type ColorToken = keyof ColorScale;

export function color(scale: ColorScale, token: ColorToken): string {
  return scale[token];
}
