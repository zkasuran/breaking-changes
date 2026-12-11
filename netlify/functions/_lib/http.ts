// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0

import { LIMITS } from "../../../shared/limits.ts";

export interface CacheRule {
  /** Seconds browsers may keep it. */
  browser?: number;
  /** Seconds Netlify's CDN may keep it. */
  cdn?: number;
  /** Query parameters that make a different cache entry on the CDN. */
  varyQuery?: string[];
}

export function json(body: unknown, status = 200, cache: CacheRule = {}): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
  });
  if (cache.browser || cache.cdn) {
    headers.set("cache-control", `public, max-age=${cache.browser ?? 0}`);
    if (cache.cdn) headers.set("netlify-cdn-cache-control", `public, durable, max-age=${cache.cdn}, stale-while-revalidate=60`);
    if (cache.varyQuery?.length) headers.set("netlify-vary", `query=${cache.varyQuery.join("|")}`);
  } else {
    headers.set("cache-control", "no-store");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function problem(status: number, code: string, message: string, extra: Record<string, unknown> = {}): Response {
  return json({ status: "error", code, message, ...extra }, status);
}

/** Reads a JSON body of at most BODY_MAX_BYTES. Returns undefined when it is missing, too big or not JSON. */
export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > LIMITS.BODY_MAX_BYTES) return undefined;
  const text = await req.text();
  if (text.length === 0 || text.length > LIMITS.BODY_MAX_BYTES) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function secret(): string | undefined {
  const v = process.env.DESK_SECRET;
  return v && v.length >= 32 ? v : undefined;
}

export function today(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}
