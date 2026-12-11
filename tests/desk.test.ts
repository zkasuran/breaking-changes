// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// The release desk with scripted models: what it keeps, what it drops and where every quote comes from.

import { describe, expect, it } from "vitest";
import type { Ask } from "../netlify/functions/_lib/ai.ts";
import {
  buildRelease,
  CHECKER_SYSTEM,
  DIFFER_SYSTEM,
  FINDER_SYSTEM,
  influencePool,
  readChecker,
  readDiff,
  readFinder,
  readTopics,
  type Candidate,
  type Question,
} from "../netlify/functions/_lib/desk.ts";
import type { Change, OwnPost, ReadPost, Year } from "../shared/year.ts";

const post = (id: string, at: string, text: string): OwnPost => ({
  id,
  uri: `at://did:plc:me/app.bsky.feed.post/${id}`,
  url: `https://bsky.app/profile/me.fixture.social/post/${id}`,
  at,
  text,
  likes: 0,
  reposts: 0,
});
const readPost = (id: string, at: string, text: string): ReadPost => ({
  id,
  uri: `at://did:plc:friend/app.bsky.feed.post/${id}`,
  url: `https://bsky.app/profile/friend.fixture.social/post/${id}`,
  kind: "like",
  at,
  postedAt: at,
  author: { did: "did:plc:friend", handle: "friend.fixture.social", name: "Friend" },
  text,
});

const POSTS: OwnPost[] = [
  post("p1", "2025-09-03T10:00:00.000Z", "I think terminal coding agents are a toy and nobody ships real work with them"),
  post("p2", "2026-01-15T10:00:00.000Z", "Shipped: my new site for street name history is live today"),
  post("p3", "2026-03-10T10:00:00.000Z", "Still convinced GUIs beat terminal interfaces for most developers"),
  post("p4", "2026-06-20T10:00:00.000Z", "Honestly terminal coding agents now do most of my real work, I was wrong"),
  post("p5", "2026-09-01T10:00:00.000Z", "GUIs beat terminal interfaces, thirty years on I have not changed my mind"),
  post("p6", "2026-10-01T10:00:00.000Z", "Lunch was good today and the weather is nice outside"),
];
const READ: ReadPost[] = [
  readPost("r1", "2026-02-01T00:00:00.000Z", "Coding agents in the terminal shipped our whole migration this week"),
  readPost("r2", "2026-04-01T00:00:00.000Z", "My dog is asleep on the couch again"),
  readPost("r3", "2026-05-01T00:00:00.000Z", "Agents wrote 80% of our real work code this quarter, terminal first"),
  readPost("r4", "2026-08-01T00:00:00.000Z", "Terminal coding agents after the change date should not count"),
];
const byId = new Map(POSTS.map((p) => [p.id, p]));

function year(): Year {
  return {
    did: "did:plc:me",
    handle: "me.fixture.social",
    name: "Me",
    avatar: null,
    posts: POSTS.map((p) => ({ ...p })),
    read: [
      ...READ,
      ...Array.from({ length: 12 }, (_, i) => readPost(`r${10 + i}`, `2026-0${(i % 9) + 1}-05T00:00:00.000Z`, `Filler post number ${i} about dogs and terminal agents`)),
    ],
    follows: [{ did: "did:plc:friend", at: "2026-01-02T00:00:00.000Z" }],
    counts: { posts: 6, postsThisYear: 5, likes: 16, reposts: 0, follows: 1, unreadable: 0, capped: false },
    fetchedAt: "2026-12-11T00:00:00.000Z",
    ms: 10,
  };
}

describe("readFinder", () => {
  it("keeps questions whose posts exist and share their words, and launches from this year", () => {
    const out = readFinder(
      {
        questions: [
          { question: "Are terminal coding agents good for real work?", keywords: ["terminal", "coding agents", "real work"], posts: ["p1", "p4", "p6", "p999"] },
          { question: "Vague", keywords: ["x"], posts: ["p1"] },
        ],
        shipped: [
          { post: "p2", title: "Street name history site" },
          { post: "p1", title: "Too early to count" },
          { post: "nope", title: "Missing" },
        ],
      },
      byId,
    );
    expect(out.questions).toHaveLength(1);
    expect(out.questions[0]?.posts).toEqual(["p1", "p4"]);
    expect(out.ships).toEqual([{ post: "p2", title: "Street name history site" }]);
  });

  it("survives garbage", () => {
    expect(readFinder(null, byId)).toEqual({ questions: [], ships: [] });
    expect(readFinder({ questions: "x", shipped: [1, null, {}] }, byId)).toEqual({ questions: [], ships: [] });
  });
});

const Q: Question = { question: "Are terminal coding agents good for real work?", keywords: ["terminal", "coding agents", "real work"], posts: ["p1", "p4"] };

describe("readDiff", () => {
  const seen = [byId.get("p1")!, byId.get("p3")!, byId.get("p4")!, byId.get("p5")!];

  it("turns a confident change between two seen posts into a candidate", () => {
    const d = readDiff(
      { verdict: "changed", before: "p1", after: "p4", kind: "reversed", then: "You thought agents were toys.", now: "You let agents do real work.", confidence: 0.9 },
      Q,
      seen,
    );
    expect(d.candidate).toMatchObject({ before: "p1", after: "p4", kind: "reversed" });
  });

  it("refuses ids the model was not shown, wrong order, last year's change and low confidence", () => {
    expect(readDiff({ verdict: "changed", before: "p1", after: "p2", then: "a", now: "b", confidence: 0.9 }, Q, seen).candidate).toBeUndefined();
    expect(readDiff({ verdict: "changed", before: "p4", after: "p1", then: "a", now: "b", confidence: 0.9 }, Q, seen).candidate).toBeUndefined();
    expect(readDiff({ verdict: "changed", before: "p1", after: "p4", then: "a", now: "b", confidence: 0.3 }, Q, seen).candidate).toBeUndefined();
  });

  it("keeps a stable view only when its posts are at least eight weeks apart", () => {
    expect(readDiff({ verdict: "stable", before: "p3", after: "p5", now: "You prefer GUIs.", confidence: 0.9 }, Q, seen).stable?.view).toBe("You prefer GUIs.");
    const near = [post("a", "2026-03-01T00:00:00.000Z", "GUIs win"), post("b", "2026-03-20T00:00:00.000Z", "GUIs still win")];
    expect(readDiff({ verdict: "stable", before: "a", after: "b", now: "You prefer GUIs.", confidence: 0.9 }, Q, near).stable).toBeUndefined();
  });
});

describe("readChecker", () => {
  const c: Candidate = { before: "p1", after: "p4", kind: "reversed", topic: "Terminal agents", then: "t", now: "n", keywords: [] };

  it("copies both quotes from the posts, whatever the model says", () => {
    const change = readChecker(
      { verdict: "change", kind: "reversed", topic: "Terminal agents", then: "You thought they were toys.", now: "You use them daily.", confidence: 0.95, text: "INVENTED QUOTE" },
      c,
      byId,
    );
    expect(change?.before?.text).toBe(byId.get("p1")?.text);
    expect(change?.after.text).toBe(byId.get("p4")?.text);
    expect(JSON.stringify(change)).not.toContain("INVENTED");
  });

  it("drops a no, a weak yes and a yes with nothing to say", () => {
    expect(readChecker({ verdict: "no", confidence: 0.99 }, c, byId)).toBeNull();
    expect(readChecker({ verdict: "change", then: "a", now: "b", confidence: 0.5 }, c, byId)).toBeNull();
    expect(readChecker(null, c, byId)).toBeNull();
  });

  it("marks a one-post change as self-reported", () => {
    const self: Candidate = { ...c, before: null, kind: "self-reported" };
    expect(readChecker({ verdict: "change", kind: "reversed", then: "a", now: "b", confidence: 0.9 }, self, byId)?.kind).toBe("self-reported");
  });
});

describe("readTopics", () => {
  const sample = [
    readPost("a1", "2026-01-10T00:00:00.000Z", "x"),
    readPost("a2", "2026-02-10T00:00:00.000Z", "x"),
    readPost("a3", "2026-07-10T00:00:00.000Z", "x"),
    readPost("a4", "2026-08-10T00:00:00.000Z", "x"),
    readPost("a5", "2026-10-10T00:00:00.000Z", "x"),
    readPost("a6", "2026-11-10T00:00:00.000Z", "x"),
  ];

  it("counts each sampled post once, per quarter, and drops vague labels", () => {
    const t = readTopics({ topics: ["Dog photos", "Technology"], posts: { a1: 1, a2: 1, a3: 1, a4: 2, a5: 2, a6: 2, zz: 1 } }, sample);
    expect(t.map((x) => x.label)).toEqual(["Dog photos"]);
    expect(t[0]?.share).toBeCloseTo(3 / 6);
    expect(t[0]?.quarters).toEqual([1, 0, 0.5, 0]);
  });
});

describe("influencePool", () => {
  it("reads only posts liked between the two dates that share the change's words", () => {
    const change: Change = {
      topic: "terminal coding agents",
      kind: "reversed",
      before: { url: POSTS[0]!.url, at: POSTS[0]!.at, text: POSTS[0]!.text },
      after: { url: POSTS[3]!.url, at: POSTS[3]!.at, text: POSTS[3]!.text },
      then: "t",
      now: "n",
      influences: [],
    };
    expect(influencePool(change, ["terminal", "coding agents", "real work"], READ).map((r) => r.id)).toEqual(["r1", "r3"]);
  });
});

describe("buildRelease", () => {
  it("writes a release where every quote is a real post and the models only chose ids", async () => {
    const calls: string[] = [];
    const ask: Ask = async (vendor, models, system, user) => {
      calls.push(`${vendor}:${models[0]}`);
      const reply = (o: unknown) => ({ text: JSON.stringify(o), model: models[0] ?? "", input: user.length / 4, output: 50 });
      if (system === FINDER_SYSTEM) {
        return reply({
          questions: [
            { question: "Are terminal coding agents good for real work?", keywords: ["terminal", "coding agents", "real work"], posts: ["p1", "p4"] },
            { question: "Are GUIs better than terminal interfaces?", keywords: ["guis", "terminal interfaces"], posts: ["p3", "p5"] },
          ],
          shipped: [{ post: "p2", title: "Street name history site" }],
        });
      }
      if (system.startsWith("You sort the posts")) return reply({ topics: ["Terminal agents"], posts: { r1: 1, r3: 1, r4: 1 } });
      if (system === DIFFER_SYSTEM) {
        return user.includes("GUIs better")
          ? reply({ verdict: "stable", before: "p3", after: "p5", now: "You prefer GUIs to terminals.", topic: "GUIs versus terminals", confidence: 0.9 })
          : reply({
              verdict: "changed",
              before: "p1",
              after: "p4",
              kind: "reversed",
              then: "You thought terminal agents were toys.",
              now: "You let them do real work.",
              topic: "Terminal coding agents",
              confidence: 0.9,
            });
      }
      if (system === CHECKER_SYSTEM) {
        if (user.includes("Claimed view held all year")) return reply({ verdict: "same", view: "You prefer GUIs to terminals.", confidence: 0.9 });
        return user.includes("EARLIER POST")
          ? reply({
              verdict: "change",
              kind: "reversed",
              topic: "Terminal coding agents",
              then: "You thought terminal agents were toys.",
              now: "You let them do real work.",
              confidence: 0.92,
            })
          : reply({ verdict: "no", confidence: 0.9 });
      }
      if (system.startsWith("You find the posts"))
        return reply({
          picks: [
            { id: "r3", why: "Shows agents doing real work." },
            { id: "r4", why: "Outside the window." },
          ],
        });
      return reply({ codename: "Terminal Velocity", summary: "You shipped a street history site — and changed your mind, and kept your GUIs." });
    };
    const r = await buildRelease(year(), { ask, fetch: async () => new Response("{}", { status: 404 }), now: new Date("2026-12-11T00:00:00Z") });
    expect(r.changes).toHaveLength(1);
    const c = r.changes[0]!;
    expect(c.before?.text).toBe(POSTS[0]!.text);
    expect(c.after.text).toBe(POSTS[3]!.text);
    expect(c.influences.map((i) => i.url)).toEqual([READ[2]!.url]);
    expect(r.stable.map((s) => s.view)).toEqual(["You prefer GUIs to terminals."]);
    expect(r.shipped.map((s) => s.title)).toEqual(["Street name history site"]);
    // House style holds even for what a model wrote.
    expect(r.summary).not.toMatch(/[\u2014\u2013]|, and |, or /);
    expect(r.codename).toBe("Terminal Velocity");
    expect(new Set(calls.map((x) => x.split(":")[0]))).toEqual(new Set(["anthropic", "openai", "gemini"]));
  });

  it("writes an honest empty release when every model call fails", async () => {
    const ask: Ask = async () => {
      throw new Error("provider down");
    };
    const r = await buildRelease(year(), { ask, fetch: async () => new Response("{}", { status: 404 }) });
    expect(r.changes).toEqual([]);
    expect(r.stable).toEqual([]);
    expect(r.shipped).toEqual([]);
    expect(r.codename).toBe("Stable Release");
  });
});

describe("sensitive topics", () => {
  it("never shows a politics, religion, health or identity label, even when a model lets one through", async () => {
    const { SENSITIVE } = await import("../netlify/functions/_lib/desk.ts");
    for (const label of ["Immigration enforcement", "US elections", "Trump administration", "Gaza", "Church life", "Covid vaccines", "Gender politics", "Police violence"])
      expect(SENSITIVE.test(label), label).toBe(true);
    for (const label of ["AI coding agents", "Dog photos", "Star Wars films", "Formula 1", "Open source software", "Discworld", "Comedic films", "Ice hockey", "Transformers"])
      expect(SENSITIVE.test(label), label).toBe(false);
    const sample = [1, 2, 3, 4].map((i) => readPost(`s${i}`, `2026-0${i}-10T00:00:00.000Z`, "x"));
    expect(readTopics({ topics: ["Immigration enforcement"], posts: { s1: 1, s2: 1, s3: 1, s4: 1 } }, sample)).toEqual([]);
  });
});
