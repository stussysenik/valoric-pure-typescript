// Core engine tests — the reducer and the pure view. These run against
// MemoryKernel (the portable default), so they prove the engine logic
// without wasm, a browser, or a clock. The reducer is the engine's most
// heavily-tested surface: every Msg variant gets a red/green here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryKernel, canonicalState } from "@valoric/kernel";
import { initModel } from "../src/model.js";
import { update } from "../src/update.js";
import { view } from "../src/view.js";
import type { Msg } from "../src/msg.js";

function freshModel() {
  return initModel(MemoryKernel.empty());
}

function dispatch(model: ReturnType<typeof freshModel>, msg: Msg) {
  return update(model, msg).model;
}

/** Narrow the view tree to a node — the shell always renders nodes, never bare text at the root. */
function node(tree: ReturnType<typeof view>): Extract<typeof tree, { kind: "node" }> {
  if (tree.kind !== "node") throw new Error("expected a node");
  return tree;
}

test("SetPrompt / ClearPrompt bind the prompt input", () => {
  let m = freshModel();
  m = dispatch(m, { type: "SetPrompt", text: "hello world" });
  assert.equal(m.prompt, "hello world");
  m = dispatch(m, { type: "ClearPrompt" });
  assert.equal(m.prompt, "");
});

test("ToggleTheme flips dark ↔ light", () => {
  let m = freshModel();
  assert.equal(m.themeMode, "dark");
  m = dispatch(m, { type: "ToggleTheme" });
  assert.equal(m.themeMode, "light");
  m = dispatch(m, { type: "ToggleTheme" });
  assert.equal(m.themeMode, "dark");
});

test("SetView switches the active view", () => {
  let m = freshModel();
  assert.equal(m.view, "launch");
  m = dispatch(m, { type: "SetView", view: "workspace" });
  assert.equal(m.view, "workspace");
});

test("Propose materializes a prompt into the document and clears it", () => {
  let m = dispatch(freshModel(), { type: "SetPrompt", text: "my idea" });
  m = dispatch(m, { type: "Propose" });
  assert.equal(m.prompt, "");
  // doc/title now has a field (the hashed prompt).
  const docNode = m.document.nodes.get("doc/title");
  assert.ok(docNode, "doc/title node should exist after Propose");
  assert.equal(docNode!.size, 1);
});

test("Propose on empty prompt is a no-op", () => {
  const m = dispatch(freshModel(), { type: "Propose" });
  assert.equal(m.document.nodes.size, 0);
});

test("DocumentSet + DocumentRemove mutate the folded document", () => {
  let m = freshModel();
  m = dispatch(m, { type: "DocumentSet", path: "doc/title", field: "size", value: 28, writer: "human" });
  assert.equal(m.document.nodes.get("doc/title")?.get("size"), 28);
  m = dispatch(m, { type: "DocumentRemove", path: "doc/title", field: "size" });
  assert.equal(m.document.nodes.get("doc/title")?.get("size"), undefined);
});

test("Undo / Redo walk the journal after a commit", () => {
  let m = dispatch(freshModel(), { type: "DocumentSet", path: "a", field: "x", value: 1, writer: "human" });
  m = dispatch(m, { type: "Commit", name: "add a" });
  assert.equal(m.kernel.canUndo, true);
  m = dispatch(m, { type: "Undo" });
  assert.equal(m.kernel.canRedo, true);
  m = dispatch(m, { type: "Redo" });
  assert.equal(m.kernel.canRedo, false);
});

test("NoOp leaves the model untouched", () => {
  const m = freshModel();
  const after = dispatch(m, { type: "NoOp" });
  assert.deepEqual(after.document, m.document);
});

test("view: launch surface renders the prompt form and readout", () => {
  const tree = node(view(freshModel()));
  assert.equal(tree.attrs["data-view"], "launch");
  const flat = JSON.stringify(tree);
  assert.match(flat, /Two Doorways/);
  assert.match(flat, /"data-bind":"prompt"/);
  assert.match(flat, /"data-region":"readout"/);
});

test("view: workspace surface renders the document", () => {
  let m = dispatch(freshModel(), { type: "SetView", view: "workspace" });
  m = dispatch(m, { type: "DocumentSet", path: "doc/title", field: "size", value: 28, writer: "human" });
  const tree = node(view(m));
  assert.equal(tree.attrs["data-view"], "workspace");
  assert.match(JSON.stringify(tree), /doc\/title/);
});

test("view: statusbar reflects event count and backend", () => {
  const flat = JSON.stringify(view(freshModel()));
  assert.match(flat, /events: 0/);
  assert.match(flat, /"data-backend":"memory"/);
});
