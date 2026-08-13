// @valoric/kernel — the document seam.
// The engine talks ONLY through ./kernel.ts (the Kernel interface). Two
// adapters implement it: MemoryKernel (pure TS, always available) and
// WasmKernel (compiled valoric-core Rust binary). createKernel() picks.

export type { Kernel } from "./kernel.js";
export type { KernelEvent, KernelState, Op, Version, Writer, EventKind } from "./types.js";
export { MemoryKernel, createKernel } from "./wasm-kernel.js";
export type { WasmKernelConfig, ValoricCoreModule } from "./wasm-kernel.js";
export { canonicalState, emptyState, stateField, stateNode, statePaths } from "./types.js";
