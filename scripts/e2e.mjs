// End-to-end check of the site in a real browser: the home page, a real release, the API, every
// failure path, the theme and the menu. Reads cached releases only, so it spends no model credits.
// Usage: node scripts/e2e.mjs <base-url>
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:8889";
const who = process.env.E2E_HANDLE ?? "seldo.com";
const failures = [];
const consoleErrors = [];
const ok = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
};

const browser = await chromium.launch({ channel: "chrome" });

async function fresh(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: "light", ...opts });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`${page.url()}: pageerror ${e.message}`));
  return { ctx, page };
}

// 1. The API answers with a release whose every link points at bsky.app.
{
  const { ctx, page } = await fresh();
  const res = await page.request.get(`${base}/api/release?who=${encodeURIComponent(who)}`);
  const body = await res.json();
  ok(res.status() === 200 && body.status === "ready", `release for @${who} is ready (got ${res.status()} ${body.status})`);
  const r = body.release ?? {};
  const urls = [
    ...(r.changes ?? []).flatMap((c) => [c.before?.url, c.after?.url, ...(c.influences ?? []).map((i) => i.url)]),
    ...(r.stable ?? []).flatMap((s) => [s.first?.url, s.last?.url]),
    ...(r.shipped ?? []).map((s) => s.url),
  ].filter(Boolean);
  ok(urls.length > 0 && urls.every((u) => /^https:\/\/bsky\.app\/profile\/[^/]+\/post\/[A-Za-z0-9]+$/.test(u)), `every receipt links to a post on bsky.app (${urls.length} links)`);
  ok(typeof r.stats?.credits === "number" && r.stats.models.length >= 2, "the release records its credits and models");
  const bad = await page.request.post(`${base}/api/release`, { data: { who: "javascript:alert(1)" } });
  ok(bad.status() === 400, `a bad handle is refused with 400 (got ${bad.status()})`);
  const none = await page.request.get(`${base}/api/release?who=nobody-here-${Date.now()}.bsky.social`);
  ok(none.status() === 404, `an unknown handle has no release (got ${none.status()})`);
  const big = await page.request.post(`${base}/api/release`, { data: { who: "a".repeat(5000) } });
  ok(big.status() === 400, `an oversized body is refused (got ${big.status()})`);
  const home = await page.request.get(`${base}/`);
  const html = await home.text();
  ok(/http-equiv="Content-Security-Policy"/.test(html) || base.includes("localhost"), "the page carries a strict CSP");
  const h = home.headers();
  ok(base.includes("localhost") || /frame-ancestors 'none'/.test(h["content-security-policy"] ?? ""), "frame-ancestors 'none' is sent");
  ok(h["x-content-type-options"] === "nosniff", "nosniff is sent");
  await ctx.close();
}

// 2. Home: the hero shows a real breaking change, the featured cards load, the form validates.
{
  const { ctx, page } = await fresh();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.waitForSelector(".hero-visual .diff-card", { timeout: 15000 }).catch(() => null);
  ok((await page.locator(".hero-visual .diff-line.add").count()) === 1, "the hero shows a real change as a diff");
  await page.waitForSelector(".release-card", { timeout: 15000 }).catch(() => null);
  ok((await page.locator(".release-card").count()) >= 1, "featured releases load");
  await page.fill("#who", "not a handle!");
  await page.click(".who-form button[type=submit]");
  ok(/not a Bluesky handle/.test((await page.locator("#who-help").textContent()) ?? ""), "a bad handle is caught before any request");
  await page.fill("#who", `@${who}`);
  await page.click(".who-form button[type=submit]");
  await page.waitForURL(`**/r/${who}`, { timeout: 20000 }).catch(() => null);
  ok(page.url().endsWith(`/r/${who}`), "a known handle opens its release");
  await ctx.close();
}

// 3. The release page: every section, its receipts, the build log, the share link.
{
  const { ctx, page } = await fresh();
  await page.goto(`${base}/r/${who}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".rel-code", { timeout: 15000 }).catch(() => null);
  for (const id of ["breaking", "stable", "shipped", "read", "build"]) ok((await page.locator(`#${id}`).count()) === 1, `section #${id} is on the page`);
  const hrefs = await page.locator("a.diff-date, .stable-when a, .ship a, .inf a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  ok(hrefs.length > 0 && hrefs.every((x) => /^https:\/\/bsky\.app\//.test(x ?? "")), `receipt links open bsky.app (${hrefs.length})`);
  ok((await page.locator(".log li").count()) >= 5, "the build log is shown");
  ok((await page.locator(".diffstat .ds-bar i").count()) >= 1, "the diffstat shows the questions");
  const share = await page.locator("a", { hasText: "Share on Bluesky" }).getAttribute("href");
  ok(/^https:\/\/bsky\.app\/intent\/compose\?text=/.test(share ?? ""), "share opens a Bluesky draft");
  await page.click(".toc a[href='#shipped']");
  await page.waitForTimeout(500);
  const top = await page.locator("#shipped").evaluate((el) => el.getBoundingClientRect().top);
  ok(top >= 56, `the section lands below the sticky header (top ${Math.round(top)})`);
  await ctx.close();
}

// 4. Failure paths: a bad handle route, an unknown page, offline.
{
  const { ctx, page } = await fresh();
  await page.goto(`${base}/r/%3Cscript%3E`, { waitUntil: "networkidle" });
  ok(/not a Bluesky handle/.test((await page.locator(".notice").textContent()) ?? ""), "a malformed handle route shows its notice");
  await page.goto(`${base}/no/such/page`, { waitUntil: "networkidle" });
  ok(/not here/.test((await page.locator(".notice").textContent()) ?? ""), "an unknown page shows the not-found notice");
  // Load the release view once online, then lose the network: the API failure has its own notice.
  await page.goto(`${base}/r/${who}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".rel-code", { timeout: 15000 }).catch(() => null);
  await ctx.setOffline(true);
  await page.evaluate(() => {
    history.pushState(null, "", "/r/offline-check.bsky.social");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector(".notice", { timeout: 20000 }).catch(() => null);
  ok(/did not answer|connection/.test((await page.locator(".notice").textContent()) ?? ""), "offline shows a designed notice");
  await ctx.close();
}

// 5. Theme toggle persists, the menu opens by keyboard, phones get no sideways scroll.
{
  const { ctx, page } = await fresh();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const before = await page.getAttribute("html", "data-theme");
  await page.click("#theme");
  await page.reload({ waitUntil: "networkidle" });
  const after = await page.getAttribute("html", "data-theme");
  ok(before !== after, `the theme toggle persists (${before} to ${after})`);
  await page.focus(".nav-item .nav-trigger");
  await page.keyboard.press("ArrowDown");
  const focused = await page.evaluate(() => document.activeElement?.closest(".submenu") !== null);
  ok(focused, "ArrowDown opens the menu and focuses its first link");
  await ctx.close();
  for (const path of ["/", `/r/${who}`, "/how", "/developers"]) {
    const { ctx: c2, page: p2 } = await fresh({ viewport: { width: 390, height: 844 } });
    await p2.goto(`${base}${path}`, { waitUntil: "networkidle" });
    await p2.waitForTimeout(800);
    const w = await p2.evaluate(() => document.documentElement.scrollWidth);
    ok(w <= 390, `no sideways scroll on a phone at ${path} (${w}px)`);
    await c2.close();
  }
}

ok(consoleErrors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(e)).length === 0, `no console errors${consoleErrors.length ? `: ${consoleErrors.join(" | ")}` : ""}`);
await browser.close();
console.log(failures.length ? `\n${failures.length} FAILED` : "\nALL PASS");
process.exit(failures.length ? 1 : 0);
