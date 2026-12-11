// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// GET /api/featured: the releases on the home page, as small cards.

import type { Config } from "@netlify/functions";
import { FEATURED } from "../../shared/featured.ts";
import { json } from "./_lib/http.ts";
import { didForHandle, readRelease } from "./_lib/store.ts";

export default async (): Promise<Response> => {
  const cards = [];
  for (const handle of FEATURED) {
    const did = await didForHandle(handle);
    const r = did ? await readRelease(did) : null;
    if (!r) continue;
    cards.push({
      handle: r.handle,
      name: r.name,
      avatar: r.avatar,
      version: r.version,
      codename: r.codename,
      summary: r.summary,
      changes: r.changes.length,
      stable: r.stable.length,
      shipped: r.shipped.length,
      first: r.changes[0] ? { topic: r.changes[0].topic, then: r.changes[0].then, now: r.changes[0].now } : null,
    });
  }
  return json({ status: "ok", cards }, 200, { browser: 60, cdn: 120 });
};

export const config: Config = { path: "/api/featured", method: ["GET"] };
