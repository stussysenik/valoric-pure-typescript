import type { ViewTree } from "@valoric/core";

/**
 * Turn a ViewTree into real DOM. Full re-render on every call — the engine
 * is small enough that this is fine for now. Diffing is a later optimization.
 */
export function renderViewTree(root: HTMLElement, tree: ViewTree): void {
  root.replaceChildren(viewTreeToDom(tree));
}

function viewTreeToDom(tree: ViewTree): Node {
  switch (tree.kind) {
    case "text":
      return document.createTextNode(tree.value);
    case "hole": {
      const span = document.createElement("span");
      span.setAttribute("data-hole", tree.name);
      span.textContent = `{${tree.name}}`;
      return span;
    }
    case "node": {
      const el = document.createElement(tree.tag);
      for (const [k, v] of Object.entries(tree.attrs)) {
        if (v === "" || v === null || v === undefined) continue;
        el.setAttribute(k, v);
      }
      for (const child of tree.children) {
        el.appendChild(viewTreeToDom(child));
      }
      return el;
    }
  }
}
