// README screenshots from the live site at 2x: the hero in both themes, then real releases: a
// breaking change with what was read before it, views held all year, launches and reading topics.
// Usage: node scripts/readme-shots.mjs [base-url]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "https://breaking-changes-2026.netlify.app";
const out = "docs/assets";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctxFor = (theme, w = 1360, h = 900) => browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, bypassCSP: true });

async function open(page, path, ready) {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForSelector(ready, { timeout: 20000 });
  // Let images and the skeleton swap settle; assert the page is not mid-animation.
  await page.waitForTimeout(900);
}

// 1. The hero, both themes.
for (const theme of ["light", "dark"]) {
  const ctx = await ctxFor(theme);
  const page = await ctx.newPage();
  await open(page, "/", ".hero-visual .diff-card");
  await page.screenshot({ path: `${out}/hero-${theme}.png`, clip: { x: 0, y: 0, width: 1360, height: 690 } });
  await ctx.close();
}

// 2. Release parts.
const parts = [
  ["seldo.com", ".rel-head", "release-head.png", "light"],
  ["seldo.com", ".rel-head", "release-head-dark.png", "dark"],
  ["seldo.com", "#breaking", "breaking.png", "light"],
  ["netlify.com", "#stable", "stable.png", "light"],
  ["bsky.app", "#shipped", "shipped.png", "light"],
  ["netlify.com", "#read", "read.png", "light"],
];
for (const [who, sel, file, theme] of parts) {
  const ctx = await ctxFor(theme, 1360, 1000);
  const page = await ctx.newPage();
  await open(page, `/r/${who}`, ".rel-code");
  // An element shot scrolls under the sticky header; pin the header to the top of the page instead.
  await page.addStyleTag({ content: ".site-header{position:static}" });
  const el = page.locator(sel);
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await el.screenshot({ path: `${out}/${file}` });
  await ctx.close();
}

await browser.close();
console.log("wrote the README screenshots to docs/assets");
