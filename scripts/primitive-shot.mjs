// Captures a live build on the production site at 2x: the build view every 1.5 s while the desk
// works, then the finished release header and its build log. Frames go to /tmp/bc-live/.
// Usage: DESK_SECRET=... node scripts/primitive-shot.mjs <handle> [base-url] [--rebuild]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const handle = process.argv[2] ?? "bsky.app";
const base = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : "https://breaking-changes-2026.netlify.app";
const out = "/tmp/bc-live";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" });
const page = await ctx.newPage();
// The owner queues the build with the desk secret (read from the environment, never printed), then the
// page follows it like any visitor's build.
if (process.env.DESK_SECRET) {
  const res = await fetch(`${base}/api/release`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-desk-secret": process.env.DESK_SECRET },
    body: JSON.stringify({ who: handle, rebuild: process.argv.includes("--rebuild") }),
  });
  console.log("queued", res.status, (await res.json()).status);
}
await page.goto(`${base}/r/${handle}`, { waitUntil: "load" });
const started = Date.now();
let n = 0;
while (Date.now() - started < 240_000) {
  if (await page.locator(".rel-code").count()) break;
  if (await page.locator(".building").count()) {
    const state = await page.locator(".steps li.now .step-label").textContent().catch(() => "");
    const lines = await page.locator(".log li").count();
    await page.locator(".building").screenshot({ path: `${out}/frame-${String(n).padStart(2, "0")}.png` });
    console.log(`frame ${n} ${((Date.now() - started) / 1000).toFixed(1)}s now="${state}" lines=${lines}`);
    n++;
  }
  await page.waitForTimeout(1500);
}
await page.waitForSelector(".rel-code", { timeout: 60_000 });
await page.waitForTimeout(800);
await page.locator(".rel-head").screenshot({ path: `${out}/release-head.png` });
await page.locator("#build").screenshot({ path: `${out}/release-build.png` });
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s, ${n} frames`);
await browser.close();
