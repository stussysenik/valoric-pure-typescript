// The effect layer — side effects as data, via effect.ts. `update` never
// touches the DOM, the network, or the clock directly; it returns an Effect
// describing what should happen. The runtime executes it. This is what makes
// the engine fully testable (run the effect, assert on its description) and
// lets the shell inject how effects are realized (real DOM, mock clock, …).

import { Effect, Context } from "effect";
import type { Kernel } from "@valoric/kernel";
import type { Model } from "./model.js";

/** Capabilities the runtime must provide to realize effects. */
export interface RuntimeServices {
  /** Persist the current log (e.g. localStorage, Tauri FS, relay). */
  readonly persist: (log: string) => Promise<void>;
  /** Read a monotonic clock. Injectable so tests are deterministic. */
  readonly now: () => number;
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
