// The engine runtime — wires Model + update + view + effects into a running
// loop. It owns the current model and the pipeline machine, dispatches Msgs
// through the pure reducer, runs the resulting Effect through effect.ts, and
// re-renders the view tree for the shell to paint. This is the only place
// where the pure core meets the impure world; everything below the seam stays
// framework- and platform-free.

import { interpret } from "xstate";
import type { Kernel } from "@valoric/kernel";
import { initModel, type Model } from "./model.js";
import type { Msg } from "./msg.js";
import { update } from "./update.js";
import { view, type ViewTree } from "./view.js";
import { Effect } from "effect";
import { Runtime, type RuntimeServices } from "./effects.js";
import { pipelineMachine } from "./machines/pipeline.js";

export interface EngineOptions {
  readonly kernel: Kernel;
  readonly /** Injectable runtime (persist + now). */ runtime: RuntimeServices;
  readonly /** Render callback — the shell paints this tree. */ onRender: (tree: ViewTree) => void;
  readonly /** Msg hook — called after every dispatch for the shell to observe (telemetry, devtools). */ onMsg?: (msg: Msg, model: Model) => void;
}

export class Engine {
  private model: Model;
  private readonly runtime: RuntimeServices;
  private readonly onRender: (tree: ViewTree) => void;
  private readonly onMsg: (msg: Msg, model: Model) => void;
  private readonly pipeline: ReturnType<typeof interpret>;

  constructor(opts: EngineOptions) {
    this.model = initModel(opts.kernel);
    // Inject dispatch into the runtime so async effects (LLM generation)
    // have a channel back to the model. The shell's runtime may already
    // provide one (for testing); otherwise the engine wires its own.
    this.runtime = {
      ...opts.runtime,
      dispatch: opts.runtime.dispatch ?? ((msg: Msg) => this.dispatch(msg)),
    };
    this.onRender = opts.onRender;
    // Under exactOptionalPropertyTypes, `onMsg?: T` is type `T` (undefined
    // not in the union), so we normalize to a concrete no-op default here.
    this.onMsg = opts.onMsg ?? (() => {});
    this.pipeline = interpret(pipelineMachine);
    this.pipeline.start();
    this.render();
  }

  /** Dispatch a Msg — the single entry point from any shell. */
  dispatch(msg: Msg): void {
    const { model, effect } = update(this.model, msg);
    this.model = model;
    this.onMsg?.(msg, model);
    this.runEffect(effect as Effect.Effect<void, never, Runtime>);
    this.render();
  }

  /** Read the current model (for shells that need to reflect state). */
  current(): Model {
    return this.model;
  }

  /** Read the current view tree without a dispatch. */
  render(): void {
    this.onRender(view(this.model));
  }

  /** Drive the pipeline machine (Doorway 1 production round trip). */
  advancePipeline(): void {
    this.pipeline.send({ type: "ADVANCE" });
  }

  /** Materialize a prompt into the pipeline. */
  proposeToPipeline(prompt: string): void {
    this.pipeline.send({ type: "PROPOSE", prompt });
  }

  private runEffect(effect: Effect.Effect<void, never, Runtime>): void {
    const runnable = Effect.provide(effect, Runtime.context(this.runtime));
    Effect.runPromise(runnable).catch((err) => {
      // Effects only fail on injection bugs; surface, don't crash the loop.
      console.error("[valoric engine] effect failure:", err);
    });
  }

  /** Tear down the pipeline actor (call on shell unmount). */
  dispose(): void {
    this.pipeline.stop();
  }
}
