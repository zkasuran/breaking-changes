// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Three model vendors through Netlify AI Gateway. The clients get no key and no base URL: Netlify
// injects both for each provider at runtime, so this code holds no key and no provider account.

import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { LIMITS } from "../../../shared/limits.ts";

export type Vendor = "anthropic" | "openai" | "gemini";

export interface AskResult {
  text: string;
  model: string;
  input: number;
  output: number;
}

export type Ask = (vendor: Vendor, models: readonly string[], system: string, user: string, maxTokens: number) => Promise<AskResult>;

/** USD per million tokens (input, output), from Netlify's AI Gateway price table, read 2026-12-11. */
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-haiku-4-5": [1, 5],
  "gpt-6-luna": [0.1, 0.5],
  "gpt-5.4-nano": [0.2, 1.25],
  "gpt-5.4-mini": [0.75, 4.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-flash-lite-latest": [0.25, 1.5],
};

/** Requests over this many input tokens bill at the long-context rate, for every token in them. */
const LONG: Record<string, [number, number, number]> = {
  "claude-haiku-5-5": [100_000, 0.5, 2.5],
};

/** Netlify bills 180 credits per USD of model usage. */
export function creditsFor(model: string, input: number, output: number): number {
  const long = LONG[model];
  const [pin, pout] = long && input > long[0] ? [long[1], long[2]] : (PRICES[model] ?? [1, 5]);
  return ((input * pin + output * pout) / 1_000_000) * 180;
}

export class AIError extends Error {
  readonly vendor: Vendor;
  constructor(message: string, vendor: Vendor) {
    super(message);
    this.vendor = vendor;
  }
}

let anthropic: Anthropic | null = null;
let openai: OpenAI | null = null;
let gemini: GoogleGenAI | null = null;

async function once(vendor: Vendor, model: string, system: string, user: string, maxTokens: number): Promise<AskResult> {
  const timeout = LIMITS.AI_TIMEOUT_MS;
  if (vendor === "anthropic") {
    anthropic ??= new Anthropic({ maxRetries: 1, timeout });
    const res = await anthropic.messages.create({
      model,
      max_tokens: maxTokens,
      // Reading and sorting needs no long deliberation, and thinking tokens would eat the output budget.
      thinking: { type: "disabled" },
      system,
      messages: [{ role: "user", content: user }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { text, model, input: res.usage.input_tokens, output: res.usage.output_tokens };
  }
  if (vendor === "openai") {
    openai ??= new OpenAI({ maxRetries: 1, timeout });
    const client = openai;
    const effort = model.startsWith("gpt-5") || model.startsWith("gpt-6") ? "none" : null;
    const call = (withEffort: boolean) =>
      client.responses.create({
        model,
        instructions: system,
        input: user,
        max_output_tokens: maxTokens,
        ...(withEffort && effort ? { reasoning: { effort } } : {}),
      });
    let res;
    try {
      res = await call(true);
    } catch (e) {
      // Some models reject an effort level; ask again without one before giving up on the model.
      if (status(e) === 400 && /reasoning/i.test(String((e as Error).message))) res = await call(false);
      else throw e;
    }
    return {
      text: res.output_text ?? "",
      model,
      input: res.usage?.input_tokens ?? 0,
      output: res.usage?.output_tokens ?? 0,
    };
  }
  gemini ??= new GoogleGenAI({});
  const res = await gemini.models.generateContent({
    model,
    contents: user,
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      temperature: 0,
      maxOutputTokens: maxTokens,
      abortSignal: AbortSignal.timeout(timeout),
    },
  });
  return {
    text: res.text ?? "",
    model,
    input: res.usageMetadata?.promptTokenCount ?? 0,
    output: (res.usageMetadata?.candidatesTokenCount ?? 0) + (res.usageMetadata?.thoughtsTokenCount ?? 0),
  };
}

function status(e: unknown): number {
  const s = (e as { status?: unknown; code?: unknown } | null)?.status ?? (e as { code?: unknown } | null)?.code;
  return typeof s === "number" ? s : 0;
}

/**
 * Calls the first model in the list and falls back to the next when a model is missing or the
 * provider fails. A rate limit waits once and retries the same model.
 */
export const ask: Ask = async (vendor, models, system, user, maxTokens) => {
  let last: unknown = null;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await once(vendor, model, system, user, maxTokens);
        if (out.text.length > LIMITS.AI_TEXT_MAX) throw new AIError(`${model} answered too much`, vendor);
        if (out.text.trim().length === 0) throw new AIError(`${model} returned no text`, vendor);
        return out;
      } catch (e) {
        last = e;
        if (status(e) === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 4000));
          continue;
        }
        break;
      }
    }
  }
  const msg = last instanceof Error ? last.message : String(last);
  throw new AIError(`${vendor} failed: ${msg.slice(0, 200)}`, vendor);
};

/** Pulls the first JSON object out of a model answer, tolerating code fences and chatter around it. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const t = text.slice(0, LIMITS.AI_TEXT_MAX);
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v: unknown = JSON.parse(t.slice(start, end + 1));
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Sums tokens and credits across every model call of one build. */
export class Meter {
  credits = 0;
  calls = 0;
  readonly models = new Set<string>();
  add(r: AskResult): AskResult {
    this.credits += creditsFor(r.model, r.input, r.output);
    this.calls++;
    this.models.add(r.model);
    return r;
  }
}
