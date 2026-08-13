// The first generative CSS engine: Uno CSS with the Tachyons-flavored preset
// (presetMini — the atomic-utility preset Tachyons itself is built on). It
// maps the resolved design tokens into a Uno theme so every generated rule
// (colors, spacing, type scale, radius, motion) matches the active theme.
// This is ONE implementation of CssEngine — swap it without touching the
// shell. See ./css-engine.ts (the seam) and ../README.md §CSS escape hatch.

import { createGenerator } from "unocss";
import presetMini from "@unocss/preset-mini";
import type { UserConfig } from "@unocss/core";
import type { ResolvedTokens as Tokens } from "@valoric/tokens";
import type { CssEngine, CssEngineOptions } from "./css-engine.js";

/**
 * The Uno theme shape we project onto. Uno's Theme is open-ended
 * (`Theme extends object`); this is the subset presetMini reads to generate
 * colors, spacing, radius, type, and motion utilities.
 */
interface UnoTheme {
  readonly colors: Record<string, string>;
  readonly spacing: Record<string, string>;
  readonly borderRadius: Record<string, string>;
  readonly lineHeight: Record<string, string>;
  readonly fontWeight: Record<string, string | number>;
  readonly transitionDuration: Record<string, string>;
  readonly transitionTimingFunction: Record<string, string>;
}

/** Map our closed token scales into a Uno theme object. */
function toUnoTheme(tokens: Tokens): UnoTheme {
  return {
    colors: {
      bg: tokens.color.bg,
      surface: tokens.color.surface,
      surface2: tokens.color.surface2,
      border: tokens.color.border,
      "border-strong": tokens.color.borderStrong,
      text: tokens.color.text,
      "text-dim": tokens.color.textDim,
      "text-faint": tokens.color.textFaint,
      accent: tokens.color.accent,
      "accent-hover": tokens.color.accentHover,
      "accent-pressed": tokens.color.accentPressed,
      danger: tokens.color.danger,
    },
    spacing: Object.fromEntries(tokens.spacing.map((v) => [String(v), `${v}px`])),
    borderRadius: {
      control: `${tokens.radius.control}px`,
      card: `${tokens.radius.card}px`,
      panel: `${tokens.radius.panel}px`,
      dialog: `${tokens.radius.dialog}px`,
      pill: `${tokens.radius.pill}px`,
    },
    lineHeight: Object.fromEntries(Object.entries(tokens.lineHeight).map(([k, v]) => [k, `${v}px`])),
    fontWeight: tokens.weight,
    transitionDuration: Object.fromEntries(Object.entries(tokens.motion).map(([k, v]) => [k, `${v}ms`])),
    transitionTimingFunction: Object.fromEntries(Object.entries(tokens.easing)),
  };
}

/** A fresh Uno config for a theme (preset + theme, no preflight by default). */
function buildConfig(tokens: Tokens): UserConfig {
  return {
    presets: [presetMini({ preflight: false })],
    theme: toUnoTheme(tokens),
  };
}

export class UnoCssEngine implements CssEngine {
  readonly name = "unocss" as const;
  private safelist: ReadonlySet<string>;

  constructor(options: CssEngineOptions = {}) {
    this.safelist = new Set(options.safelist ?? []);
  }

  async generate(tokens: Tokens, classes: Iterable<string>): Promise<string> {
    const config = buildConfig(tokens);
    const uno = await createGenerator(config);
    const set = [...this.safelist, ...classes];
    const result = await uno.generate(set, { preflights: false });
    return result.css;
  }

  async generateFromMarkup(tokens: Tokens, markup: string): Promise<string> {
    const config = buildConfig(tokens);
    const uno = await createGenerator(config);
    // Uno scans the string for class names, then generates.
    const result = await uno.generate(markup, { preflights: false });
    return result.css;
  }
}

/** Factory — the only public way to construct the default engine. */
export function createUnoCssEngine(options: CssEngineOptions = {}): CssEngine {
  return new UnoCssEngine(options);
}
