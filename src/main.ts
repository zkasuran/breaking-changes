// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0

import "./styles.css";
import { navigate, render } from "./router.ts";
import { initNav, initTheme } from "./ui/chrome.ts";

initTheme();
initNav();

document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-nav]");
  if (!a) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/")) return;
  e.preventDefault();
  navigate(href);
});

window.addEventListener("popstate", () => void render());
void render();
