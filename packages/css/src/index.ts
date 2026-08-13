// The CSS package — the generative CSS seam. Exposes the CssEngine contract
// and a factory that returns the active engine. Today the only engine is
// Uno CSS + presetMini (Tachyons-flavored atomic utilities); the factory is
// the seam that lets the shell swap engines without changing how it renders.
// See ./css-engine.ts (the contract), ./uno-engine.ts (the implementation).

export type { CssEngine, CssEngineOptions } from "./css-engine.js";
export { UnoCssEngine, createUnoCssEngine } from "./uno-engine.js";

import type { CssEngine, CssEngineOptions } from "./css-engine.js";
import { createUnoCssEngine } from "./uno-engine.js";

/**
 * Create the active generative CSS engine. Today this always returns the
 * Uno CSS engine; the indirection is the escape hatch — route this through
 * a config flag / env var / build-time define to swap the generative library
 * without touching any shell code.
 */
export function createCssEngine(options: CssEngineOptions = {}): CssEngine {
  return createUnoCssEngine(options);
}
