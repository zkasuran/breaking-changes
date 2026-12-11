// Captures the frames the demo video is cut from, on the live site, dense enough for a 4K cut.
//   build <handle>: opens /r/<handle> for an account with no release yet. The page asks for one
//   like any visitor's page does; the owner's desk secret rides on that one request because this
//   address has used the day's visitor builds. A frame of the build view is saved each time the
//   desk logs a new line, until the release is out.
// The site header and footer sit outside the build view and are hidden for the capture, so every
// frame has the same size. Each frame is saved with the text and box of every step and log line
// (shots.json). Nothing on the page is edited.
// Usage: DESK_SECRET=... node scripts/video-shots.mjs build <handle> <out-dir> [base-url]
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [mode, handle, out, baseArg] = process.argv.slice(2);
if (!["build", "parts"].includes(mode) || !handle || !out) {
  console.error("usage: DESK_SECRET=... node scripts/video-shots.mjs build <handle> <out-dir> [base-url]");
  console.error("       node scripts/video-shots.mjs parts <handle> <out-dir> [base-url]");
  process.exit(2);
}
const base = baseArg ?? "https://breaking-changes-2026.netlify.app";
mkdirSync(out, { recursive: true });
const manifest = `${out}/shots.json`;
const shots = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : { base, scenes: {} };

//   parts <handle>: crops of the finished release, each at the density the kit films it at:
//   the change card about Astra, the stable list, part of the shipped timeline and the first two
//   rows of reading topics.
if (mode === "parts") {
  const layout = { width: 1125, height: 1000 };
  const browser = await chromium.launch({ channel: "chrome" });
  const parts = [
    {
      name: "change",
      clip: { sel: ".change", has: "Astra" },
      items: [".diff-file", ".diff-line.del .diff-view", ".diff-line.add .diff-view", ".diff-line.add blockquote", ".inf-head", ".inf"],
    },
    { name: "stable", clip: { sel: ".stables" }, items: [".stable"] },
    { name: "shipped", clip: { sel: ".ships", from: 2, to: 7, child: ".ship" }, items: [".ship"] },
    { name: "read", clip: { sel: ".topics", from: 0, to: 5, child: ".topic" }, items: [".topic header"] },
  ];
  // ONLY=<name,...> captures just those parts; SHIPS=<from>-<to> picks the timeline rows.
  const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
  const ships = /^(\d+)-(\d+)$/.exec(process.env.SHIPS ?? "");
  if (ships) Object.assign(parts[2].clip, { from: Number(ships[1]), to: Number(ships[2]) });
  for (const part of parts.filter((p) => only.length === 0 || only.includes(p.name))) {
    // Measure at 1x, then capture at the density the kit will use for a page this wide.
    const probe = await browser.newContext({ viewport: layout, deviceScaleFactor: 1, colorScheme: "light" });
    const measure = await probe.newPage();
    await measure.goto(`${base}/r/${handle}`, { waitUntil: "networkidle" });
    await measure.waitForSelector(".rel-code");
    await measure.evaluate(() => document.querySelectorAll(".site-header").forEach((el) => (el.style.display = "none")));
    const clipOf = (p, c) =>
      p.evaluate((c) => {
        let el = document.querySelector(c.sel);
        if (c.has) el = [...document.querySelectorAll(c.sel)].find((e) => e.innerText.includes(c.has));
        if (!el) return null;
        let r = el.getBoundingClientRect();
        let top = r.top;
        let bottom = r.bottom;
        if (c.child) {
          const kids = [...el.querySelectorAll(c.child)];
          top = kids[c.from].getBoundingClientRect().top;
          bottom = Math.max(...kids.slice(c.from, c.to + 1).map((k) => k.getBoundingClientRect().bottom));
        }
        const pad = 16;
        return { x: Math.floor(r.left - pad), y: Math.floor(top + scrollY - pad), width: Math.ceil(r.width + 2 * pad), height: Math.ceil(bottom - top + 2 * pad) };
      }, c);
    const probeClip = await clipOf(measure, part.clip);
    if (!probeClip) throw new Error(`${part.name}: ${part.clip.sel} not found`);
    await probe.close();
    const dpr = Math.max(2, Math.ceil(4500 / probeClip.width));
    const ctx = await browser.newContext({ viewport: layout, deviceScaleFactor: dpr, colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto(`${base}/r/${handle}`, { waitUntil: "networkidle" });
    await page.waitForSelector(".rel-code");
    await page.evaluate(() => document.querySelectorAll(".site-header").forEach((el) => (el.style.display = "none")));
    await page.waitForTimeout(700);
    const clip = await clipOf(page, part.clip);
    const file = `${part.name}.png`;
    await page.screenshot({ path: `${out}/${file}`, clip, fullPage: true });
    const items = [];
    for (const sel of part.items) {
      const found = await page.evaluate(
        ([scope, sel, c]) => {
          let root = document.querySelector(scope.sel);
          if (scope.has) root = [...document.querySelectorAll(scope.sel)].find((e) => e.innerText.includes(scope.has));
          return [...root.querySelectorAll(sel)]
            .map((el) => {
              const r = el.getBoundingClientRect();
              return { sel, text: el.innerText.replace(/\s+/g, " ").trim(), box: [r.left - c.x, r.top + scrollY - c.y, r.right - c.x, r.bottom + scrollY - c.y] };
            })
            .filter((it) => it.box[1] >= -1 && it.box[3] <= c.height + 1);
        },
        [part.clip, sel, clip],
      );
      items.push(...found);
    }
    shots.scenes[part.name] = { handle, layout: [layout.width, layout.height], dpr, clip, file, items };
    // A part can be re-shot for another account; the file name says which.
    console.log(`${part.name}: ${clip.width}x${clip.height} at ${dpr}x, ${items.length} items -> ${file}`);
    await ctx.close();
  }
  writeFileSync(manifest, JSON.stringify(shots, null, 1));
  await browser.close();
  process.exit(0);
}

const secret = process.env.DESK_SECRET ?? "";
if (secret.length < 32) throw new Error("DESK_SECRET is not set");

// The kit films a page at ceil(4500 / width) device pixels per CSS pixel, so a 1125 wide view at
// 4x maps pixel for pixel onto the 4K window.
const viewport = { width: 1125, height: 900 };
const dpr = 4;
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: "light" });
const page = await ctx.newPage();
await page.route(`${base}/api/release`, async (route) => {
  const req = route.request();
  if (req.method() === "POST") await route.continue({ headers: { ...req.headers(), "x-desk-secret": secret } });
  else await route.continue();
});

const boxesOf = (selector, clip) =>
  page.evaluate(
    ([sel, c]) =>
      [...document.querySelectorAll(sel)].map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText.replace(/\s+/g, " ").trim(), cls: el.className, box: [r.left - c.x, r.top + scrollY - c.y, r.right - c.x, r.bottom + scrollY - c.y] };
      }),
    [selector, clip],
  );

const started = Date.now();
await page.goto(`${base}/r/${handle}`, { waitUntil: "domcontentloaded" });
const frames = [];
let clip = null;
let last = "";
while (Date.now() - started < 240_000) {
  if ((await page.locator(".rel-code").count()) > 0) break;
  if ((await page.locator(".building").count()) === 0) {
    const notice = await page
      .locator(".notice")
      .first()
      .textContent({ timeout: 200 })
      .catch(() => null);
    if (notice) throw new Error(`the page shows a notice instead of a build: ${notice.slice(0, 200)}`);
    await page.waitForTimeout(150);
    continue;
  }
  const lines = await page.locator(".log li").count();
  const now =
    (await page
      .locator(".steps li.now .step-label")
      .first()
      .textContent({ timeout: 200 })
      .catch(() => "")) ?? "";
  const key = `${lines}|${now}`;
  if (key !== last) {
    last = key;
    await page.waitForTimeout(250);
    if (!clip) {
      await page.evaluate(() => document.querySelectorAll(".site-header, .site-footer").forEach((el) => (el.style.display = "none")));
      await page.waitForTimeout(150);
      const b = await page.locator(".building").boundingBox();
      clip = { x: 0, y: Math.round(b.y + 20), width: viewport.width, height: 600 };
    }
    const file = `build-${String(frames.length).padStart(2, "0")}.png`;
    await page.screenshot({ path: `${out}/${file}`, clip });
    const steps = await boxesOf(".steps li", clip);
    const log = await boxesOf(".log li", clip);
    const title = await boxesOf(".building h1", clip);
    frames.push({ file, at: (Date.now() - started) / 1000, now: now.trim(), steps, log, title });
    console.log(`${((Date.now() - started) / 1000).toFixed(1)}s  now: ${now.trim()}  lines ${log.length}  last: ${log.at(-1)?.text ?? ""}  -> ${file}`);
  }
  await page.waitForTimeout(120);
}
const ready = (await page.locator(".rel-code").count()) > 0;
shots.scenes.build = { handle, viewport: [viewport.width, viewport.height], dpr, clip, frames, ready, seconds: (Date.now() - started) / 1000 };
writeFileSync(manifest, JSON.stringify(shots, null, 1));
console.log(ready ? `release out after ${shots.scenes.build.seconds.toFixed(1)} s` : "release not out after 240 s");
await browser.close();
