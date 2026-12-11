// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Site chrome: the theme toggle, the category menu and the toast.

export function initTheme(): void {
  const btn = document.querySelector<HTMLButtonElement>("#theme");
  const set = (t: "light" | "dark") => {
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("theme", t);
    } catch {
      // private mode
    }
    if (btn) {
      btn.setAttribute("aria-pressed", String(t === "dark"));
      btn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
      btn.dataset.mode = t;
    }
  };
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  set(current);
  btn?.addEventListener("click", () => set(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"));
}

export function initNav(): void {
  const nav = document.querySelector<HTMLElement>("#nav");
  const menuBtn = document.querySelector<HTMLButtonElement>("#menu");
  if (!nav) return;
  const items = [...nav.querySelectorAll<HTMLElement>(".nav-item")];
  const hoverable = matchMedia("(hover: hover) and (min-width: 861px)");

  const close = (except?: HTMLElement) => {
    for (const it of items) {
      if (it === except) continue;
      it.classList.remove("open");
      it.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "false");
    }
  };
  const open = (it: HTMLElement) => {
    close(it);
    it.classList.add("open");
    it.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "true");
  };

  for (const it of items) {
    const trigger = it.querySelector<HTMLButtonElement>(".nav-trigger");
    const links = [...it.querySelectorAll<HTMLAnchorElement>(".submenu a")];
    if (!trigger) continue;
    let leave: number | undefined;
    it.addEventListener("mouseenter", () => {
      if (!hoverable.matches) return;
      window.clearTimeout(leave);
      open(it);
    });
    it.addEventListener("mouseleave", () => {
      if (!hoverable.matches) return;
      leave = window.setTimeout(() => {
        it.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
      }, 140);
    });
    trigger.addEventListener("click", () => {
      if (it.classList.contains("open")) {
        it.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
      } else open(it);
    });
    trigger.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        // Stop here, or the item's own handler sees this event and moves past the first link.
        e.stopPropagation();
        open(it);
        links[0]?.focus();
        if (document.activeElement !== links[0]) requestAnimationFrame(() => links[0]?.focus());
      } else if (e.key === "Escape") {
        close();
      }
    });
    it.addEventListener("keydown", (e) => {
      const i = links.indexOf(document.activeElement as HTMLAnchorElement);
      if (i < 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        links[(i + 1) % links.length]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        links[(i - 1 + links.length) % links.length]?.focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
        trigger.focus();
      }
    });
    it.addEventListener("focusout", (e) => {
      if (!it.contains(e.relatedTarget as Node | null)) {
        it.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!nav.contains(e.target as Node) && e.target !== menuBtn && !menuBtn?.contains(e.target as Node)) {
      close();
      if (nav.classList.contains("open")) {
        nav.classList.remove("open");
        menuBtn?.setAttribute("aria-expanded", "false");
      }
    }
  });

  menuBtn?.addEventListener("click", () => {
    const on = !nav.classList.contains("open");
    nav.classList.toggle("open", on);
    menuBtn.setAttribute("aria-expanded", String(on));
  });

  // Any navigation closes everything, including a tap on the current page's link.
  nav.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("a")) {
      close();
      nav.classList.remove("open");
      menuBtn?.setAttribute("aria-expanded", "false");
    }
  });
}

let toastTimer: number | undefined;

export function toast(msg: string): void {
  let el = document.querySelector<HTMLElement>("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el?.classList.remove("show"), 2600);
}
