// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// The home page: the handle box, a real breaking change from a featured release, the desk and
// the featured releases.

import { DEMO_VIDEO, FEATURED } from "../../shared/featured.ts";
import { parseWho } from "../../shared/handle.ts";
import type { Change } from "../../shared/year.ts";
import { getFeatured, getRelease, writeRelease } from "../lib/api.ts";
import { clear, h, safeHref, svg } from "../lib/dom.ts";
import type { View } from "../router.ts";
import { avatar, cap, chip, monthYear, n, plural, postLink, section } from "../ui/blocks.ts";

const KIND_LABEL: Record<Change["kind"], string> = {
  reversed: "Reversed",
  softened: "Softened",
  hardened: "Hardened",
  "self-reported": "Changed, in your words",
};

/** A link to the demo video, with a play mark. Nothing renders until the video exists. */
export function demoLink(): HTMLElement | null {
  if (!DEMO_VIDEO) return null;
  const icon = svg(
    "svg",
    { width: 20, height: 20, viewBox: "0 0 24 24", "aria-hidden": "true" },
    svg("circle", { cx: 12, cy: 12, r: 11, fill: "currentColor", opacity: 0.14 }),
    svg("path", { d: "M10 8.2v7.6l6.2-3.8z", fill: "currentColor" }),
  );
  return h("p", { class: "demo-link" }, h("a", { href: safeHref(DEMO_VIDEO.url), rel: "noopener noreferrer", target: "_blank" }, icon, `Watch the ${DEMO_VIDEO.length} demo`));
}

/** The handle box. Used on the home page and on the release page's "write another" band. */
export function handleForm(navigate: (to: string) => void, autofocus = false): HTMLElement {
  const input = h("input", {
    id: "who",
    name: "who",
    type: "text",
    inputmode: "url",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder: "yourname.bsky.social",
    "aria-describedby": "who-help",
    maxlength: 300,
    required: true,
    ...(autofocus ? { autofocus: true } : {}),
  });
  const button = h("button", { class: "btn btn-primary btn-lg", type: "submit" }, "Write my release notes");
  const help = h("p", { class: "form-help", id: "who-help" }, "Public posts only. No sign-in. A release takes about half a minute.");
  const form = h(
    "form",
    { class: "who-form", novalidate: true },
    h("label", { class: "sr-only", for: "who" }, "Bluesky handle"),
    h("div", { class: "who-field" }, h("span", { class: "who-at", "aria-hidden": "true" }, "@"), input),
    button,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const who = parseWho(input.value);
    if (!who) {
      help.textContent = "That is not a Bluesky handle. Handles look like seldo.com or name.bsky.social.";
      help.classList.add("bad");
      input.focus();
      return;
    }
    button.setAttribute("disabled", "");
    button.textContent = "Finding you on Bluesky";
    help.classList.remove("bad");
    const res = await writeRelease(who.kind === "handle" ? who.handle : who.did);
    button.removeAttribute("disabled");
    button.textContent = "Write my release notes";
    if (res.status === "error") {
      help.textContent = res.message;
      help.classList.add("bad");
      return;
    }
    navigate(`/r/${res.handle}`);
  });
  return h("div", { class: "who" }, form, help);
}

/** A change drawn as a diff: the old view removed, the new view added, each with its receipt. */
export function diffCard(c: Change, compact = false): HTMLElement {
  const minus = c.before
    ? h(
        "div",
        { class: "diff-line del" },
        h("span", { class: "diff-sign", "aria-hidden": "true" }, "-"),
        h(
          "div",
          { class: "diff-body" },
          h("p", { class: "diff-view" }, c.then),
          compact ? null : h("blockquote", {}, c.before.text),
          postLink(c.before.url, monthYear(c.before.at), "diff-date"),
        ),
      )
    : h(
        "div",
        { class: "diff-line del" },
        h("span", { class: "diff-sign", "aria-hidden": "true" }, "-"),
        h("div", { class: "diff-body" }, h("p", { class: "diff-view" }, c.then), h("span", { class: "diff-date muted" }, "Before, in your own words")),
      );
  const plus = h(
    "div",
    { class: "diff-line add" },
    h("span", { class: "diff-sign", "aria-hidden": "true" }, "+"),
    h(
      "div",
      { class: "diff-body" },
      h("p", { class: "diff-view" }, c.now),
      compact ? null : h("blockquote", {}, c.after.text),
      postLink(c.after.url, monthYear(c.after.at), "diff-date"),
    ),
  );
  return h(
    "article",
    { class: "diff-card" },
    h("header", { class: "diff-head" }, h("span", { class: "diff-file" }, cap(c.topic)), chip(KIND_LABEL[c.kind], "breaking")),
    minus,
    plus,
  );
}

function heroVisual(): HTMLElement {
  const box = h("div", { class: "hero-visual", "aria-live": "polite" }, h("div", { class: "skeleton hero-skel" }));
  void (async () => {
    for (const handle of FEATURED) {
      const res = await getRelease(handle);
      if (res.status !== "ready") continue;
      const c = res.release.changes.find((x) => x.before) ?? res.release.changes[0];
      if (!c) continue;
      const r = res.release;
      clear(box);
      const inf = c.influences[0];
      box.append(
        h(
          "div",
          { class: "release-window" },
          h(
            "div",
            { class: "window-bar" },
            h("span", { class: "tag-pill" }, r.version),
            h("a", { class: "window-who", href: `/r/${r.handle}`, "data-nav": "" }, `@${r.handle}`),
            h("span", { class: "window-code" }, r.codename),
          ),
          h("p", { class: "window-label" }, h("span", { class: "label-breaking" }, "Breaking change")),
          diffCard(c, true),
          inf
            ? h(
                "p",
                { class: "window-influence" },
                h("span", { class: "muted" }, `Liked ${monthYear(inf.at)}, before the change: `),
                postLink(inf.url, `@${inf.author.handle}`),
                h("span", {}, `. ${inf.why}`),
              )
            : null,
          h("a", { class: "window-more", href: `/r/${r.handle}`, "data-nav": "" }, `Read the whole release of @${r.handle}`),
        ),
      );
      return;
    }
    clear(box);
    box.append(h("div", { class: "release-window" }, h("p", { class: "muted" }, "The featured releases are being written. Type a handle to write one now.")));
  })();
  return box;
}

function deskStrip(): HTMLElement {
  const stats = h("p", { class: "desk-proof muted" }, "Measured on a featured release when it loads.");
  void (async () => {
    const res = await getRelease(FEATURED[0]);
    if (res.status !== "ready") return;
    const s = res.release.stats;
    clear(stats);
    stats.append(
      "For ",
      postLink(`https://bsky.app/profile/${res.release.handle}`, `@${res.release.handle}`),
      ": ",
      h("b", {}, plural(s.posts, "post", "posts")),
      " and ",
      h("b", {}, plural(s.likes + s.reposts, "like and repost", "likes and reposts")),
      " read, ",
      h("b", {}, plural(s.questions, "question", "questions")),
      " diffed, ",
      h("b", {}, plural(s.confirmed, "breaking change", "breaking changes")),
      " confirmed and ",
      h("b", {}, plural(res.release.stable.length, "stable view", "stable views")),
      " in ",
      h("b", {}, `${Math.round(s.ms / 1000)} s`),
      " for ",
      h("b", {}, `${s.credits.toFixed(2)} Netlify credits`),
      ".",
    );
  })();
  const step = (num: string, who: string, title: string, text: string) =>
    h(
      "li",
      { class: "desk-step" },
      h("span", { class: "desk-num" }, num),
      h("div", {}, h("span", { class: `desk-who who-${who.toLowerCase()}` }, who), h("h3", {}, title), h("p", {}, text)),
    );
  return h(
    "div",
    { class: "desk" },
    h(
      "ol",
      { class: "desk-steps" },
      step("1", "Claude", "Finds your recurring questions", "Reads every post you wrote since July 2025 and lists the questions you kept coming back to, plus what you shipped."),
      step("2", "GPT", "Diffs each question", "Reads your posts on one question at a time, oldest first. Then it says whether your view changed or held."),
      step("3", "Gemini", "Checks, then traces", "Rereads both posts with what they replied to, drops weak claims, then finds what you liked before each change."),
    ),
    stats,
  );
}

function featuredGrid(): HTMLElement {
  const grid = h("div", { class: "cards" }, ...FEATURED.map(() => h("div", { class: "card skeleton card-skel" })));
  void (async () => {
    const cards = await getFeatured();
    clear(grid);
    if (cards.length === 0) {
      grid.append(h("p", { class: "muted" }, "The featured releases are being written. Try a handle above."));
      return;
    }
    for (const c of cards) {
      grid.append(
        h(
          "a",
          { class: "card release-card", href: `/r/${c.handle}`, "data-nav": "" },
          h("div", { class: "card-top" }, avatar(c.avatar, c.name, 44), h("div", {}, h("strong", {}, c.name), h("span", { class: "muted" }, `@${c.handle}`))),
          h("p", { class: "card-code" }, h("span", { class: "tag-pill" }, c.version), " ", c.codename),
          h("p", { class: "card-sum" }, c.summary),
          h(
            "div",
            { class: "chips" },
            chip(plural(c.changes, "breaking change", "breaking changes"), c.changes ? "breaking" : "muted"),
            chip(plural(c.stable, "stable view", "stable views"), "stable"),
            chip(`${n(c.shipped)} shipped`, "shipped"),
          ),
        ),
      );
    }
  })();
  return grid;
}

export const home: View = (main, { navigate }) => {
  main.append(
    h(
      "section",
      { class: "hero", id: "write" },
      h(
        "div",
        { class: "wrap hero-grid" },
        h(
          "div",
          { class: "hero-copy" },
          h("span", { class: "eyebrow" }, "Your year in review, v2026"),
          h("h1", {}, "Your 2026, written as release notes."),
          h(
            "p",
            { class: "lede" },
            "Type a Bluesky handle. Three AI models read your year and write up what you shipped, what you read and the views you changed, with the posts that changed them.",
          ),
          handleForm(navigate),
          h(
            "p",
            { class: "try" },
            h("span", { class: "muted" }, "Try "),
            ...FEATURED.flatMap((f, i) => [i ? h("span", { class: "muted" }, " · ") : null, h("a", { href: `/r/${f}`, "data-nav": "" }, `@${f}`)]),
          ),
          demoLink(),
        ),
        heroVisual(),
      ),
    ),
    section(
      "sections",
      "What a release holds",
      "Four sections, each line linked to a post",
      "The same headings as the release notes you ship at work, about your own year.",
      h(
        "div",
        { class: "kinds" },
        h(
          "div",
          { class: "kind" },
          h("span", { class: "label-breaking" }, "Breaking changes"),
          h("p", {}, "Views you changed this year: what you said then, what you say now and the posts you liked in between."),
        ),
        h("div", { class: "kind" }, h("span", { class: "label-stable" }, "Stable"), h("p", {}, "Views you stated months apart and never moved on. Your stable API.")),
        h(
          "div",
          { class: "kind" },
          h("span", { class: "label-shipped" }, "Shipped"),
          h("p", {}, "What you launched, released, wrote or gave as a talk, in date order with the post that announced it."),
        ),
        h(
          "div",
          { class: "kind" },
          h("span", { class: "label-read" }, "Read"),
          h("p", {}, "What you liked and reposted, quarter by quarter: topics added, topics dropped and the people you read most."),
        ),
      ),
    ),
    section(
      "desk",
      "The release desk",
      "Three models, one job each, one Netlify AI Gateway",
      "No model keys in the code: Netlify injects them. Models return post ids. The code copies every quote from your posts.",
      deskStrip(),
    ),
    section("featured", "Featured releases", "Read a whole release", null, featuredGrid()),
  );
};
