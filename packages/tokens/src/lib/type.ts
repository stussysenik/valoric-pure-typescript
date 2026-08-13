// Closed type scale — strict integer px, exact line-heights. Weights are
// closed: 400 body, 500 labels, 600 titles.

export type Weight = 400 | 500 | 600;

export interface TypeScale {
  readonly display: number;
  readonly title: number;
  readonly heading: number;
  readonly body: number;
  readonly label: number;
  readonly caption: number;
}

export const TYPE: TypeScale = {
  display: 28,
  title: 20,
  heading: 15,
  body: 13,
  label: 12,
  caption: 11,
} as const;

export const LINE_HEIGHT: TypeScale = {
  display: 34,
  title: 26,
  heading: 20,
  body: 18,
  label: 16,
  caption: 14,
} as const;

export const WEIGHT: { display: Weight; title: Weight; heading: Weight; body: Weight; label: Weight; caption: Weight } = {
  display: 600,
  title: 600,
  heading: 600,
  body: 400,
  label: 500,
  caption: 400,
} as const;

export type TypeToken = keyof TypeScale;
