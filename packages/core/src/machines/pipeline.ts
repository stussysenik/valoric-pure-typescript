// The generative pipeline as an xstate v5 state machine. Modeling the
// pipeline as a machine (not a string + if-chain) makes impossible states
// unrepresentable: you can't jump from idle→archive, and every transition is
// an explicit, named event. This is the engine's "production round trip"
// (Doorway 1, System A).

import { setup, fromPromise } from "xstate";
import type { PipelineStage } from "../model.js";

export type PipelineEvent =
  | { type: "ADVANCE" }
  | { type: "RESET" }
  | { type: "PROPOSE" }
  | { type: "GENERATE"; readonly prompt: string };

/** Ordered stage progression — the only legal forward path. */
const ORDER: readonly PipelineStage[] = [
  "idle",
  "ingest",
  "editorial",
  "graphics",
  "audio",
  "review",
  "playout",
  "archive",
  "rights",
  "qc",
];

export const pipelineMachine = setup({
  types: {} as {
    context: { stage: PipelineStage; prompt: string; generated: string };
    events: PipelineEvent;
  },
  actors: {
    generate: fromPromise(async ({ input }: { input: { prompt: string } }) => {
      // The generative step. In the real product this calls the model; here
      // it materializes the prompt into a document readout — the outcome the
      // canvas renders. Pure-over-the-thin-boundary: input prompt → output.
      const prompt = input.prompt;
      return {
        summary: `Generated from: "${prompt}"`,
        nodes: { "doc/title": { text: prompt }, "doc/meta": { clock: 0 } },
      };
    }),
  },
}).createMachine({
  id: "pipeline",
  initial: "idle",
  context: { stage: "idle", prompt: "", generated: "" },
  states: {
    idle: {
      on: {
        PROPOSE: { target: "ingest" },
      },
    },
    ingest: { on: { ADVANCE: "editorial" } },
    editorial: { on: { ADVANCE: "graphics" } },
    graphics: { on: { ADVANCE: "audio" } },
    audio: { on: { ADVANCE: "review" } },
    review: { on: { ADVANCE: "playout" } },
    playout: {
      invoke: { src: "generate", input: ({ context }) => ({ prompt: context.prompt }), onDone: "archive" },
    },
    archive: { on: { ADVANCE: "rights" } },
    rights: { on: { ADVANCE: "qc" } },
    qc: { on: { ADVANCE: "idle", RESET: "idle" } },
  },
});

export function nextStage(stage: PipelineStage): PipelineStage {
  const i = ORDER.indexOf(stage);
  return i < 0 || i >= ORDER.length - 1 ? "idle" : ORDER[i + 1]!;
}
