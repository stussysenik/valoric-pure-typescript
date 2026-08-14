// The engine package — the agnostic core. It exposes the TEA triple
// (Model, Msg, update) plus the pure view, the effect layer, the pipeline
// machine, and the Engine runtime that wires them together. Shells import
// only from here; they never reach into ./internal or ./machines directly.

export { initModel, type Model, type SectionName, type PipelineStage, type ChatMessage, type ChatRole, type GenerationMode, type GenerationScope, type GenerationLength, type GenStage, type HistoryEvent, DEFAULT_STAGES } from "./model.js";
export { update, type UpdateResult } from "./update.js";
export { view, type ViewTree } from "./view.js";
export { Engine, type EngineOptions } from "./engine.js";
export { Runtime, type RuntimeServices, none, batch, persistKernel, now, afterMutation } from "./effects.js";
export { msg, type Msg } from "./msg.js";
export { interpretAsVisual, type VisualElement } from "./visual.js";
export { seedEvents } from "./seed.js";
