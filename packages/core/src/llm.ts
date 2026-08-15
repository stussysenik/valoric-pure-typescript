// The generative step — calls Cerebras (OpenAI-compatible) to produce IR
// from a system prompt + user prompt. This is the only impure boundary in
// the generation pipeline; everything else is pure.
//
// The LLM returns raw JSON; `parseIR` (ir.ts) turns it into typed IR at the
// boundary. The typed IR then flows through pure functors to the kernel and
// to the compilation targets.

import { parseIR, type IRDocument } from "./ir.js";

export interface LLMOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly signal?: AbortSignal;
}

export interface LLMResult {
  readonly ir: IRDocument;
  readonly raw: string;
  readonly usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}

/**
 * Generate IR from a system prompt + user prompt via Cerebras.
 *
 * The system prompt instructs the LLM to emit valid IR JSON. The user
 * prompt is the user's description of what they want to build. The LLM
 * returns a JSON string; we parse it into typed IR at the boundary.
 */
export async function generateIR(
  systemPrompt: string,
  userPrompt: string,
  opts: LLMOptions,
): Promise<LLMResult> {
  const baseUrl = opts.baseUrl ?? "https://api.cerebras.ai/v1";
  const model = opts.model ?? "gpt-oss-120b";

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
      max_tokens: 2048,
      response_format: { type: "json_object" },
    }),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "(no body)");
    throw new Error(`Cerebras ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: ReadonlyArray<{ message?: { content?: string } }>;
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  };

  const raw = data.choices?.[0]?.message?.content;
  if (!raw) throw new Error("Cerebras: empty response");

  // The LLM may wrap the JSON in markdown fences — strip them.
  const json = stripFences(raw);
  const ir = parseIR(json);

  return { ir, raw: json, ...(data.usage ? { usage: data.usage } : {}) };
}

/** Strip ```json ... ``` fences if the LLM wrapped the JSON. */
function stripFences(s: string): string {
  const m = /```(?:json)?\s*\n?([\s\S]*?)\n?```/.exec(s);
  return (m?.[1] ?? s).trim();
}
