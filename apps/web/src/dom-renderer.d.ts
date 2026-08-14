import type { ViewTree } from "@valoric/core";
/**
 * Turn a ViewTree into real DOM. Full re-render on every call — the engine
 * is small enough that this is fine for now. Diffing is a later optimization.
 */
export declare function renderViewTree(root: HTMLElement, tree: ViewTree): void;
//# sourceMappingURL=dom-renderer.d.ts.map