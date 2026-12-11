// Composes docs/assets/ai-gateway.png, the one image the Netlify Unwrapped form takes for "How does
// your app use the primitive?". Every panel is a real capture: a live build on the production site
// (scripts/primitive-shot.mjs), the diffstat of a featured release, the code (bin/term-shot.py), and
// numbers read from the featured releases' own stats at render time.
// Usage: node scripts/primitive-figure.mjs [base-url]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const base = process.argv[2] ?? "https://breaking-changes-2026.netlify.app";
const A = (f) => `file://${resolve("docs/assets", f)}`;
const featured = ["seldo.com", "netlify.com", "bsky.app"];
const stats = [];
for (const who of featured) {
  const r = await (await fetch(`${base}/api/release?who=${who}`)).json();
  stats.push({ who, credits: r.release.stats.credits, s: Math.round(r.release.stats.ms / 1000), posts: r.release.stats.posts, reads: r.release.stats.likes + r.release.stats.reposts });
}
const avg = (stats.reduce((a, x) => a + x.credits, 0) / stats.length).toFixed(2);
const secs = stats.map((x) => x.s);
const browser = await chromium.launch({ channel: "chrome" });
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(`${base}/r/seldo.com`, { waitUntil: "networkidle" });
  await page.waitForSelector(".diffstat");
  await page.waitForTimeout(600);
  await page.locator(".diffstat").screenshot({ path: "docs/assets/ai-gateway-diffstat.png" });
  await ctx.close();
}
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1600px;background:#f7f7f5;color:#111418;font-family:ui-sans-serif,system-ui,"Segoe UI",Roboto,Arial,sans-serif;padding:44px 48px 36px}
.eb{font:700 13px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#d9480f}
h1{font-size:40px;line-height:1.1;letter-spacing:-.025em;font-weight:800;margin:12px 0 10px}
.sub{font-size:18px;line-height:1.5;color:#59626e;max-width:1180px}
.grid{display:grid;grid-template-columns:980px 498px;gap:28px 26px;margin-top:28px}
.lab{font:700 13px/1.3 ui-sans-serif,system-ui,sans-serif;margin-bottom:9px;display:flex;gap:8px;align-items:baseline}
.lab b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#fff1e8;color:#b93e0c;font-size:12px;flex:none}
.lab span{font-weight:500;color:#59626e}
.frame{border:1px solid #e2e4e7;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 2px 6px rgba(17,20,24,.05),0 14px 34px rgba(17,20,24,.08)}
.bar{height:34px;display:flex;align-items:center;gap:7px;padding:0 14px;border-bottom:1px solid #e2e4e7;background:#f0f1ee}
.bar i{width:10px;height:10px;border-radius:50%;background:#c9cdd3;display:block}
.bar code{margin-left:10px;font:12.5px/1 ui-monospace,Menlo,monospace;color:#59626e;background:#fff;border:1px solid #e2e4e7;border-radius:999px;padding:5px 12px}
.frame img,.plain img{display:block;width:100%}
.plain img{border-radius:14px}
.facts{background:#fff;border:1px solid #e2e4e7;border-radius:14px;padding:22px 24px;display:flex;flex-direction:column;gap:18px}
.f b{display:block;font:800 32px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:-.02em}
.f span{display:block;font-size:15px;line-height:1.4;color:#59626e;margin-top:6px}
.foot{margin-top:26px;display:flex;justify-content:space-between;font-size:14px;color:#59626e}
</style></head><body>
<div class="eb">Breaking Changes · Netlify AI Gateway</div>
<h1>Three model vendors on one AI Gateway write every release and check each other</h1>
<p class="sub">Claude finds the questions you kept coming back to. GPT diffs your posts on each one, oldest first. Gemini rereads both posts of every claimed change and drops what it cannot confirm, then finds what you read before it. Models return post ids only: every quote is copied from the real post.</p>
<div class="grid">
  <div>
    <div class="lab"><b>1</b>Live on the site <span>The desk writing @atproto.com's release, captured on production</span></div>
    <div class="frame"><div class="bar"><i></i><i></i><i></i><code>breaking-changes-2026.netlify.app/r/atproto.com</code></div><img src="${A("building.png")}" alt=""></div>
  </div>
  <div>
    <div class="lab"><b>2</b>On every release <span>What the desk did, the models and the cost</span></div>
    <div class="plain"><img src="${A("ai-gateway-diffstat.png")}" alt=""></div>
  </div>
  <div>
    <div class="lab"><b>3</b>In the code <span>Official SDKs with no key or base URL</span></div>
    <div class="plain"><img src="${A("ai-gateway-code.png")}" alt=""></div>
  </div>
  <div>
    <div class="lab"><b>4</b>Measured <span>The three featured releases, 11 Dec 2026</span></div>
    <div class="facts">
      <div class="f"><b>3 vendors, 1 gateway</b><span>Anthropic, OpenAI and Google models, each with its own job</span></div>
      <div class="f"><b>0 provider keys</b><span>No API key in the code or in the site's settings</span></div>
      <div class="f"><b>${avg} credits</b><span>Average model cost of one release (${stats.map((x) => x.credits.toFixed(2)).join(", ")})</span></div>
      <div class="f"><b>${Math.min(...secs)} to ${Math.max(...secs)} s</b><span>From handle to finished release, reading up to ${Math.max(...stats.map((x) => x.posts)).toLocaleString("en-US")} posts and ${Math.max(...stats.map((x) => x.reads)).toLocaleString("en-US")} likes and reposts</span></div>
    </div>
  </div>
</div>
<div class="foot"><span>breaking-changes-2026.netlify.app</span><span>github.com/zkasuran/breaking-changes</span></div>
</body></html>`;
writeFileSync("/tmp/bc-ai-gateway-figure.html", html);
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto("file:///tmp/bc-ai-gateway-figure.html", { waitUntil: "load" });
await page.waitForTimeout(400);
await page.screenshot({ path: "docs/assets/ai-gateway.png", fullPage: true });
await browser.close();
console.log("wrote docs/assets/ai-gateway.png", JSON.stringify(stats), avg);
