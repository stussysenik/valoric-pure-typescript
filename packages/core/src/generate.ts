// The generation pipeline — orchestrates the full round trip:
//   System Prompt + User Prompt → LLM → IR → [Kernel Events, Target Source]
//
// This is the categorical kernel made mechanical. The pipeline:
// 1. Builds the full prompt from system + user input
// 2. Calls the LLM (impure boundary)
// 3. Parses the response into typed IR
// 4. Compiles the IR to kernel events (for the canvas)
// 5. Compiles the IR to every target's source (for export)
// 6. Returns everything as data; the engine decides what to do with it
//
// The pipeline itself is pure except for step 2 (the LLM call). It returns
// a GenerationResult the engine dispatches into the model.

import { irToEvents, type IRDocument, type IRMetadata, irMetadata } from "./ir.js";
import { compileIRAll, type IRCompiledOutput } from "./compile-ir.js";

export interface GenerationResult {
  readonly ir: IRDocument;
  readonly events: readonly Omit<import("@valoric/kernel").KernelEvent, "seq" | "id">[];
  readonly targets: readonly IRCompiledOutput[];
  readonly metadata: IRMetadata;
}

/**
 * Build the generation result from IR. Pure — given the same IR, always
 * returns the same result. This is the "compilation" step: IR → projections.
 */
export function buildGenerationResult(ir: IRDocument): GenerationResult {
  return {
    ir,
    events: irToEvents(ir),
    targets: compileIRAll(ir),
    metadata: irMetadata(ir),
  };
}
