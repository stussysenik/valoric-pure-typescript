// CLI tool for the generative kernel. Run from the command line to generate
// UI IR from a prompt using Cerebras. Outputs the IR JSON and compiled
// targets for every platform.
//
// Usage:
//   node --experimental-strip-types src/cli.ts "A landing page with hero and CTA"
//   CEREBRAS_API_KEY=... node --experimental-strip-types src/cli.ts "A login form"

import { buildGenerationResult } from "./generate.js";
import { generateIR } from "./llm.js";
import { UI_GENERATION_SYSTEM_PROMPT } from "./prompts.js";

const prompt = process.argv.slice(2).join(" ");
if (!prompt) {
  console.error("Usage: cli.ts <prompt>");
  console.error("Example: cli.ts \"A landing page with hero and CTA\"");
  process.exit(1);
}

const apiKey = process.env.CEREBRAS_API_KEY;
if (!apiKey) {
  console.error("CEREBRAS_API_KEY not set. Add it to .env.local or pass it inline.");
  process.exit(1);
}

console.error(`Generating IR for: "${prompt}"...`);

try {
  const { ir, usage } = await generateIR(UI_GENERATION_SYSTEM_PROMPT, prompt, { apiKey });
  const result = buildGenerationResult(ir);

  console.error(`Generated ${result.metadata.nodeCount} nodes (${result.metadata.kinds.join(", ")})`);
  if (usage) {
    console.error(`Tokens: ${usage.prompt_tokens} prompt + ${usage.completion_tokens} completion = ${usage.total_tokens} total`);
  }

  // Output IR JSON
  console.log("\n=== IR JSON ===");
  console.log(JSON.stringify(ir, null, 2));

  // Output compiled targets
  for (const target of result.targets) {
    console.log(`\n=== ${target.name} (.${target.target}) ===`);
    console.log(target.source);
  }

  // Output kernel events
  console.log(`\n=== Kernel Events (${result.events.length}) ===`);
  for (const evt of result.events) {
    console.log(`  ${evt.kind} ${evt.path} ${JSON.stringify(evt.fields)}`);
  }
} catch (err) {
  console.error("Generation failed:", err);
  process.exit(1);
}
