// Core engine tests — the reducer and the pure view. These run against
// MemoryKernel (the portable default), so they prove the engine logic
// without wasm, a browser, or a clock. The reducer is the engine's most
// heavily-tested surface: every Msg variant gets a red/green here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryKernel } from "@valoric/kernel";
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

test("SetSection switches the active section", () => {
  let m = freshModel();
  assert.equal(m.section, "workspace");
  m = dispatch(m, { type: "SetSection", section: "history" });
  assert.equal(m.section, "history");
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

test("view: chat surface renders the prompt form", () => {
  let m = dispatch(freshModel(), { type: "SetSection", section: "chat" });
  const tree = node(view(m));
  assert.equal(tree.attrs["data-section"], "chat");
  const flat = JSON.stringify(tree);
  assert.match(flat, /"data-bind":"prompt"/);
});

test("view: history surface renders the document", () => {
  let m = dispatch(freshModel(), { type: "SetSection", section: "history" });
  m = dispatch(m, { type: "DocumentSet", path: "doc/title", field: "size", value: 28, writer: "human" });
  const tree = node(view(m));
  assert.equal(tree.attrs["data-section"], "history");
  assert.match(JSON.stringify(tree), /doc\/title/);
});

test("ElementRemove drops every path of the node and clears selection", () => {
  let m = freshModel();
  m = dispatch(m, { type: "DocumentSet", path: "node/frame-1/kind", field: "v", value: 1, writer: "import" });
  m = dispatch(m, { type: "DocumentSet", path: "node/frame-1/x", field: "v", value: 40, writer: "import" });
  m = dispatch(m, { type: "DocumentSet", path: "node/other/kind", field: "v", value: 2, writer: "import" });
  assert.equal(m.document.nodes.size, 3, "three distinct paths = three nodes");
  m = dispatch(m, { type: "SelectPath", path: "frame-1" });
  m = dispatch(m, { type: "ElementRemove", id: "frame-1" });
  assert.equal(m.document.nodes.size, 1);
  assert.ok(m.document.nodes.has("node/other/kind"), "other node survives");
  assert.equal(m.document.nodes.has("node/frame-1/kind"), false, "frame-1 removed");
  assert.equal(m.selectedPath, null, "selection cleared");
});

test("view: workspace surface renders visual elements from the document", () => {
  let m = dispatch(freshModel(), { type: "DocumentSet", path: "node/frame-1/kind", field: "v", value: 1, writer: "import" });
  m = dispatch(m, { type: "DocumentSet", path: "node/frame-1/name", field: "v", value: 2, writer: "import" });
  const tree = node(view(m));
  assert.equal(tree.attrs["data-section"], "workspace");
  const flat = JSON.stringify(tree);
  assert.match(flat, /data-element-id/, "renders selectable elements");
  assert.match(flat, /"data-region":"inspector"/, "renders the inspector panel");
});

test("ExportSelect switches the active compile target", () => {
  let m = dispatch(freshModel(), { type: "ExportSelect", target: "rust" });
  assert.equal(m.exportTarget, "rust");
  m = dispatch(m, { type: "ExportSelect", target: "swift" });
  assert.equal(m.exportTarget, "swift");
});

test("view: export surface renders target tabs with the compiled source", () => {
  let m = dispatch(freshModel(), { type: "SetSection", section: "export" });
  m = dispatch(m, { type: "DocumentSet", path: "node/frame-1/kind", field: "v", value: 1, writer: "import" });
  const tree = node(view(m));
  assert.equal(tree.attrs["data-section"], "export");
  const flat = JSON.stringify(tree);
  assert.match(flat, /"data-region":"export-tabs"/, "renders the target tabs");
  assert.match(flat, /"data-region":"export-output"/, "renders the output panel");
  assert.match(flat, /"data-logo":"typescript"/, "renders a language logo badge");
  assert.match(flat, /"data-action":"export-select"/, "renders target selectors");
});

test("view: statusbar reflects event count and backend", () => {
  const flat = JSON.stringify(view(freshModel()));
  assert.match(flat, /events: 0/);
  assert.match(flat, /"data-backend":"memory"/);
});
