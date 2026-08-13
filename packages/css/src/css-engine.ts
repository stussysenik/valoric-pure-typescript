// The generative CSS seam. This is the contract the shell renders against —
// it says nothing about HOW CSS is produced, only WHAT: given the resolved
// design tokens and the utility classes the markup uses, produce a CSS
// string. The engine that fills this contract is swappable: Uno CSS today
// (the first implementation, ./uno-engine.ts), Tailwind's engine, Lightning
// CSS, or a hand-rolled atomic generator tomorrow — the shell never changes.
// This is the user's "choose our generative .css library from day one" seam.

import type { ResolvedTokens } from "@valoric/tokens";

/**
 * A generative CSS engine. Implementations turn a set of utility class
 * names (or raw markup to scan) into a stylesheet, themed by the resolved
 * design tokens so the output always matches the active theme.
 */
export interface CssEngine {
  /** Engine identity (for devtools / telemetry). */
  readonly name: string;

  /**
   * Generate CSS for a known set of utility class names.
   * @param tokens  the active theme's resolved token scales
   * @param classes the utility classes the rendered markup uses
   */
  generate(tokens: ResolvedTokens, classes: Iterable<string>): Promise<string>;

  /**
   * Generate CSS by scanning markup for class names, then generating.
   * This is the full pipeline: extract → generate.
   * @param tokens the active theme's resolved token scales
   * @param markup HTML / view-tree markup to scan for class names
   */
  generateFromMarkup(tokens: ResolvedTokens, markup: string): Promise<string>;
}

export interface CssEngineOptions {
  /** Extra class names to always include (preflight, layout primitives). */
  readonly safelist?: readonly string[];
}
