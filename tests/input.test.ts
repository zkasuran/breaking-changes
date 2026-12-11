// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// What a visitor may type, and where a DID document may send the reader.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseWho } from "../shared/handle.ts";
import { monthsBetween, safeHost, tidFor } from "../netlify/functions/_lib/bluesky.ts";

describe("parseWho", () => {
  it("reads handles, @handles, profile links, bare names and DIDs", () => {
    expect(parseWho("seldo.com")).toEqual({ kind: "handle", handle: "seldo.com" });
    expect(parseWho("  @Seldo.com ")).toEqual({ kind: "handle", handle: "seldo.com" });
    expect(parseWho("https://bsky.app/profile/pfrazee.com/post/3abc")).toEqual({ kind: "handle", handle: "pfrazee.com" });
    expect(parseWho("jay")).toEqual({ kind: "handle", handle: "jay.bsky.social" });
    expect(parseWho("did:plc:4w3lx5jmokfvihilz2q562ev")).toEqual({ kind: "did", did: "did:plc:4w3lx5jmokfvihilz2q562ev" });
    expect(parseWho("did:web:example.org")).toEqual({ kind: "did", did: "did:web:example.org" });
  });

  it("refuses anything that is not a well-formed public handle", () => {
    for (const bad of [
      "",
      " ",
      "a b.com",
      "javascript:alert(1)",
      "../../etc/passwd",
      "box.local",
      "x.internal",
      "did:plc:short",
      "did:key:z6Mk",
      "<img>.com",
      "a".repeat(301),
      "-bad.com",
      "bad-.com",
    ]) {
      expect(parseWho(bad), bad).toBeNull();
    }
    expect(parseWho(42)).toBeNull();
    // A bare name is a bsky.social handle, which the AppView resolves; it is never fetched as a host.
    expect(parseWho("localhost")).toEqual({ kind: "handle", handle: "localhost.bsky.social" });
    expect(parseWho(null)).toBeNull();
  });

  it("never throws and only ever returns a lower-case handle of safe characters", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (s) => {
        const who = parseWho(s);
        if (who?.kind === "handle") expect(who.handle).toMatch(/^[a-z0-9.-]+$/);
        if (who?.kind === "did") expect(who.did).toMatch(/^did:(plc|web):[a-z0-9.-]+$/);
      }),
      { numRuns: 2000 },
    );
  });
});

describe("safeHost", () => {
  it("keeps public https hosts", () => {
    expect(safeHost("https://enoki.us-east.host.bsky.network")).toBe("https://enoki.us-east.host.bsky.network");
    expect(safeHost("https://pds.example.social:443/")).toBe("https://pds.example.social");
  });

  it("refuses addresses that could point inside a network", () => {
    for (const bad of [
      "http://pds.example.social",
      "https://169.254.169.254",
      "https://127.0.0.1",
      "https://[::1]",
      "https://localhost",
      "https://pds.internal",
      "https://router.lan",
      "https://pds.example.social:8443",
      "https://user:pass@pds.example.social",
      "ftp://pds.example.social",
      "not a url",
      42,
    ]) {
      expect(safeHost(bad), String(bad)).toBeNull();
    }
  });
});

describe("record key cursors", () => {
  it("encode a moment the way repositories sort their keys", () => {
    // Measured 2026-12-11: this cursor returned records created just before 2026-03-01.
    expect(tidFor(Date.parse("2026-03-01T00:00:00Z"))).toBe("3mfxgngas2222");
    expect(tidFor(Date.parse("2026-06-15T00:00:00Z"))).toBe("3moby2z4c2222");
    const a = tidFor(Date.parse("2026-01-01T00:00:00Z"));
    const b = tidFor(Date.parse("2026-01-01T00:00:01Z"));
    expect(a < b).toBe(true);
    expect(a).toHaveLength(13);
  });

  it("walk the months from the start date to now, newest first", () => {
    const months = monthsBetween("2025-07-01T00:00:00.000Z", new Date("2026-12-11T05:00:00Z"));
    expect(months).toHaveLength(18);
    expect(months[0]?.iso).toBe("2026-12");
    expect(months.at(-1)?.iso).toBe("2025-07");
    expect(months[0]?.end).toBe(Date.parse("2026-12-11T05:00:00Z") + 1);
  });
});
