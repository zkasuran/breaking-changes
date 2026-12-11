// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
import { createHash } from "node:crypto";
import { defineConfig, type Plugin } from "vite";

/**
 * Production builds get a strict Content-Security-Policy meta tag. The only inline script is the
 * no-flash theme script in index.html, allowed by its hash. Avatars load from Bluesky's CDN only.
 * Dev keeps Vite's inline HMR working.
 */
function csp(): Plugin {
  return {
    name: "breakingchanges-csp",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          (m) => `'sha256-${createHash("sha256").update(m[1] ?? "").digest("base64")}'`,
        );
        const policy = [
          "default-src 'none'",
          `script-src 'self' ${hashes.join(" ")}`,
          "style-src 'self'",
          "img-src 'self' data: https://cdn.bsky.app",
          "font-src 'self'",
          "connect-src 'self'",
          "manifest-src 'self'",
          "base-uri 'none'",
          "form-action 'none'",
          "object-src 'none'",
          "frame-src 'none'",
        ].join("; ");
        return html.replace("<head>", `<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
      },
    },
  };
}

export default defineConfig({
  plugins: [csp()],
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false, target: "es2022" },
  server: { port: 5174, strictPort: true },
});
