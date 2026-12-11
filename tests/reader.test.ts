// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// The Bluesky reader against a fake network: what it reads, what it refuses and where it never goes.

import { describe, expect, it } from "vitest";
import { readYear, ReadError, tidFor, type Fetch } from "../netlify/functions/_lib/bluesky.ts";

const DID = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const FRIEND = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
const PDS = "https://pds.fixture.social";

interface Fixture {
  labels?: { val: string }[];
  pds?: string;
  posts?: { rkey: string; at: string; text: string; parent?: string }[];
  likes?: { at: string; subject: string }[];
}

function fakeNet(fx: Fixture): { fetch: Fetch; seen: string[] } {
  const seen: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetch: Fetch = async (raw) => {
    const url = new URL(raw);
    seen.push(url.origin + url.pathname);
    const p = url.searchParams;
    if (url.pathname.endsWith("com.atproto.identity.resolveHandle"))
      return p.get("handle") === "someone.fixture.social" ? json({ did: DID }) : json({ error: "InvalidRequest", message: "Unable to resolve handle" }, 400);
    if (url.pathname.endsWith("app.bsky.actor.getProfile")) return json({ did: DID, handle: "someone.fixture.social", displayName: "Some One", labels: fx.labels ?? [] });
    if (url.origin === "https://plc.directory") return json({ service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: fx.pds ?? PDS }] });
    if (url.pathname.endsWith("com.atproto.repo.listRecords")) {
      const cursor = p.get("cursor") ?? "zzzzzzzzzzzzz";
      const coll = p.get("collection");
      const rows =
        coll === "app.bsky.feed.post"
          ? (fx.posts ?? []).map((x) => ({
              uri: `at://${DID}/app.bsky.feed.post/${x.rkey}`,
              value: { text: x.text, createdAt: x.at, ...(x.parent ? { reply: { parent: { uri: x.parent }, root: { uri: x.parent } } } : {}) },
            }))
          : coll === "app.bsky.feed.like"
            ? (fx.likes ?? []).map((x, i) => ({ uri: `at://${DID}/app.bsky.feed.like/l${i}`, value: { createdAt: x.at, subject: { uri: x.subject } } }))
            : [];
      // A repository lists records newest first, starting below the cursor key.
      const keyed = rows
        .map((r) => ({ r, key: tidFor(Date.parse(String((r.value as { createdAt: string }).createdAt))) }))
        .filter((x) => x.key < cursor)
        .sort((a, b) => (a.key < b.key ? 1 : -1));
      return json({ records: keyed.slice(0, 100).map((x) => x.r), ...(keyed.length > 100 ? { cursor: keyed[99]?.key } : {}) });
    }
    if (url.pathname.endsWith("app.bsky.feed.getPosts")) {
      const uris = p.getAll("uris");
      return json({
        posts: uris
          .filter((u) => u.includes(FRIEND))
          .map((u) => ({
            uri: u,
            author: { did: FRIEND, handle: "friend.fixture.social", displayName: "Friend" },
            record: { text: `Friend post ${u.slice(-3)}`, createdAt: "2026-02-01T00:00:00.000Z" },
          })),
      });
    }
    return json({ error: "NotFound" }, 404);
  };
  return { fetch, seen };
}

const NOW = new Date("2026-12-11T00:00:00Z");

describe("readYear", () => {
  it("reads own posts from the repository and liked posts from the AppView", async () => {
    const net = fakeNet({
      posts: [
        { rkey: "p1", at: "2025-09-03T10:00:00.000Z", text: "I think git is a superpower every engineer should master" },
        { rkey: "p2", at: "2026-05-08T10:00:00.000Z", text: "I used to say so but now Claude Code does my git", parent: `at://${FRIEND}/app.bsky.feed.post/xyz` },
        { rkey: "p0", at: "2025-03-01T10:00:00.000Z", text: "Too old to read" },
      ],
      likes: [
        { at: "2026-02-02T00:00:00.000Z", subject: `at://${FRIEND}/app.bsky.feed.post/aaa` },
        { at: "2026-03-02T00:00:00.000Z", subject: `at://${FRIEND}/app.bsky.feed.post/bbb` },
        { at: "2026-04-02T00:00:00.000Z", subject: "at://did:plc:cccccccccccccccccccccccc/app.bsky.feed.post/gone" },
      ],
    });
    const year = await readYear({ kind: "handle", handle: "someone.fixture.social" }, { fetch: net.fetch, now: NOW });
    expect(year.did).toBe(DID);
    expect(year.posts.map((p) => p.text)).toEqual(["I think git is a superpower every engineer should master", "I used to say so but now Claude Code does my git"]);
    expect(year.posts[1]?.parentUri).toBe(`at://${FRIEND}/app.bsky.feed.post/xyz`);
    expect(year.posts[1]?.url).toBe("https://bsky.app/profile/someone.fixture.social/post/p2");
    expect(year.counts.postsThisYear).toBe(1);
    expect(year.read.map((r) => r.text)).toEqual(["Friend post aaa", "Friend post bbb"]);
    expect(year.counts.unreadable).toBe(1);
    expect(year.read[0]?.at).toBe("2026-02-02T00:00:00.000Z");
  });

  it("refuses an account that asks apps not to show it to signed-out people, before reading anything", async () => {
    const net = fakeNet({ labels: [{ val: "!no-unauthenticated" }] });
    await expect(readYear({ kind: "handle", handle: "someone.fixture.social" }, { fetch: net.fetch, now: NOW })).rejects.toMatchObject({ code: "opted-out" });
    expect(net.seen.some((u) => u.includes("listRecords"))).toBe(false);
  });

  it("never fetches a repository host that points inside a network", async () => {
    const net = fakeNet({ pds: "http://169.254.169.254" });
    await expect(readYear({ kind: "did", did: DID }, { fetch: net.fetch, now: NOW })).rejects.toBeInstanceOf(ReadError);
    expect(net.seen.some((u) => u.includes("169.254"))).toBe(false);
  });

  it("reports an unknown handle as not found", async () => {
    const net = fakeNet({});
    await expect(readYear({ kind: "handle", handle: "nobody.fixture.social" }, { fetch: net.fetch, now: NOW })).rejects.toMatchObject({ code: "not-found" });
  });
});
