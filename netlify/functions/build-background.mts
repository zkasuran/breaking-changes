// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Background build of one release (up to 15 minutes). Only callable with the desk secret, which
// the release endpoint holds. Every step is logged to the job record the browser polls.

import type { Config } from "@netlify/functions";
import { LIMITS } from "../../shared/limits.ts";
import { ask } from "./_lib/ai.ts";
import { readYear, ReadError } from "./_lib/bluesky.ts";
import { buildRelease } from "./_lib/desk.ts";
import { readJson, secret, today } from "./_lib/http.ts";
import { addSpend, logJob, secretOk, writeRelease } from "./_lib/store.ts";

const FAILURES: Record<string, string> = {
  "not-found": "No Bluesky account goes by that name.",
  "opted-out": "This account asks apps not to show it to people who are signed out, so its release is not written.",
  unavailable: "Bluesky did not answer in time. Try again in a few minutes.",
};

export default async (req: Request): Promise<void> => {
  if (!secretOk(req.headers.get("x-desk-secret"), secret())) return;
  const body = (await readJson(req)) as { did?: unknown; handle?: unknown } | undefined;
  const did = typeof body?.did === "string" && /^did:(plc|web):[a-z0-9.:-]{3,200}$/.test(body.did) ? body.did : null;
  const handle = typeof body?.handle === "string" ? body.handle.slice(0, 253) : "";
  if (!did) return;
  const started = Date.now();
  try {
    await logJob(did, "reading", `Reading @${handle}'s public year on Bluesky`);
    const year = await readYear({ kind: "did", did }, { onProgress: (text) => logJob(did, "reading", text).then(() => undefined) });
    if (year.posts.length + year.read.length < 5) {
      const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
      const message = `@${year.handle} has ${n(year.posts.length, "post", "posts")} and ${n(year.read.length, "like or repost", "likes and reposts")} we could read since ${LIMITS.POSTS_FROM.slice(0, 7)}. A release needs a few more.`;
      await logJob(did, "failed", "Not enough public posts or likes to write release notes.", { code: "quiet", message });
      return;
    }
    const release = await buildRelease(year, {
      ask,
      onStage: (stage, detail) => logJob(did, stage, detail).then(() => undefined),
    });
    const secs = ((Date.now() - started) / 1000).toFixed(0);
    const log = await logJob(did, "writing", `Done in ${secs} s for ${release.stats.credits.toFixed(2)} Netlify credits`);
    release.log = log;
    release.stats.ms = Date.now() - started;
    await writeRelease(release);
    await logJob(did, "done", `Release ${release.version} "${release.codename}" is out`);
    await addSpend(today(), release.stats.credits);
    console.log(
      JSON.stringify({
        built: release.handle,
        changes: release.changes.length,
        stable: release.stable.length,
        shipped: release.shipped.length,
        credits: release.stats.credits,
        ms: release.stats.ms,
      }),
    );
  } catch (e) {
    const code = e instanceof ReadError ? e.code : "desk";
    const message = e instanceof ReadError ? (FAILURES[e.code] ?? e.message) : "The release desk hit an error. Try again in a few minutes.";
    await logJob(did, "failed", message, { code, message }).catch(() => undefined);
    console.log(JSON.stringify({ failed: handle, code, message: (e as Error).message?.slice(0, 200) }));
  }
};

export const config: Config = { background: true, method: ["POST"] };
