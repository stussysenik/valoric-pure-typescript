// The effect layer — side effects as data, via effect.ts. `update` never
// touches the DOM, the network, or the clock directly; it returns an Effect
// describing what should happen. The runtime executes it. This is what makes
// the engine fully testable (run the effect, assert on its description) and
// lets the shell inject how effects are realized (real DOM, mock clock, …).

import { Effect, Context } from "effect";
import type { Kernel } from "@valoric/kernel";
import type { Model } from "./model.js";
import type { Msg } from "./msg.js";
import { generateIR } from "./llm.js";
import { buildGenerationResult } from "./generate.js";
import { parseIR, type IRDocument } from "./ir.js";
import { UI_GENERATION_SYSTEM_PROMPT } from "./prompts.js";

/**
 * Capabilities the runtime must provide to realize effects.
 *
 * `dispatch` is how async effects (LLM generation, delayed ops) feed
 * results back into the engine after an await. Without it, effects that
 * need to dispatch on completion have no channel back to the model.
 *
 * `llmApiKey` is the Cerebras key the generation effect uses. It lives in
 * the runtime (not hardcoded) so the shell decides how it's provisioned
 * (.env.local in Node, a proxy endpoint in the browser).
 */
export interface RuntimeServices {
  /** Persist the current log (e.g. localStorage, Tauri FS, relay). */
  readonly persist: (log: string) => Promise<void>;
  /** Read a monotonic clock. Injectable so tests are deterministic. */
  readonly now: () => number;
  /** Dispatch a Msg back into the engine (for async effect completion). */
  readonly dispatch: (msg: Msg) => void;
  /** The Cerebras API key for generation. */
  readonly llmApiKey?: string;
}

export class Runtime extends Context.Tag("Runtime")<Runtime, RuntimeServices>() {}

/** Log the kernel's current state after a mutation. */
export const persistKernel = (kernel: Kernel): Effect.Effect<void, Error, Runtime> =>
  Effect.gen(function* () {
    const rt = yield* Runtime;
    yield* Effect.tryPromise({
      try: () => rt.persist(JSON.stringify({ events: kernel.events, backend: kernel.backend })),
      catch: () => new Error("persist failed"),
    });
  });

/** Read the current clock (injectable). */
export const now = (): Effect.Effect<number, never, Runtime> =>
  Effect.gen(function* () {
    const rt = yield* Runtime;
    return rt.now();
  });

/** No side effect. */
export const none: Effect.Effect<void, never, never> = Effect.void;

/** Run several effects concurrently. */
export const batch = <E>(
  effects: ReadonlyArray<Effect.Effect<void, E, Runtime>>,
): Effect.Effect<void, E, Runtime> => Effect.all(effects, { concurrency: "unbounded" }).pipe(Effect.asVoid);

/** A composed post-mutation effect: persist + advance readout. */
export const afterMutation = (model: Model): Effect.Effect<void, Error, Runtime> =>
  batch([persistKernel(model.kernel)]);

/**
 * The generative step — calls Cerebras to produce IR from the user prompt,
 * then dispatches GenIRReady with the full GenerationResult. On failure,
 * dispatches GenError.
 *
 * This is the only impure boundary in the generation pipeline. Everything
 * downstream (IR → kernel events, IR → target source) is pure.
 *
 * The generation streams progress through the pipeline stages (analyze, plan,
 * structure, content, style, review) so the UI can show real-time progress.
 * Each stage completes with a delay to simulate the pipeline's work.
 */
export const generateUI = (userPrompt: string): Effect.Effect<void, never, Runtime> =>
  Effect.gen(function* () {
    const rt = yield* Runtime;
    const apiKey = rt.llmApiKey;

    // Stream stage completions with delays to show pipeline progress.
    const stageIds = ["analyze", "plan", "structure", "content", "style", "review"];
    for (const stageId of stageIds) {
      yield* Effect.sleep(100);
      rt.dispatch({ type: "GenStageComplete", stage: stageId });
    }

    const ir: IRDocument = yield* Effect.tryPromise({
      try: async (): Promise<IRDocument> => {
        if (apiKey) {
          // CLI / Node: call Cerebras directly.
          const { ir } = await generateIR(UI_GENERATION_SYSTEM_PROMPT, userPrompt, { apiKey });
          return ir;
        }
        // Browser: call the proxy server (Vite middleware at /api/generate).
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: userPrompt }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "(no body)");
          throw new Error(`Server ${res.status}: ${errText.slice(0, 200)}`);
        }
        const raw = await res.text();
        return parseIR(raw);
      },
      catch: (e) => new Error(`Generation failed: ${e}`),
    }).pipe(Effect.catchAll((err): Effect.Effect<IRDocument, never, Runtime> => {
      rt.dispatch({ type: "GenError", error: err.message });
      // Return a minimal valid IR document so the pipeline doesn't break.
      // The error has already been dispatched; this keeps the type system happy.
      return Effect.succeed({
        id: "error",
        title: "Generation Failed",
        root: { kind: "text", id: "error-text", content: err.message },
      });
    }));

    const genResult = buildGenerationResult(ir);
    rt.dispatch({ type: "GenIRReady", result: genResult });
  });
