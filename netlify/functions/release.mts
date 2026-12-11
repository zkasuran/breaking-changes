// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// GET  /api/release?who=<handle or DID>   the release or the live build log while it is written
// POST /api/release {"who": "<handle>"}   queues a build when there is no fresh release

import type { Config, Context } from "@netlify/functions";
import { parseWho } from "../../shared/handle.ts";
import { LIMITS } from "../../shared/limits.ts";
import { lookup, ReadError } from "./_lib/bluesky.ts";
import { json, problem, readJson, secret, today } from "./_lib/http.ts";
import { allowBuild, claimJob, didForHandle, ipHash, jobIsLive, monthCredits, readJob, readRelease, rememberHandle, secretOk, type Refusal } from "./_lib/store.ts";

const REFUSALS: Record<Refusal, string> = {
  account: "This account was already written twice today. Its release will be here tomorrow.",
  ip: "You have written today's releases from this address. Come back tomorrow or read the featured ones.",
  day: "Today's free releases are all written. Come back tomorrow or read the featured ones.",
  credits: "Today's model budget is spent. Come back tomorrow or read the featured ones.",
  month: "This month's model budget is spent. The featured releases are still here to read.",
};

async function get(url: URL): Promise<Response> {
  const who = parseWho(url.searchParams.get("who") ?? "");
  if (!who) return problem(400, "bad_handle", "Type a Bluesky handle like seldo.com or name.bsky.social");
  const did = who.kind === "did" ? who.did : await didForHandle(who.handle);
  if (!did) return json({ status: "none" }, 404);
  const [release, job] = await Promise.all([readRelease(did), readJob(did)]);
  if (job && jobIsLive(job.job)) return json({ status: "building", job: job.job });
  if (release) return json({ status: "ready", release }, 200, { browser: 0, cdn: 30, varyQuery: ["who"] });
  if (job?.job.state === "failed") return json({ status: "failed", job: job.job });
  return json({ status: "none" }, 404);
}

async function post(req: Request, context: Context): Promise<Response> {
  const body = (await readJson(req)) as { who?: unknown; rebuild?: unknown } | undefined;
  const who = parseWho(body?.who);
  if (!who) return problem(400, "bad_handle", "Type a Bluesky handle like seldo.com or name.bsky.social");
  let prof;
  try {
    prof = await lookup(who);
  } catch (e) {
    if (e instanceof ReadError && e.code === "not-found") return problem(404, "not_found", "No Bluesky account goes by that name");
    return problem(503, "bluesky_down", "Bluesky did not answer. Try again in a minute.");
  }
  if (prof.optedOut) return problem(403, "opted_out", "This account asks apps not to show it to people who are signed out, so we do not write its release.");
  await rememberHandle(prof.handle, prof.did);

  const key = secret();
  if (!key) return problem(503, "not_configured", "The desk is not configured");
  // The site owner can write featured releases and rewrite them with the desk secret. Visitor caps do
  // not apply to the owner; the monthly model ceiling still does.
  const operator = secretOk(req.headers.get("x-desk-secret"), key);
  const release = await readRelease(prof.did);
  const fresh = release !== null && Date.now() - Date.parse(release.builtAt) < LIMITS.RELEASE_FRESH_MS;
  if (fresh && !(operator && body?.rebuild === true)) return json({ status: "ready", handle: prof.handle });
  const existing = await readJob(prof.did);
  if (existing && jobIsLive(existing.job)) return json({ status: "building", handle: prof.handle }, 202);
  if (existing?.job.state === "failed" && Date.now() - Date.parse(existing.job.updatedAt) < 5 * 60_000 && !release) {
    return json({ status: "failed", handle: prof.handle, job: existing.job });
  }

  const day = today();
  const refusal = operator ? ((await monthCredits(day)) >= LIMITS.CREDITS_PER_MONTH ? "month" : null) : await allowBuild(day, ipHash(context.ip ?? "unknown", key, day), prof.did);
  if (refusal) {
    if (release) return json({ status: "ready", handle: prof.handle });
    return problem(429, `busy_${refusal}`, REFUSALS[refusal]);
  }
  if (await claimJob(prof.did, prof.handle, existing?.etag)) {
    try {
      await fetch(new URL("/.netlify/functions/build-background", req.url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-desk-secret": key },
        body: JSON.stringify({ did: prof.did, handle: prof.handle }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      // The background function answers 202 at once; a slow answer still leaves the job queued.
    }
  }
  return json({ status: "building", handle: prof.handle }, 202);
}

export default async (req: Request, context: Context): Promise<Response> => {
  if (req.method === "POST") return post(req, context);
  return get(new URL(req.url));
};

export const config: Config = {
  path: "/api/release",
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
