// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// History routing with an error boundary per view, so one broken page never blanks the site.

import { parseWho } from "../shared/handle.ts";
import { clear, h } from "./lib/dom.ts";
import { notice } from "./ui/blocks.ts";

export interface ViewCtx {
  params: string[];
  query: URLSearchParams;
  signal: AbortSignal;
  navigate: (to: string) => void;
}

export type View = (main: HTMLElement, ctx: ViewCtx) => void | Promise<void>;

interface Route {
  re: RegExp;
  load: () => Promise<View>;
  title: (params: string[]) => string;
  /** Checks a route parameter before any fetch uses it. */
  check?: (params: string[]) => boolean;
}

const routes: Route[] = [
  { re: /^\/$/, load: async () => (await import("./pages/home.ts")).home, title: () => "Breaking Changes: your 2026 on Bluesky, written as release notes" },
  {
    re: /^\/r\/([^/]+)\/?$/,
    load: async () => (await import("./pages/release.ts")).release,
    title: (p) => `@${p[0] ?? ""} 2026 release notes, Breaking Changes`,
    check: (p) => parseWho(p[0] ?? "") !== null,
  },
  { re: /^\/how\/?$/, load: async () => (await import("./pages/info.ts")).how, title: () => "How it works, Breaking Changes" },
  { re: /^\/developers\/?$/, load: async () => (await import("./pages/info.ts")).developers, title: () => "Developers, Breaking Changes" },
];

let current: AbortController | null = null;

export function navigate(to: string): void {
  const url = new URL(to, location.origin);
  if (url.origin !== location.origin) {
    location.href = url.href;
    return;
  }
  if (url.pathname === location.pathname && url.search === location.search && url.hash) {
    history.pushState(null, "", url.pathname + url.search + url.hash);
    scrollToHash(url.hash);
    return;
  }
  history.pushState(null, "", url.pathname + url.search + url.hash);
  void render();
}

function scrollToHash(hash: string): void {
  const id = decodeURIComponent(hash.slice(1));
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return;
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

export async function render(): Promise<void> {
  const main = document.querySelector<HTMLElement>("#app");
  if (!main) return;
  current?.abort();
  const ctl = new AbortController();
  current = ctl;
  const path = location.pathname;
  const match = routes.map((r) => ({ r, m: r.re.exec(path) })).find((x) => x.m);
  clear(main);
  if (!match || !match.m) {
    document.title = "Not found, Breaking Changes";
    main.append(
      h(
        "div",
        { class: "wrap section" },
        notice("That page is not here", "Write your release notes on the home page, or read a featured release.", [
          h("a", { class: "btn btn-primary", href: "/", "data-nav": "" }, "Go home"),
          h("a", { class: "btn btn-ghost", href: "/r/seldo.com", "data-nav": "" }, "Read @seldo.com"),
        ]),
      ),
    );
    return;
  }
  const params = match.m.slice(1).map((p) => safeDecode(p ?? ""));
  if (params.some((p) => p === null) || (match.r.check && !match.r.check(params as string[]))) {
    document.title = "Not a Bluesky handle, Breaking Changes";
    main.append(
      h(
        "div",
        { class: "wrap section" },
        notice(
          "That is not a Bluesky handle",
          "Handles look like seldo.com or name.bsky.social.",
          [h("a", { class: "btn btn-primary", href: "/#write", "data-nav": "" }, "Write a release")],
          true,
        ),
      ),
    );
    return;
  }
  const clean = params as string[];
  document.title = match.r.title(clean);
  try {
    const view = await match.r.load();
    if (ctl.signal.aborted) return;
    await view(main, { params: clean, query: new URLSearchParams(location.search), signal: ctl.signal, navigate });
    if (location.hash && !ctl.signal.aborted) requestAnimationFrame(() => scrollToHash(location.hash));
    else if (!ctl.signal.aborted) window.scrollTo(0, 0);
  } catch (e) {
    if (ctl.signal.aborted) return;
    console.error(e);
    clear(main);
    main.append(
      h(
        "div",
        { class: "wrap section" },
        notice(
          "This page hit a problem",
          "The rest of the site still works. Reload to try again.",
          [h("a", { class: "btn btn-primary", href: location.pathname }, "Reload")],
          true,
        ),
      ),
    );
  }
}
