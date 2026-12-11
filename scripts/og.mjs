// The social card, public/og.png (1200 x 630), rendered from HTML so it uses the site's own type.
// The diffstat is @seldo.com's release of 2026-12-11: 10 questions, 1 breaking change, 2 stable views.
// Usage: node scripts/og.mjs
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#f7f7f5;color:#111418;font-family:ui-sans-serif,system-ui,"Segoe UI",Roboto,Arial,sans-serif;padding:64px 72px;display:grid;grid-template-columns:1fr 410px;gap:48px;align-items:center}
.eb{font:700 17px/1 ui-monospace,Menlo,monospace;letter-spacing:.16em;color:#d9480f}
h1{font-size:70px;line-height:1.02;letter-spacing:-.035em;font-weight:800;margin:20px 0 22px}
h1 em{font-style:normal;color:#d9480f}
p{font-size:24px;line-height:1.4;color:#59626e}
.card{background:#fff;border:1px solid #e2e4e7;border-radius:22px;padding:26px;box-shadow:0 2px 6px rgba(17,20,24,.06),0 22px 54px rgba(17,20,24,.12)}
.top{display:flex;gap:12px;align-items:center;font:600 15px/1 ui-monospace,Menlo,monospace;color:#59626e}
.pill{border:1px solid #c9cdd3;border-radius:999px;padding:7px 12px;color:#111418;font-weight:700}
.bar{display:grid;grid-template-columns:repeat(10,1fr);gap:6px;margin:20px 0 22px}
.bar i{height:16px;border-radius:4px;background:#c9cdd3}
.bar i.b{background:#d9480f}.bar i.s{background:#067647}
.row{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid #e2e4e7}
.row:first-of-type{border-top:0}
.sq{width:12px;height:12px;border-radius:3px;margin-top:5px;flex:none}
.lab{font:700 14px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.08em}
.d{font-size:16px;color:#59626e;margin-top:4px}
</style></head><body>
<div><div class="eb">BREAKING CHANGES</div><h1>Your 2026, written as <em>release notes.</em></h1><p>What you shipped, what you read and the views you changed, each linked to the post that proves it.</p></div>
<div class="card"><div class="top"><span class="pill">v2026.12</span><span>@seldo.com · 10 questions</span></div>
<div class="bar"><i class="b"></i><i class="s"></i><i class="s"></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
<div class="row"><span class="sq" style="background:#d9480f"></span><div><div class="lab" style="color:#b93e0c">BREAKING CHANGES</div><div class="d">Views you changed</div></div></div>
<div class="row"><span class="sq" style="background:#067647"></span><div><div class="lab" style="color:#067647">STABLE</div><div class="d">Views you held all year</div></div></div>
<div class="row"><span class="sq" style="background:#175cd3"></span><div><div class="lab" style="color:#175cd3">SHIPPED</div><div class="d">What you launched</div></div></div>
<div class="row"><span class="sq" style="background:#6941c6"></span><div><div class="lab" style="color:#6941c6">READ</div><div class="d">What you read, by quarter</div></div></div>
</div></body></html>`;
writeFileSync("/tmp/bc-og.html", html);
const browser = await chromium.launch({ channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
await page.goto("file:///tmp/bc-og.html", { waitUntil: "load" });
await page.waitForTimeout(200);
await page.screenshot({ path: "public/og.png" });
await browser.close();
console.log("wrote public/og.png");
