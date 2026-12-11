// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Reads one person's public year on Bluesky with no account and no key. Posts, likes, reposts and
// follows are public records in the person's own repository; the liked posts themselves come from
// the public AppView. Busy accounts are read month by month, so the whole year is covered.

import type { Who } from "../../../shared/handle.ts";
import { LIMITS } from "../../../shared/limits.ts";
import type { Follow, LinkCard, OwnPost, Person, ReadPost, Year } from "../../../shared/year.ts";

const APPVIEW = "https://public.api.bsky.app/xrpc";
const PLC = "https://plc.directory";
const RESPONSE_MAX_BYTES = 6 * 1024 * 1024;

export type ReadFailure = "not-found" | "opted-out" | "unavailable";

export class ReadError extends Error {
  readonly code: ReadFailure;
  constructor(code: ReadFailure, message: string) {
    super(message);
    this.code = code;
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ReadOptions {
  fetch?: Fetch;
  now?: Date;
  onProgress?: (detail: string) => Promise<void> | void;
}

async function getJson(f: Fetch, url: string): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(LIMITS.FETCH_TIMEOUT_MS), redirect: "error" });
    } catch (e) {
      if (attempt === 0) continue;
      throw new ReadError("unavailable", `Bluesky did not answer: ${(e as Error).message.slice(0, 120)}`);
    }
    if (res.status === 429 || res.status >= 500) {
      await res.body?.cancel();
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new ReadError("unavailable", `Bluesky answered ${res.status}`);
    }
    const text = await res.text();
    if (text.length > RESPONSE_MAX_BYTES) throw new ReadError("unavailable", "Bluesky sent more than expected");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ReadError("unavailable", "Bluesky sent something that is not JSON");
    }
    if (!res.ok) {
      const err = (body as { error?: unknown; message?: unknown }) ?? {};
      const msg = `${String(err.error ?? res.status)} ${String(err.message ?? "")}`.trim();
      if (res.status === 400 || res.status === 404) throw new ReadError("not-found", msg.slice(0, 160));
      throw new ReadError("unavailable", msg.slice(0, 160));
    }
    return body;
  }
  throw new ReadError("unavailable", "Bluesky did not answer");
}

function q(params: Record<string, string | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.set(k, v);
  return u.toString();
}

/**
 * A repository host comes from the person's DID document, which anyone can write. Only a public
 * https host name on the default port is fetched, so a crafted document cannot point this
 * function at an internal address.
 */
export function safeHost(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".")) return null;
  if (/^[0-9.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|invalid|test|example|onion|arpa|home|lan|corp)$/.test(host)) return null;
  return `https://${host}`;
}

async function pdsOf(f: Fetch, did: string): Promise<string> {
  let doc: unknown;
  if (did.startsWith("did:plc:")) doc = await getJson(f, `${PLC}/${did}`);
  else if (did.startsWith("did:web:")) {
    const host = safeHost(`https://${did.slice("did:web:".length)}`);
    if (!host) throw new ReadError("not-found", "That DID points at a host we do not read");
    doc = await getJson(f, `${host}/.well-known/did.json`);
  } else throw new ReadError("not-found", "Unknown DID method");
  const services = (doc as { service?: unknown }).service;
  if (Array.isArray(services)) {
    for (const s of services) {
      const svc = s as { id?: unknown; type?: unknown; serviceEndpoint?: unknown };
      if (svc.id === "#atproto_pds" || svc.type === "AtprotoPersonalDataServer") {
        const host = safeHost(svc.serviceEndpoint);
        if (host) return host;
      }
    }
  }
  throw new ReadError("not-found", "No public repository host for that account");
}

const B32 = "234567abcdefghijklmnopqrstuvwxyz";

/** The record key a record created at this moment would get. Repositories list keys newest first. */
export function tidFor(ms: number): string {
  let n = (BigInt(Math.max(0, Math.floor(ms))) * 1000n) << 10n;
  let out = "";
  for (let i = 0; i < 13; i++) {
    out = B32[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return out;
}

/** Calendar months from `from` to `now`, newest first, as [start, end) in milliseconds. */
export function monthsBetween(from: string, now: Date): { start: number; end: number; iso: string }[] {
  const out: { start: number; end: number; iso: string }[] = [];
  const f = new Date(from);
  let y = now.getUTCFullYear();
  let m = now.getUTCMonth();
  for (let guard = 0; guard < 60; guard++) {
    const start = Date.UTC(y, m, 1);
    if (start < Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), 1)) break;
    const end = Math.min(Date.UTC(y, m + 1, 1), now.getTime() + 1);
    out.push({ start, end, iso: new Date(start).toISOString().slice(0, 7) });
    m--;
    if (m < 0) {
      m = 11;
      y--;
    }
  }
  return out;
}

function rkeyOf(uri: string): string {
  return uri.split("/").pop() ?? "";
}

export function postUrl(authorHandleOrDid: string, uri: string): string {
  return `https://bsky.app/profile/${authorHandleOrDid}/post/${rkeyOf(uri)}`;
}

function clean(text: unknown, max: number = LIMITS.POST_CHARS_MAX): string {
  if (typeof text !== "string") return "";
  const flat = text
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function linkOf(embed: unknown): LinkCard | undefined {
  const e = embed as { external?: { uri?: unknown; title?: unknown }; media?: unknown } | null | undefined;
  if (!e) return undefined;
  const ext = e.external ?? (e.media as { external?: { uri?: unknown; title?: unknown } } | undefined)?.external;
  if (!ext || typeof ext.uri !== "string") return undefined;
  try {
    const u = new URL(ext.uri);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    return { url: u.toString().slice(0, 500), title: clean(ext.title, 160), domain: u.hostname.replace(/^www\./, "") };
  } catch {
    return undefined;
  }
}

/** The quoted record's URI in a post record's embed (record or record-with-media). */
function quoteUriOf(embed: unknown): string | undefined {
  const e = embed as { $type?: string; record?: { uri?: unknown; record?: { uri?: unknown } } } | null | undefined;
  if (!e?.$type) return undefined;
  const uri = e.$type === "app.bsky.embed.recordWithMedia" ? e.record?.record?.uri : e.record?.uri;
  return typeof uri === "string" && uri.includes("/app.bsky.feed.post/") ? uri : undefined;
}

export async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

export interface Profile {
  did: string;
  handle: string;
  name: string;
  avatar: string | null;
  optedOut: boolean;
}

async function profileOf(f: Fetch, actor: string): Promise<Profile> {
  const p = (await getJson(f, `${APPVIEW}/app.bsky.actor.getProfile?${q({ actor })}`)) as {
    did?: unknown;
    handle?: unknown;
    displayName?: unknown;
    avatar?: unknown;
    labels?: { val?: unknown }[];
  };
  if (typeof p.did !== "string" || typeof p.handle !== "string") throw new ReadError("not-found", "No such Bluesky account");
  const optedOut = Array.isArray(p.labels) && p.labels.some((l) => l?.val === "!no-unauthenticated");
  const avatar = typeof p.avatar === "string" && p.avatar.startsWith("https://cdn.bsky.app/") ? p.avatar : null;
  return { did: p.did, handle: p.handle, name: clean(p.displayName, 80) || p.handle, avatar, optedOut };
}

interface Rec {
  uri: string;
  at: string;
  value: Record<string, unknown>;
}

/** The newest records of one collection inside [start, end), at most `cap` of them. */
async function readMonth(f: Fetch, pds: string, did: string, collection: string, start: number, end: number, cap: number): Promise<{ recs: Rec[]; capped: boolean }> {
  const recs: Rec[] = [];
  const startIso = new Date(start).toISOString();
  let cursor: string | undefined = tidFor(end);
  for (let page = 0; page < 20 && cursor; page++) {
    const body = (await getJson(f, `${pds}/xrpc/com.atproto.repo.listRecords?${q({ repo: did, collection, limit: "100", cursor })}`)) as {
      records?: unknown[];
      cursor?: unknown;
    };
    const list = Array.isArray(body.records) ? body.records : [];
    let older = false;
    for (const r of list) {
      const rec = r as { uri?: unknown; value?: Record<string, unknown> };
      const at = typeof rec.value?.createdAt === "string" ? rec.value.createdAt : "";
      if (typeof rec.uri !== "string" || !rec.value || !at) continue;
      if (at < startIso) {
        older = true;
        continue;
      }
      if (at >= new Date(end).toISOString()) continue;
      recs.push({ uri: rec.uri, at, value: rec.value });
      if (recs.length >= cap) return { recs, capped: true };
    }
    cursor = typeof body.cursor === "string" ? body.cursor : undefined;
    if (older || list.length === 0) break;
  }
  return { recs, capped: false };
}

async function getPostViews(f: Fetch, uris: string[]): Promise<Map<string, Record<string, unknown>>> {
  const unique = [...new Set(uris.filter((u) => u.startsWith("at://") && u.includes("/app.bsky.feed.post/")))];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 25) chunks.push(unique.slice(i, i + 25));
  const views = new Map<string, Record<string, unknown>>();
  await pool(chunks, LIMITS.FETCH_CONCURRENCY, async (chunk) => {
    const params = new URLSearchParams();
    for (const u of chunk) params.append("uris", u);
    const body = (await getJson(f, `${APPVIEW}/app.bsky.feed.getPosts?${params.toString()}`)) as { posts?: unknown[] };
    for (const p of Array.isArray(body.posts) ? body.posts : []) {
      const post = p as Record<string, unknown>;
      if (typeof post.uri === "string") views.set(post.uri, post);
    }
  });
  return views;
}

function viewText(view: Record<string, unknown> | undefined, max: number): { author: string; text: string } | undefined {
  if (!view) return undefined;
  const rec = view.record as { text?: unknown } | undefined;
  const a = view.author as { handle?: unknown } | undefined;
  const text = clean(rec?.text, max);
  return text ? { author: String(a?.handle ?? ""), text } : undefined;
}

/** Fills in the replied-to and quoted posts of a few own posts (the ones a model will judge). */
export async function addContext(posts: OwnPost[], f: Fetch = fetch): Promise<void> {
  const need = posts.filter((p) => (p.parentUri && !p.parent) || (p.quoteUri && !p.quote));
  if (need.length === 0) return;
  const views = await getPostViews(
    f,
    need.flatMap((p) => [p.parentUri, p.quoteUri].filter((u): u is string => typeof u === "string")),
  );
  for (const p of need) {
    const parent = p.parentUri ? viewText(views.get(p.parentUri), 280) : undefined;
    if (parent) p.parent = parent;
    const quote = p.quoteUri ? viewText(views.get(p.quoteUri), 280) : undefined;
    if (quote) p.quote = quote;
  }
}

/** Like and repost counts for a few own posts (the shipped list). */
export async function addCounts(posts: OwnPost[], f: Fetch = fetch): Promise<void> {
  const views = await getPostViews(
    f,
    posts.map((p) => p.uri),
  );
  for (const p of posts) {
    const v = views.get(p.uri);
    if (!v) continue;
    p.likes = Number(v.likeCount ?? 0) || 0;
    p.reposts = Number(v.repostCount ?? 0) || 0;
  }
}

/** Finds the account behind a handle or DID, quickly, before any build is queued. */
export async function lookup(who: Who, f: Fetch = fetch): Promise<Profile> {
  let did: string;
  if (who.kind === "did") did = who.did;
  else {
    const r = (await getJson(f, `${APPVIEW}/com.atproto.identity.resolveHandle?${q({ handle: who.handle })}`)) as { did?: unknown };
    if (typeof r.did !== "string") throw new ReadError("not-found", "No such Bluesky handle");
    did = r.did;
  }
  return profileOf(f, did);
}

/** Reads the whole public year of one person. Throws ReadError with a code the page can explain. */
export async function readYear(who: Who, opts: ReadOptions = {}): Promise<Year> {
  const f = opts.fetch ?? fetch;
  const now = opts.now ?? new Date();
  const started = Date.now();
  const progress = opts.onProgress ?? (() => undefined);
  const yearStart = Date.UTC(LIMITS.YEAR, 0, 1);

  let did: string;
  if (who.kind === "did") did = who.did;
  else {
    const r = (await getJson(f, `${APPVIEW}/com.atproto.identity.resolveHandle?${q({ handle: who.handle })}`)) as { did?: unknown };
    if (typeof r.did !== "string") throw new ReadError("not-found", "No such Bluesky handle");
    did = r.did;
  }
  const prof = await profileOf(f, did);
  if (prof.optedOut) throw new ReadError("opted-out", "This account asks apps not to show it to people who are signed out");
  await progress(`Found @${prof.handle}`);
  const pds = await pdsOf(f, prof.did);

  const months = monthsBetween(LIMITS.POSTS_FROM, now);
  type Task = { collection: string; start: number; end: number; cap: number };
  const tasks: Task[] = [];
  for (const mo of months) {
    const inYear = mo.start >= yearStart;
    tasks.push({ collection: "app.bsky.feed.post", start: mo.start, end: mo.end, cap: inYear ? LIMITS.POSTS_PER_MONTH : LIMITS.POSTS_PER_MONTH_BEFORE });
    if (inYear) {
      tasks.push({ collection: "app.bsky.feed.like", start: mo.start, end: mo.end, cap: LIMITS.LIKES_PER_MONTH });
      tasks.push({ collection: "app.bsky.feed.repost", start: mo.start, end: mo.end, cap: LIMITS.REPOSTS_PER_MONTH });
    }
  }
  let done = 0;
  const results = await pool(tasks, LIMITS.FETCH_CONCURRENCY, async (t) => {
    const r = await readMonth(f, pds, prof.did, t.collection, t.start, t.end, t.cap);
    done++;
    if (done % 6 === 0) await progress(`Read ${done} of ${tasks.length} monthly batches of posts, likes and reposts`);
    return { task: t, ...r };
  });
  const follows = await readMonth(f, pds, prof.did, "app.bsky.graph.follow", yearStart, now.getTime() + 1, LIMITS.FOLLOWS_MAX);

  let capped = follows.capped;
  const posts: OwnPost[] = [];
  const refs: { subject: string; at: string; kind: "like" | "repost" }[] = [];
  for (const r of results) {
    capped ||= r.capped;
    for (const rec of r.recs) {
      if (r.task.collection === "app.bsky.feed.post") {
        const v = rec.value as { text?: unknown; reply?: { parent?: { uri?: unknown } }; embed?: unknown };
        const own: OwnPost = { id: "", uri: rec.uri, url: postUrl(prof.handle, rec.uri), at: rec.at, text: clean(v.text), likes: 0, reposts: 0 };
        if (typeof v.reply?.parent?.uri === "string") own.parentUri = v.reply.parent.uri;
        const quoteUri = quoteUriOf(v.embed);
        if (quoteUri) own.quoteUri = quoteUri;
        const link = linkOf(v.embed);
        if (link) own.link = link;
        if (own.text || own.link) posts.push(own);
      } else {
        const subj = (rec.value as { subject?: { uri?: unknown } }).subject;
        if (typeof subj?.uri === "string") refs.push({ subject: subj.uri, at: rec.at, kind: r.task.collection.endsWith("like") ? "like" : "repost" });
      }
    }
  }
  posts.sort((a, b) => (a.at < b.at ? -1 : 1));
  posts.forEach((p, i) => (p.id = `p${i + 1}`));
  const likes = refs.filter((r) => r.kind === "like").length;
  await progress(`Read ${posts.length} of your posts, ${likes} likes and ${refs.length - likes} reposts`);

  const views = await getPostViews(
    f,
    refs.map((r) => r.subject),
  );
  const read: ReadPost[] = [];
  let unreadable = 0;
  for (const ref of refs) {
    const post = views.get(ref.subject);
    const a = post?.author as { did?: unknown; handle?: unknown; displayName?: unknown } | undefined;
    const rec = post?.record as { text?: unknown; createdAt?: unknown } | undefined;
    const text = clean(rec?.text);
    const link = linkOf(post?.embed);
    if (!post || (!text && !link) || a?.did === prof.did) {
      if (!post || (!text && !link)) unreadable++;
      continue;
    }
    const author: Person = { did: String(a?.did ?? ""), handle: String(a?.handle ?? ""), name: clean(a?.displayName, 80) || String(a?.handle ?? "") };
    const item: ReadPost = {
      id: "",
      uri: ref.subject,
      url: postUrl(author.handle || author.did, ref.subject),
      kind: ref.kind,
      at: ref.at,
      postedAt: typeof rec?.createdAt === "string" ? rec.createdAt : ref.at,
      author,
      text,
    };
    if (link) item.link = link;
    read.push(item);
  }
  read.sort((x, y) => (x.at < y.at ? -1 : 1));
  read.forEach((r, i) => (r.id = `r${i + 1}`));
  const followList: Follow[] = follows.recs.map((r) => ({ did: String((r.value as { subject?: unknown }).subject ?? ""), at: r.at })).filter((x) => x.did.startsWith("did:"));
  const yearIso = new Date(yearStart).toISOString();

  return {
    did: prof.did,
    handle: prof.handle,
    name: prof.name,
    avatar: prof.avatar,
    posts,
    read,
    follows: followList,
    counts: {
      posts: posts.length,
      postsThisYear: posts.filter((p) => p.at >= yearIso).length,
      likes,
      reposts: refs.length - likes,
      follows: followList.length,
      unreadable,
      capped,
    },
    fetchedAt: now.toISOString(),
    ms: Date.now() - started,
  };
}

/** Display names and handles for a few accounts (the contributors list). */
export async function profilesOf(dids: string[], f: Fetch = fetch): Promise<Map<string, Person>> {
  const out = new Map<string, Person>();
  for (let i = 0; i < dids.length; i += 25) {
    const params = new URLSearchParams();
    for (const d of dids.slice(i, i + 25)) params.append("actors", d);
    const body = (await getJson(f, `${APPVIEW}/app.bsky.actor.getProfiles?${params.toString()}`)) as { profiles?: unknown[] };
    for (const p of Array.isArray(body.profiles) ? body.profiles : []) {
      const pr = p as { did?: unknown; handle?: unknown; displayName?: unknown };
      if (typeof pr.did === "string" && typeof pr.handle === "string") out.set(pr.did, { did: pr.did, handle: pr.handle, name: clean(pr.displayName, 80) || pr.handle });
    }
  }
  return out;
}
