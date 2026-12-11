// Screenshots of every page in both themes at phone and desktop widths, with console and CSP errors.
// Usage: node scripts/shots.mjs <base-url> <out-dir> [paths...]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:8889";
const out = process.argv[3] ?? "/tmp/bc-shots";
const paths = process.argv.slice(4).length ? process.argv.slice(4) : ["/", "/r/seldo.com", "/how", "/developers"];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
for (const theme of ["light", "dark"]) {
  for (const [w, hgt] of [[1360, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1, colorScheme: theme });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${theme} ${w} ${page.url()}: ${m.type()}: ${m.text()}`); });
    page.on("pageerror", (e) => problems.push(`${theme} ${w} ${page.url()}: pageerror: ${e.message}`));
    for (const p of paths) {
      await page.goto(base + p, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const name = `${p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_")}-${theme}-${w}.png`;
      await page.screenshot({ path: `${out}/${name}`, fullPage: true });
    }
    await ctx.close();
  }
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no console errors");
