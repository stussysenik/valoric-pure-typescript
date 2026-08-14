// Compilation seam tests — pure KernelState → target-language source. These
// prove the export compiler without a browser, wasm, or network. Because
// interpretAsVisual's unhash returns the raw number for unknown hashes, we
// drive documents with arbitrary i64s and assert on exact emitted text.

import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyState, type KernelState } from "@valoric/kernel";
import { compileAll, compileTo, TARGET_ORDER, TARGETS } from "../src/compile.js";

/** Build a KernelState from [path, field, value] triples. */
function doc(entries: ReadonlyArray<readonly [string, string, number]>): KernelState {
  const nodes = new Map<string, Map<string, number>>();
  for (const [path, field, value] of entries) {
    if (!nodes.has(path)) nodes.set(path, new Map());
    nodes.get(path)!.set(field, value);
  }
  return { nodes: new Map([...nodes].map(([p, f]) => [p, new Map(f)])) };
}

const SAMPLE: KernelState = doc([
  ["node/card-1/kind", "v", 1],
  ["node/card-1/x", "v", 10],
  ["node/card-1/y", "v", 20],
  ["node/card-1/w", "v", 200],
  ["node/card-1/h", "v", 120],
  ["node/card-1/name", "v", 5],
  ["node/card-1/size", "v", 16],
]);

test("compileTo typescript emits an interface + const scene", () => {
  const out = compileTo(SAMPLE, "typescript");
  assert.match(out.source, /export interface card_1/);
  assert.match(out.source, /kind: "1"/);
  assert.match(out.source, /x: 10/);
  assert.match(out.source, /label: "5"/);
  assert.match(out.source, /fontSize: 16/);
  assert.match(out.source, /export const scene =/);
  assert.equal(out.target, "typescript");
  assert.equal(out.name, "TypeScript");
});

test("compileTo rust emits a struct + scene fn", () => {
  const out = compileTo(SAMPLE, "rust");
  assert.match(out.source, /pub struct Node/);
  assert.match(out.source, /pub font_size: i64/);
  assert.match(out.source, /kind: "1"\.into\(\)/);
  assert.match(out.source, /pub fn scene\(\) -> Vec<Node>/);
});

test("compileTo swift emits a struct + scene array", () => {
  const out = compileTo(SAMPLE, "swift");
  assert.match(out.source, /struct Node/);
  assert.match(out.source, /let fontSize: Int/);
  assert.match(out.source, /kind: "1"/);
  assert.match(out.source, /let scene: \[Node\] =/);
});

test("compileTo html emits positioned divs", () => {
  const out = compileTo(SAMPLE, "html");
  assert.match(out.source, /position:absolute/);
  assert.match(out.source, /left:10px/);
  assert.match(out.source, /width:200px/);
  assert.match(out.source, /font-size:16px/);
  assert.match(out.source, />5<\/div>/, "renders the label text");
});

test("compileAll emits one output per target, in order", () => {
  const outs = compileAll(SAMPLE);
  assert.equal(outs.length, TARGET_ORDER.length);
  assert.deepEqual(
    outs.map((o) => o.target),
    [...TARGET_ORDER],
  );
  for (const o of outs) assert.equal(o.name, TARGETS[o.target].name);
});

test("empty document compiles to a per-target empty form", () => {
  const empty = emptyState();
  assert.match(compileTo(empty, "typescript").source, /no nodes/);
  assert.match(compileTo(empty, "rust").source, /no nodes/);
  assert.match(compileTo(empty, "swift").source, /no nodes/);
  assert.match(compileTo(empty, "html").source, /class="scene"/);
});

test("each target carries its file extension", () => {
  assert.equal(TARGETS.typescript.extension, "ts");
  assert.equal(TARGETS.rust.extension, "rs");
  assert.equal(TARGETS.swift.extension, "swift");
  assert.equal(TARGETS.html.extension, "html");
});

test("multiple nodes each get their own construct", () => {
  const two = doc([
    ["node/a/kind", "v", 1],
    ["node/a/name", "v", 11],
    ["node/b/kind", "v", 2],
    ["node/b/name", "v", 22],
  ]);
  const ts = compileTo(two, "typescript");
  assert.match(ts.source, /interface a/);
  assert.match(ts.source, /interface b/);
  assert.match(ts.source, /label: "11"/);
  assert.match(ts.source, /label: "22"/);
  const html = compileTo(two, "html");
  assert.match(html.source, />11<\/div>/);
  assert.match(html.source, />22<\/div>/);
});
