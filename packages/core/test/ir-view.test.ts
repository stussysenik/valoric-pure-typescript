// IR → ViewTree tests — prove the preview projection works: a generated
// IR document renders to a structured view tree with correct CSS classes,
// semantic tags, and layout utilities. Every IR node kind is exercised.

import { test } from "node:test";
import assert from "node:assert/strict";
import { irToViewTree } from "../src/ir-view.js";
import type { IRDocument, IRFrame, IRText, IRButton, IRStack, IRGrid, IRInput, IRSpacer, IRIcon } from "../src/ir.js";

/** Find a node in the tree by predicate. */
function findNode(tree: ReturnType<typeof irToViewTree>, pred: (n: any) => boolean): any {
  if (pred(tree)) return tree;
  if (tree.kind === "node") {
    for (const c of tree.children) {
      const found = findNode(c as any, pred);
      if (found) return found;
    }
  }
  return null;
}

/** Collect every node in the tree into a flat list. */
function collectNodes(tree: ReturnType<typeof irToViewTree>): any[] {
  const out: any[] = [];
  function walk(n: any) {
    out.push(n);
    if (n.kind === "node") for (const c of n.children) walk(c);
  }
  walk(tree);
  return out;
}

const sampleDoc: IRDocument = {
  id: "test-page",
  title: "Test Page",
  root: {
    kind: "frame",
    id: "root",
    layout: "stack",
    direction: "column",
    gap: 8,
    padding: 16,
    style: { bg: "surface", radius: "md", shadow: "sm", width: "full" },
    children: [
      { kind: "text", id: "title", content: "Welcome", role: "display", weight: "bold", align: "center" },
      { kind: "text", id: "subtitle", content: "A test page", role: "body" },
      { kind: "button", id: "cta", label: "Get Started", variant: "primary", size: "lg" },
      { kind: "input", id: "email", placeholder: "you@example.com", label: "Email", type: "email" },
      { kind: "image", id: "hero-img", src: "/hero.png", alt: "Hero", width: 400, height: 200 },
      { kind: "spacer", id: "spacer-1" },
      { kind: "icon", id: "check-icon", name: "check" },
    ],
  } as IRFrame,
};

test("irToViewTree: root wraps in ir-preview container", () => {
  const tree = irToViewTree(sampleDoc);
  assert.equal(tree.kind, "node");
  if (tree.kind !== "node") return;
  assert.equal(tree.attrs.class, "ir-preview");
  assert.equal(tree.children.length, 1);
});

test("frame: maps to flex container with direction, gap, padding, style", () => {
  const tree = irToViewTree(sampleDoc);
  const root = findNode(tree, (n) => n.kind === "node" && n.attrs.class?.includes("ir-preview"));
  const frame = root.children[0];
  assert.equal(frame.kind, "node");
  assert.match(frame.attrs.class, /flex/);
  assert.match(frame.attrs.class, /flex-col/);
  assert.match(frame.attrs.class, /gap3/);      // 8px → gap3
  assert.match(frame.attrs.class, /p5/);        // 16px → p5
  assert.match(frame.attrs.class, /bg-surface/);
  assert.match(frame.attrs.class, /rounded-card/);
  assert.match(frame.attrs.class, /shadow-sm/);
  assert.match(frame.attrs.style, /width:100%/);
});

test("text: display role → h2 tag, fs-display, fw-bold, tc", () => {
  const tree = irToViewTree(sampleDoc);
  const title = findNode(tree, (n) => n.children?.[0]?.value === "Welcome");
  assert.ok(title, "find node with content 'Welcome'");
  assert.equal(title.tag, "h2");
  assert.match(title.attrs.class, /fs-display/);
  assert.match(title.attrs.class, /fw-bold/);
  assert.match(title.attrs.class, /tc/);
});

test("text: body role → p tag, fs-body", () => {
  const tree = irToViewTree(sampleDoc);
  const subtitle = findNode(tree, (n) => n.children?.[0]?.value === "A test page");
  assert.ok(subtitle, "find node with content 'A test page'");
  assert.equal(subtitle.tag, "p");
  assert.match(subtitle.attrs.class, /fs-body/);
});

test("button: primary variant → btn btn-primary btn-lg", () => {
  const tree = irToViewTree(sampleDoc);
  const btn = findNode(tree, (n) => n.tag === "button");
  assert.ok(btn);
  assert.match(btn.attrs.class, /btn/);
  assert.match(btn.attrs.class, /btn-primary/);
  assert.match(btn.attrs.class, /btn-lg/);
  assert.equal(btn.children[0].value, "Get Started");
});

test("input: renders with placeholder and type", () => {
  const tree = irToViewTree(sampleDoc);
  const inp = findNode(tree, (n) => n.tag === "input");
  assert.ok(inp);
  assert.equal(inp.attrs.placeholder, "you@example.com");
  assert.equal(inp.attrs.type, "email");
  assert.match(inp.attrs.class, /input/);
});

test("image: renders with src, alt, and inline dimensions", () => {
  const tree = irToViewTree(sampleDoc);
  const img = findNode(tree, (n) => n.tag === "img");
  assert.ok(img);
  assert.equal(img.attrs.src, "/hero.png");
  assert.equal(img.attrs.alt, "Hero");
  assert.match(img.attrs.style, /width:400px/);
  assert.match(img.attrs.style, /height:200px/);
});

test("spacer: renders as flex-1 div", () => {
  const tree = irToViewTree(sampleDoc);
  const sp = findNode(tree, (n) => n.attrs?.class === "flex-1");
  assert.ok(sp, "spacer should be a flex-1 div");
  assert.equal(sp.tag, "div");
});

test("icon: renders with icon classes", () => {
  const tree = irToViewTree(sampleDoc);
  const ic = findNode(tree, (n) => n.attrs?.class?.includes("icon-check"));
  assert.ok(ic, "icon node should have icon-check class");
  assert.equal(ic.tag, "span");
});

test("grid: maps columns to grid-cols-N class", () => {
  const gridDoc: IRDocument = {
    id: "grid-test",
    title: "Grid Test",
    root: {
      kind: "grid",
      id: "grid-root",
      columns: 3,
      gap: 16,
      padding: 8,
      children: [
        { kind: "text", id: "cell-1", content: "A", role: "body" },
        { kind: "text", id: "cell-2", content: "B", role: "body" },
        { kind: "text", id: "cell-3", content: "C", role: "body" },
      ],
    } as IRGrid,
  };
  const tree = irToViewTree(gridDoc);
  const grid = findNode(tree, (n) => n.attrs?.class?.includes("grid"));
  assert.ok(grid);
  assert.match(grid.attrs.class, /grid-cols-3/);
  assert.match(grid.attrs.class, /gap5/);    // 16px → gap5
  assert.match(grid.attrs.class, /p3/);      // 8px → p3
});

test("stack: maps direction to flex-row", () => {
  const stackDoc: IRDocument = {
    id: "stack-test",
    title: "Stack Test",
    root: {
      kind: "stack",
      id: "h-stack",
      direction: "row",
      gap: 12,
      align: "center",
      justify: "between",
      children: [
        { kind: "text", id: "left", content: "Left", role: "label" },
        { kind: "text", id: "right", content: "Right", role: "label" },
      ],
    } as IRStack,
  };
  const tree = irToViewTree(stackDoc);
  const stack = findNode(tree, (n) => n.attrs?.class?.includes("flex"));
  assert.ok(stack);
  assert.match(stack.attrs.class, /flex-row/);
  assert.match(stack.attrs.class, /gap4/);       // 12px → gap4
  assert.match(stack.attrs.class, /items-center/);
  assert.match(stack.attrs.class, /justify-between/);
});

test("all children are reachable in the tree", () => {
  const tree = irToViewTree(sampleDoc);
  const all = collectNodes(tree);
  // root + frame + 7 children (title, subtitle, button, input, image, spacer, icon) = 9
  assert.ok(all.length >= 9, `expected at least 9 nodes, got ${all.length}`);
});

test("button variants: secondary, ghost, danger", () => {
  const variants: Array<["secondary" | "ghost" | "danger", string]> = [
    ["secondary", "btn"],
    ["ghost", "btn-ghost"],
    ["danger", "btn-danger"],
  ];
  for (const [variant, expectedClass] of variants) {
    const doc: IRDocument = {
      id: `btn-${variant}`,
      title: "Btn Test",
      root: {
        kind: "frame",
        id: "root",
        layout: "stack",
        direction: "column",
        children: [
          { kind: "button", id: "b", label: variant, variant, size: "md" },
        ],
      } as IRFrame,
    };
    const tree = irToViewTree(doc);
    const btn = findNode(tree, (n) => n.tag === "button");
    assert.ok(btn);
    assert.match(btn.attrs.class, new RegExp(expectedClass));
  }
});
