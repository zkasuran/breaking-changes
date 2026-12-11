// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Netlify Blobs: releases, build jobs, the handle index and the daily spend guard.
// Everything read back is validated again before use.

import { createHash, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { didKey } from "../../../shared/handle.ts";
import { LIMITS } from "../../../shared/limits.ts";
import { validateJob, validateRelease } from "../../../shared/validate.ts";
import type { Job, JobState, LogLine, Release } from "../../../shared/year.ts";

const releases = () => getStore({ name: "releases", consistency: "strong" });
const guards = () => getStore({ name: "guard", consistency: "strong" });

const rKey = (did: string) => `r/${didKey(did)}`;
const jKey = (did: string) => `job/${didKey(did)}`;
const hKey = (handle: string) => `h/${handle.toLowerCase().replace(/[^a-z0-9.-]/g, "")}`;

export async function readRelease(did: string): Promise<Release | null> {
  const raw: unknown = await releases().get(rKey(did), { type: "json" });
  return raw ? validateRelease(raw) : null;
}

export async function writeRelease(r: Release): Promise<void> {
  await releases().setJSON(rKey(r.did), r);
  await releases().setJSON(hKey(r.handle), { did: r.did });
}

/** The DID last seen for a handle, so a release page can load without asking Bluesky. */
export async function didForHandle(handle: string): Promise<string | null> {
  const raw = (await releases().get(hKey(handle), { type: "json" })) as { did?: unknown } | null;
  return typeof raw?.did === "string" && raw.did.startsWith("did:") ? raw.did : null;
}

export async function rememberHandle(handle: string, did: string): Promise<void> {
  await releases().setJSON(hKey(handle), { did });
}

export async function readJob(did: string): Promise<{ job: Job; etag: string | undefined } | null> {
  const res = await releases().getWithMetadata(jKey(did), { type: "json" });
  if (!res) return null;
  const job = validateJob(res.data);
  return job ? { job, etag: res.etag } : null;
}

/** Writes a fresh queued job. Returns false when another request queued one first. */
export async function claimJob(did: string, handle: string, previousEtag: string | undefined): Promise<boolean> {
  const now = new Date().toISOString();
  const job: Job = { state: "queued", handle, did, log: [{ ms: 0, text: `Queued a release for @${handle}` }], startedAt: now, updatedAt: now };
  const res = previousEtag ? await releases().setJSON(jKey(did), job, { onlyIfMatch: previousEtag }) : await releases().setJSON(jKey(did), job, { onlyIfNew: true });
  return res.modified;
}

/** Appends a log line and moves the job to a new state. Only the build function writes here, one line at a time. */
export async function logJob(did: string, state: JobState, text: string, error?: Job["error"]): Promise<LogLine[]> {
  const cur = (await readJob(did))?.job;
  const now = new Date();
  const startedAt = cur?.startedAt ?? now.toISOString();
  const log: LogLine[] = [...(cur?.log ?? []), { ms: now.getTime() - Date.parse(startedAt), text: text.slice(0, 200) }].slice(-40);
  const job: Job = { state, handle: cur?.handle ?? "", did, log, startedAt, updatedAt: now.toISOString() };
  if (error) job.error = error;
  await releases().setJSON(jKey(did), job);
  return log;
}

export function jobIsLive(job: Job, nowMs = Date.now()): boolean {
  if (job.state === "done" || job.state === "failed") return false;
  return nowMs - Date.parse(job.updatedAt) < LIMITS.JOB_STALE_MS;
}

// ---- spend guard: build caps and model credits, with hashed visitor addresses only.

export interface Guard {
  day: string;
  builds: number;
  perIp: Record<string, number>;
  attempts: Record<string, number>;
  credits: number;
}

export interface MonthGuard {
  month: string;
  credits: number;
}

export type Refusal = "account" | "ip" | "day" | "credits" | "month";

/** One build, if today's caps and this month's credit ceiling allow it. Mutates and reports. */
export function takeBuild(g: Guard, m: MonthGuard, ip: string, account: string): Refusal | null {
  if ((g.attempts[account] ?? 0) >= LIMITS.ATTEMPTS_PER_ACCOUNT_PER_DAY) return "account";
  if (m.credits >= LIMITS.CREDITS_PER_MONTH) return "month";
  if (g.credits >= LIMITS.CREDITS_PER_DAY) return "credits";
  if (g.builds >= LIMITS.BUILDS_PER_DAY) return "day";
  if ((g.perIp[ip] ?? 0) >= LIMITS.BUILDS_PER_IP_PER_DAY) return "ip";
  g.builds++;
  g.perIp[ip] = (g.perIp[ip] ?? 0) + 1;
  g.attempts[account] = (g.attempts[account] ?? 0) + 1;
  return null;
}

export function ipHash(ip: string, secret: string, day: string): string {
  return createHash("sha256").update(`${day}|${secret}|${ip}`).digest("hex").slice(0, 20);
}

const isMap = (v: unknown): v is Record<string, number> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validGuard(x: unknown, day: string): Guard {
  const g = x as Partial<Guard> | null;
  if (!g || g.day !== day || typeof g.builds !== "number" || !isMap(g.perIp)) return { day, builds: 0, perIp: {}, attempts: {}, credits: 0 };
  return { day, builds: g.builds, perIp: g.perIp, attempts: isMap(g.attempts) ? g.attempts : {}, credits: typeof g.credits === "number" ? g.credits : 0 };
}

export function validMonth(x: unknown, month: string): MonthGuard {
  const m = x as Partial<MonthGuard> | null;
  return m && m.month === month && typeof m.credits === "number" ? { month, credits: m.credits } : { month, credits: 0 };
}

async function update<T>(key: string, read: (raw: unknown) => T, change: (v: T) => boolean): Promise<boolean> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await guards().getWithMetadata(key, { type: "json" });
    const v = read(res?.data ?? null);
    if (!change(v)) return false;
    const write = res?.etag ? await guards().setJSON(key, v, { onlyIfMatch: res.etag }) : await guards().setJSON(key, v, { onlyIfNew: true });
    if (write.modified) return true;
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
  }
  return false;
}

/** Takes one build from today's guard. Returns why it was refused, or null when it may run. */
export async function allowBuild(day: string, ip: string, account: string): Promise<Refusal | null> {
  const month = day.slice(0, 7);
  const m = validMonth(await guards().get(`m/${month}`, { type: "json" }), month);
  let refusal: Refusal | null = null;
  const ok = await update(
    `g/${day}`,
    (raw) => validGuard(raw, day),
    (g) => {
      refusal = takeBuild(g, m, ip, account);
      return refusal === null;
    },
  );
  return ok ? null : (refusal ?? "day");
}

/** Credits spent on models so far this month. */
export async function monthCredits(day: string): Promise<number> {
  const month = day.slice(0, 7);
  return validMonth(await guards().get(`m/${month}`, { type: "json" }), month).credits;
}

/** Adds what a finished build spent to today's and this month's totals. */
export async function addSpend(day: string, credits: number): Promise<void> {
  const month = day.slice(0, 7);
  await update(
    `g/${day}`,
    (raw) => validGuard(raw, day),
    (g) => {
      g.credits = Math.round((g.credits + credits) * 1000) / 1000;
      return true;
    },
  );
  await update(
    `m/${month}`,
    (raw) => validMonth(raw, month),
    (m) => {
      m.credits = Math.round((m.credits + credits) * 1000) / 1000;
      return true;
    },
  );
}

export function secretOk(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
