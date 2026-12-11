// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Every request has a timeout and every answer is checked for shape before the UI uses it.

import { avatarLink, validateJob, validateRelease } from "../../shared/validate.ts";
import type { Job, Release } from "../../shared/year.ts";

export type ReleaseAnswer =
  | { status: "ready"; release: Release }
  | { status: "building"; job: Job | null }
  | { status: "failed"; job: Job }
  | { status: "none" }
  | { status: "error"; code: string; message: string };

export type WriteAnswer =
  { status: "ready" | "building"; handle: string } | { status: "failed"; handle: string; job: Job | null } | { status: "error"; code: string; message: string };

export interface Card {
  handle: string;
  name: string;
  avatar: string | null;
  version: string;
  codename: string;
  summary: string;
  changes: number;
  stable: number;
  shipped: number;
  first: { topic: string; then: string; now: string } | null;
}

const MAX_BYTES = 800_000;

async function getJson(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<{ status: number; body: unknown }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal, headers: { accept: "application/json", ...(init.headers ?? {}) } });
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error("answer too large");
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function asObj(x: unknown): Record<string, unknown> {
  return typeof x === "object" && x !== null ? (x as Record<string, unknown>) : {};
}

function errorOf(status: number, body: Record<string, unknown>): { status: "error"; code: string; message: string } {
  return {
    status: "error",
    code: typeof body.code === "string" ? body.code.slice(0, 40) : `http_${status}`,
    message: typeof body.message === "string" ? body.message.slice(0, 240) : "Something went wrong. Try again in a minute.",
  };
}

export async function getRelease(who: string): Promise<ReleaseAnswer> {
  try {
    const { status, body } = await getJson(`/api/release?${new URLSearchParams({ who }).toString()}`);
    const b = asObj(body);
    if (b.status === "ready") {
      const release = validateRelease(b.release);
      return release ? { status: "ready", release } : { status: "error", code: "bad_answer", message: "The release came back in a shape this page does not know." };
    }
    if (b.status === "building") return { status: "building", job: validateJob(b.job) };
    if (b.status === "failed") {
      const job = validateJob(b.job);
      if (job) return { status: "failed", job };
    }
    if (b.status === "none") return { status: "none" };
    return errorOf(status, b);
  } catch {
    return { status: "error", code: "offline", message: "The release desk did not answer. Check your connection and try again." };
  }
}

export async function writeRelease(who: string): Promise<WriteAnswer> {
  try {
    const { status, body } = await getJson("/api/release", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who }) }, 20000);
    const b = asObj(body);
    const handle = typeof b.handle === "string" ? b.handle.slice(0, 253) : "";
    if ((b.status === "ready" || b.status === "building") && handle) return { status: b.status, handle };
    if (b.status === "failed" && handle) return { status: "failed", handle, job: validateJob(b.job) };
    return errorOf(status, b);
  } catch {
    return { status: "error", code: "offline", message: "The release desk did not answer. Check your connection and try again." };
  }
}

export async function getFeatured(): Promise<Card[]> {
  try {
    const { body } = await getJson("/api/featured", {}, 8000);
    const cards = asObj(body).cards;
    if (!Array.isArray(cards)) return [];
    return cards.slice(0, 6).flatMap((c) => {
      const o = asObj(c);
      if (typeof o.handle !== "string" || typeof o.codename !== "string") return [];
      const f = asObj(o.first);
      const first =
        typeof f.topic === "string" && typeof f.then === "string" && typeof f.now === "string"
          ? { topic: f.topic.slice(0, 80), then: f.then.slice(0, 160), now: f.now.slice(0, 160) }
          : null;
      return [
        {
          handle: o.handle.slice(0, 253),
          name: typeof o.name === "string" ? o.name.slice(0, 120) : o.handle,
          avatar: avatarLink(o.avatar),
          version: typeof o.version === "string" ? o.version.slice(0, 20) : "v2026",
          codename: o.codename.slice(0, 60),
          summary: typeof o.summary === "string" ? o.summary.slice(0, 400) : "",
          changes: Number(o.changes) || 0,
          stable: Number(o.stable) || 0,
          shipped: Number(o.shipped) || 0,
          first,
        },
      ];
    });
  } catch {
    return [];
  }
}
