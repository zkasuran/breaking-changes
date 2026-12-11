// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Shared page pieces, so every page uses one design system.

import { h, link } from "../lib/dom.ts";

type Kid = Node | string | null | undefined | false;

export function section(id: string | null, eyebrow: string, title: string, lede: string | null, ...body: Kid[]): HTMLElement {
  return h(
    "section",
    { class: "section", ...(id ? { id } : {}) },
    h("div", { class: "wrap" }, h("div", { class: "section-head" }, h("span", { class: "eyebrow" }, eyebrow), h("h2", {}, title), lede ? h("p", {}, lede) : null), ...body),
  );
}

export function notice(title: string, text: string, actions: Kid[] = [], bad = false): HTMLElement {
  return h(
    "div",
    { class: `notice${bad ? " bad" : ""}`, role: bad ? "alert" : "status" },
    h("strong", {}, title),
    h("p", { class: "muted" }, text),
    actions.length ? h("div", { class: "actions" }, ...actions) : null,
  );
}

export function avatar(url: string | null, name: string, size = 40): HTMLElement {
  if (url) return h("img", { class: "avatar", src: url, alt: "", width: size, height: size, loading: "lazy", referrerpolicy: "no-referrer" });
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return h("span", { class: "avatar avatar-none", "aria-hidden": "true" }, initial);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Mar 4, 2026" from an ISO time, in UTC so every visitor sees the same date. */
export function day(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export function monthYear(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function n(v: number): string {
  return v.toLocaleString("en-US");
}

/** A link to a post on bsky.app that opens in a new tab. */
export function postLink(url: string, text: Kid, cls = "post-link"): HTMLAnchorElement {
  return link(url, text, { class: cls });
}

export function chip(text: string, tone: "" | "breaking" | "stable" | "shipped" | "read" | "muted" = ""): HTMLElement {
  return h("span", { class: `chip${tone ? ` chip-${tone}` : ""}` }, text);
}

export function plural(count: number, one: string, many: string): string {
  return `${n(count)} ${count === 1 ? one : many}`;
}

/** Model labels arrive in lower case at times; the page shows them as a heading would. */
export function cap(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}
