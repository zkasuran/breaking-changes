// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Shape checks for a release read back from storage or from the API. Anything that fails is
// dropped, so the page never renders a field it did not expect. Post links must point at bsky.app.

import { SENSITIVE } from "./text.ts";
import type { Change, Influence, Job, JobState, LogLine, Quote, Release, Shipped, Stable, Topic } from "./year.ts";

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Obj) : null);
const str = (x: unknown, max: number): string | null => (typeof x === "string" ? x.slice(0, max) : null);
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const iso = (x: unknown): string | null => (typeof x === "string" && ISO.test(x) ? x : null);

export function postLink(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 400) return null;
  try {
    const u = new URL(x);
    return u.protocol === "https:" && u.hostname === "bsky.app" && /^\/profile\/[^/]+\/post\/[A-Za-z0-9]+$/.test(u.pathname) ? u.href : null;
  } catch {
    return null;
  }
}

export function avatarLink(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 500) return null;
  try {
    const u = new URL(x);
    return u.protocol === "https:" && u.hostname === "cdn.bsky.app" ? u.href : null;
  } catch {
    return null;
  }
}

function list<T>(x: unknown, max: number, each: (v: unknown) => T | null): T[] {
  if (!Array.isArray(x)) return [];
  const out: T[] = [];
  for (const v of x.slice(0, max)) {
    const t = each(v);
    if (t !== null) out.push(t);
  }
  return out;
}

function quote(x: unknown): Quote | null {
  const q = obj(x);
  const url = postLink(q?.url);
  const at = iso(q?.at);
  const text = str(q?.text, 700);
  if (!q || !url || !at || text === null) return null;
  const context = str(q.context, 400);
  return context ? { url, at, text, context } : { url, at, text };
}

function influence(x: unknown): Influence | null {
  const i = obj(x);
  const a = obj(i?.author);
  const url = postLink(i?.url);
  const at = iso(i?.at);
  const text = str(i?.text, 700);
  const why = str(i?.why, 200);
  const handle = str(a?.handle, 253);
  if (!i || !url || !at || text === null || !why || !handle) return null;
  return { url, at, kind: i.kind === "repost" ? "repost" : "like", author: { handle, name: str(a?.name, 120) ?? handle }, text, why };
}

const KINDS = ["reversed", "softened", "hardened", "self-reported"] as const;

function change(x: unknown): Change | null {
  const c = obj(x);
  const after = quote(c?.after);
  const topic = str(c?.topic, 80);
  const then = str(c?.then, 160);
  const now = str(c?.now, 160);
  const kind = KINDS.find((k) => k === c?.kind);
  if (!c || !after || !topic || !then || !now || !kind || SENSITIVE.test(`${topic} ${then} ${now}`)) return null;
  const before = c.before === null ? null : quote(c.before);
  if (c.before !== null && !before) return null;
  return { topic, kind, before, after, then, now, influences: list(c.influences, 3, influence) };
}

function stable(x: unknown): Stable | null {
  const s = obj(x);
  const first = quote(s?.first);
  const last = quote(s?.last);
  const topic = str(s?.topic, 80);
  const view = str(s?.view, 160);
  return s && first && last && topic && view && !SENSITIVE.test(`${topic} ${view}`) ? { topic, view, first, last } : null;
}

function shipped(x: unknown): Shipped | null {
  const s = obj(x);
  const url = postLink(s?.url);
  const at = iso(s?.at);
  const title = str(s?.title, 100);
  const text = str(s?.text, 700);
  return s && url && at && title && text !== null ? { title, at, url, text, likes: num(s.likes) } : null;
}

function topic(x: unknown): Topic | null {
  const t = obj(x);
  const label = str(t?.label, 60);
  const q = Array.isArray(t?.quarters) ? t.quarters.slice(0, 4).map((v) => Math.min(1, Math.max(0, num(v)))) : [];
  if (!t || !label || q.length !== 4 || SENSITIVE.test(label)) return null;
  const trend = t.trend === "added" || t.trend === "deprecated" ? t.trend : "steady";
  const examples = list(t.examples, 3, (e) => {
    const o = obj(e);
    const url = postLink(o?.url);
    const author = str(o?.author, 253);
    const text = str(o?.text, 300);
    return o && url && author && text !== null ? { url, author, text } : null;
  });
  return { label, quarters: q as [number, number, number, number], trend, share: Math.min(1, Math.max(0, num(t.share))), examples };
}

function logLine(x: unknown): LogLine | null {
  const l = obj(x);
  const text = str(l?.text, 240);
  return l && text ? { ms: Math.max(0, num(l.ms)), text } : null;
}

const person = (x: unknown) => {
  const o = obj(x);
  const handle = str(o?.handle, 253);
  return o && handle ? { handle, name: str(o.name, 120) ?? handle, count: num(o.count) } : null;
};

export function validateRelease(x: unknown): Release | null {
  const r = obj(x);
  const s = obj(r?.stats);
  const did = str(r?.did, 300);
  const handle = str(r?.handle, 253);
  const builtAt = iso(r?.builtAt);
  if (!r || !s || !did?.startsWith("did:") || !handle || !builtAt) return null;
  return {
    version: str(r.version, 20) ?? "v2026",
    codename: str(r.codename, 60) ?? "",
    summary: str(r.summary, 400) ?? "",
    handle,
    did,
    name: str(r.name, 120) ?? handle,
    avatar: avatarLink(r.avatar),
    changes: list(r.changes, 12, change),
    stable: list(r.stable, 12, stable),
    shipped: list(r.shipped, 14, shipped),
    topics: list(r.topics, 10, topic),
    dependencies: list(r.dependencies, 10, person),
    contributors: list(r.contributors, 8, (v) => {
      const p = person(v);
      const o = obj(v);
      const followedAt = iso(o?.followedAt);
      return p && followedAt ? { handle: p.handle, name: p.name, followedAt, reads: num(o?.reads) } : null;
    }),
    links: list(r.links, 10, (v) => {
      const o = obj(v);
      const domain = str(o?.domain, 120);
      return o && domain && /^[a-z0-9.-]+$/i.test(domain) ? { domain, count: num(o.count) } : null;
    }),
    stats: {
      posts: num(s.posts),
      postsThisYear: num(s.postsThisYear),
      likes: num(s.likes),
      reposts: num(s.reposts),
      follows: num(s.follows),
      questions: num(s.questions),
      candidates: num(s.candidates),
      confirmed: num(s.confirmed),
      rejected: num(s.rejected),
      credits: num(s.credits),
      ms: num(s.ms),
      models: list(s.models, 8, (m) => str(m, 60)),
    },
    log: list(r.log, 50, logLine),
    builtAt,
  };
}

const STATES: JobState[] = ["queued", "reading", "finding", "diffing", "checking", "tracing", "writing", "done", "failed"];

export function validateJob(x: unknown): Job | null {
  const j = obj(x);
  const state = STATES.find((s) => s === j?.state);
  if (!j || !state) return null;
  const e = obj(j.error);
  const job: Job = {
    state,
    handle: str(j.handle, 253) ?? "",
    did: str(j.did, 300) ?? "",
    log: list(j.log, 50, logLine),
    startedAt: iso(j.startedAt) ?? "",
    updatedAt: iso(j.updatedAt) ?? "",
  };
  if (e && typeof e.code === "string") job.error = { code: e.code.slice(0, 30), message: str(e.message, 240) ?? "" };
  return job;
}
