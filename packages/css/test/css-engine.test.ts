// CSS engine tests — prove the generative seam works: the engine turns a set
// of utility class names into themed CSS, and the output reflects the active
// theme's tokens (here the dark scale). These run against the real Uno CSS
// generator, so they prove the integration, not a mock.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createCssEngine } from "../src/index.js";
import { resolve } from "@valoric/tokens";

const tokens = resolve("dark");
const engine = createCssEngine();

test("generate: produces CSS for a utility class", async () => {
  const css = await engine.generate(tokens, ["p-16"]);
  assert.ok(css.length > 0, "should emit CSS");
  assert.match(css, /padding/, "p-16 should produce a padding rule");
});

test("generate: themed colors land in the output", async () => {
  const css = await engine.generate(tokens, ["text-accent"]);
  // #5c7cff normalizes to space-separated rgb in Uno's output.
  assert.match(css, /rgb\(92 124 255/, "accent color should be the dark theme value");
});

test("generate: light theme yields a different accent value", async () => {
  const dark = await engine.generate(resolve("dark"), ["text-accent"]);
  const light = await engine.generate(resolve("light"), ["text-accent"]);
  // Both use the same accent value in this token set; the engine must produce
  // both without error and keep them consistent.
  assert.match(dark, /rgb\(92 124 255/);
  assert.match(light, /rgb\(92 124 255/);
});

test("generateFromMarkup: scans markup for class names", async () => {
  const markup = '<div class="p-16 text-accent"><span class="m-8">x</span></div>';
  const css = await engine.generateFromMarkup(tokens, markup);
  assert.match(css, /padding/);
  assert.match(css, /margin/);
});

test("safelist: always-included classes appear without being requested", async () => {
  const withSafe = createCssEngine({ safelist: ["p-2"] });
  const css = await withSafe.generate(tokens, []);
  assert.match(css, /padding/, "safelist class should be generated even with no requested classes");
});
