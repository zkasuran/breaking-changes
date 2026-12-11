// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Spend limits, shape checks and house style.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { creditsFor } from "../netlify/functions/_lib/ai.ts";
import { ipHash, secretOk, takeBuild, validGuard, validMonth } from "../netlify/functions/_lib/store.ts";
import { LIMITS } from "../shared/limits.ts";
import { matchScore, quarterOf, tidy } from "../shared/text.ts";
import { validateJob, validateRelease } from "../shared/validate.ts";

describe("takeBuild", () => {
  it("lets a build through and counts it", () => {
    const g = validGuard(null, "2026-12-11");
    const m = validMonth(null, "2026-12");
    expect(takeBuild(g, m, "ip1", "did:plc:a")).toBeNull();
    expect(g.builds).toBe(1);
    expect(g.perIp.ip1).toBe(1);
  });

  it("refuses per account, per visitor, per day and on spend", () => {
    const m = validMonth(null, "2026-12");
    const g = validGuard(null, "2026-12-11");
    for (let i = 0; i < LIMITS.ATTEMPTS_PER_ACCOUNT_PER_DAY; i++) expect(takeBuild(g, m, `ip${i}`, "did:plc:a")).toBeNull();
    expect(takeBuild(g, m, "ipX", "did:plc:a")).toBe("account");
    const g2 = validGuard(null, "2026-12-11");
    for (let i = 0; i < LIMITS.BUILDS_PER_IP_PER_DAY; i++) expect(takeBuild(g2, m, "same", `did:plc:${i}`)).toBeNull();
    expect(takeBuild(g2, m, "same", "did:plc:new")).toBe("ip");
    const g3 = { ...validGuard(null, "2026-12-11"), builds: LIMITS.BUILDS_PER_DAY };
    expect(takeBuild(g3, m, "fresh", "did:plc:z")).toBe("day");
    const g4 = { ...validGuard(null, "2026-12-11"), credits: LIMITS.CREDITS_PER_DAY };
    expect(takeBuild(g4, m, "fresh", "did:plc:z")).toBe("credits");
    expect(takeBuild(validGuard(null, "2026-12-11"), { month: "2026-12", credits: LIMITS.CREDITS_PER_MONTH }, "fresh", "did:plc:z")).toBe("month");
  });

  it("starts a new day and a new month from zero", () => {
    expect(validGuard({ day: "2026-12-10", builds: 40, perIp: {}, attempts: {}, credits: 39 }, "2026-12-11").builds).toBe(0);
    expect(validMonth({ month: "2026-11", credits: 299 }, "2026-12").credits).toBe(0);
  });

  it("hashes visitor addresses per day and compares secrets safely", () => {
    const s = "x".repeat(64);
    expect(ipHash("1.2.3.4", s, "2026-12-11")).not.toBe(ipHash("1.2.3.4", s, "2026-12-12"));
    expect(ipHash("1.2.3.4", s, "2026-12-11")).toHaveLength(20);
    expect(secretOk(s, s)).toBe(true);
    expect(secretOk(`${s}y`, s)).toBe(false);
    expect(secretOk(null, s)).toBe(false);
    expect(secretOk("short", "short")).toBe(false);
  });
});

describe("credits", () => {
  it("bills at Netlify's table and switches to the long-context rate above 100k tokens", () => {
    expect(creditsFor("claude-haiku-5-5", 50_000, 1_000)).toBeCloseTo(((50_000 * 0.1 + 1_000 * 0.5) / 1e6) * 180);
    expect(creditsFor("claude-haiku-5-5", 120_000, 1_000)).toBeCloseTo(((120_000 * 0.5 + 1_000 * 2.5) / 1e6) * 180);
  });
});

describe("validateRelease", () => {
  const good = {
    version: "v2026.12",
    codename: "Second Thoughts",
    summary: "You did things.",
    handle: "me.fixture.social",
    did: "did:plc:me",
    name: "Me",
    avatar: "https://cdn.bsky.app/img/avatar/plain/did:plc:me/x@jpeg",
    changes: [
      {
        topic: "Git",
        kind: "self-reported",
        before: null,
        after: { url: "https://bsky.app/profile/me.fixture.social/post/3abc", at: "2026-05-08T10:00:00.000Z", text: "I used to say so" },
        then: "You thought git mattered.",
        now: "You let Claude do git.",
        influences: [],
      },
    ],
    stable: [],
    shipped: [],
    topics: [],
    dependencies: [],
    contributors: [],
    links: [],
    stats: {
      posts: 1,
      postsThisYear: 1,
      likes: 0,
      reposts: 0,
      follows: 0,
      questions: 1,
      candidates: 1,
      confirmed: 1,
      rejected: 0,
      credits: 0.1,
      ms: 100,
      models: ["claude-haiku-5-5"],
    },
    log: [{ ms: 0, text: "Queued" }],
    builtAt: "2026-12-11T00:00:00.000Z",
  };

  it("accepts a well-formed release", () => {
    const r = validateRelease(good);
    expect(r?.changes).toHaveLength(1);
    expect(r?.avatar).toBe(good.avatar);
  });

  it("drops links that do not point at bsky.app and avatars from other hosts", () => {
    const evil = structuredClone(good) as typeof good & { changes: { after: { url: string } }[] };
    evil.changes[0]!.after.url = "javascript:alert(1)";
    evil.avatar = "https://evil.example/a.png";
    const r = validateRelease(evil);
    expect(r?.changes).toEqual([]);
    expect(r?.avatar).toBeNull();
    const http = structuredClone(good);
    http.changes[0]!.after.url = "http://bsky.app/profile/x/post/1";
    expect(validateRelease(http)?.changes).toEqual([]);
  });

  it("never throws, whatever it is given", () => {
    fc.assert(
      fc.property(fc.anything(), (x) => {
        validateRelease(x);
        validateJob(x);
      }),
      { numRuns: 1500 },
    );
  });
});

describe("house style for model text", () => {
  it("removes dashes and the comma before and or or", () => {
    expect(tidy("You shipped a site — and a talk, and a book, or two", 200)).toBe("You shipped a site and a talk and a book or two");
    expect(tidy("a\u0000b", 10)).toBe("a b");
    expect(tidy("x".repeat(50), 10)).toHaveLength(10);
    expect(tidy(42, 10)).toBe("");
  });

  it("matches keywords and phrases and finds the quarter", () => {
    expect(matchScore("Coding agents in the terminal", ["coding agents", "terminal"])).toBe(3);
    expect(matchScore("Lunch was good", ["coding agents"])).toBe(0);
    expect([quarterOf("2026-01-01"), quarterOf("2026-04-30"), quarterOf("2026-09-30"), quarterOf("2026-12-31")]).toEqual([0, 1, 2, 3]);
  });
});
