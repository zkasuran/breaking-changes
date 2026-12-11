// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// What a visitor may type: a handle, an @handle, a bsky.app profile URL or a DID.

import { LIMITS } from "./limits.ts";

export type Who = { kind: "handle"; handle: string } | { kind: "did"; did: string };

const HANDLE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;
const DID_PLC = /^did:plc:[a-z2-7]{24}$/;
const DID_WEB = /^did:web:([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Reads what the visitor typed. Returns null for anything that is not a well-formed handle or DID. */
export function parseWho(raw: unknown): Who | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > LIMITS.INPUT_MAX) return null;
  let s = raw.trim();
  const profile = s.match(/^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/([^/?#\s]+)/i);
  if (profile?.[1]) s = decodeURIComponent(profile[1]);
  s = s.replace(/^@/, "").trim();
  const lower = s.toLowerCase();
  if (lower.startsWith("did:")) {
    return DID_PLC.test(lower) || DID_WEB.test(lower) ? { kind: "did", did: lower } : null;
  }
  // A bare name with no dot is the common shorthand for name.bsky.social.
  const handle = lower.includes(".") ? lower : `${lower}.bsky.social`;
  if (!HANDLE.test(handle)) return null;
  if (/\.(local|localhost|internal|invalid|test|example|onion|arpa)$/.test(handle)) return null;
  return { kind: "handle", handle };
}

/** A short, safe key for a person in storage and URLs. */
export function didKey(did: string): string {
  return did.replace(/[^a-z0-9]/g, "-");
}
