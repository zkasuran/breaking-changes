// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// One person's release notes, or the live build log while the desk writes them.

import { parseWho } from "../../shared/handle.ts";
import type { Job, JobState, Release, Topic } from "../../shared/year.ts";
import { getRelease, writeRelease } from "../lib/api.ts";
import { clear, h, link } from "../lib/dom.ts";
import type { View } from "../router.ts";
import { avatar, cap, chip, day, monthYear, n, notice, plural, postLink } from "../ui/blocks.ts";
import { toast } from "../ui/chrome.ts";
import { diffCard, handleForm } from "./home.ts";

const SITE = "https://breaking-changes-2026.netlify.app";

const STEPS: { state: JobState; label: string; who: string }[] = [
  { state: "reading", label: "Read the public year", who: "Bluesky" },
  { state: "finding", label: "Find recurring questions and launches", who: "Claude" },
  { state: "diffing", label: "Diff each question, oldest post first", who: "GPT" },
  { state: "checking", label: "Check every change and stable view", who: "Gemini" },
  { state: "tracing", label: "Trace what was read before each change", who: "Gemini" },
  { state: "writing", label: "Write the release header", who: "Claude" },
];

function secs(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function logBox(lines: Job["log"]): HTMLElement {
  return h("ol", { class: "log", "aria-label": "Build log" }, ...lines.map((l) => h("li", {}, h("span", { class: "log-t" }, secs(l.ms)), h("span", { class: "log-x" }, l.text))));
}

function stepList(state: JobState, log: Job["log"]): HTMLElement {
  const order = STEPS.map((s) => s.state);
  const at = state === "queued" ? -1 : state === "done" ? order.length : order.indexOf(state);
  // Tracing runs only when a change was confirmed; when the desk moved past it, say so.
  const traced = log.some((l) => l.text.includes("looks through what you read"));
  return h(
    "ol",
    { class: "steps" },
    ...STEPS.map((s, i) => {
      const skipped = s.state === "tracing" && i < at && !traced;
      return h(
        "li",
        { class: skipped ? "skip" : i < at ? "done" : i === at ? "now" : "" },
        h("span", { class: "step-dot", "aria-hidden": "true" }),
        h("span", { class: "step-label" }, skipped ? `${s.label} (no change to trace)` : s.label),
        h("span", { class: `step-who who-${s.who.toLowerCase()}` }, s.who),
      );
    }),
  );
}

function buildingView(handle: string): { el: HTMLElement; update: (job: Job | null) => void } {
  const steps = h("div", {}, stepList("queued", []));
  const log = h("div", { class: "terminal-body" }, logBox([]));
  const el = h(
    "section",
    { class: "section building" },
    h(
      "div",
      { class: "wrap build-grid" },
      h(
        "div",
        {},
        h("span", { class: "eyebrow" }, "Writing the release"),
        h("h1", {}, `@${handle}, v2026`),
        h("p", { class: "lede" }, "The desk is reading the year now. This page fills in by itself when the release is out."),
        steps,
      ),
      h(
        "div",
        { class: "terminal", role: "log", "aria-live": "polite" },
        h("div", { class: "terminal-bar" }, h("span", {}), h("span", {}), h("span", {}), h("em", {}, "release desk")),
        log,
      ),
    ),
  );
  let shown = -1;
  let state: JobState | "" = "";
  const update = (job: Job | null) => {
    if (!job) return;
    if (job.state !== state) {
      state = job.state;
      clear(steps);
      steps.append(stepList(job.state, job.log));
    }
    if (job.log.length !== shown) {
      shown = job.log.length;
      clear(log);
      log.append(logBox(job.log));
      log.scrollTop = log.scrollHeight;
    }
  };
  return { el, update };
}

function shareText(r: Release): string {
  const bits = [plural(r.changes.length, "breaking change", "breaking changes"), plural(r.stable.length, "stable view", "stable views"), `${n(r.shipped.length)} shipped`];
  return `2026 release notes for @${r.handle}: ${bits.join(", ")}. ${SITE}/r/${r.handle}`;
}

/** A git-style diffstat of the year: one block per question the desk diffed. */
function diffstat(r: Release): HTMLElement {
  const changed = r.changes.length;
  const held = r.stable.length;
  const total = Math.max(r.stats.questions, changed + held, 1);
  const blocks = Array.from({ length: Math.min(total, 16) }, (_, i) => h("i", { class: i < changed ? "b-brk" : i < changed + held ? "b-stb" : "b-unc" }));
  const secsBuilt = Math.max(1, Math.round(r.stats.ms / 1000));
  return h(
    "aside",
    { class: "diffstat", "aria-label": "Release summary" },
    h("p", { class: "ds-title" }, plural(r.stats.questions, "question diffed", "questions diffed")),
    h("div", { class: "ds-bar", "aria-hidden": "true" }, ...blocks),
    h(
      "ul",
      { class: "ds-legend" },
      h("li", {}, h("i", { class: "b-brk" }), plural(changed, "breaking change", "breaking changes")),
      h("li", {}, h("i", { class: "b-stb" }), plural(held, "stable view", "stable views")),
      h("li", {}, h("i", { class: "b-unc" }), "no clear verdict"),
    ),
    h(
      "dl",
      { class: "ds-facts" },
      h("div", {}, h("dt", {}, "Shipped"), h("dd", {}, n(r.shipped.length))),
      h("div", {}, h("dt", {}, "Topics read"), h("dd", {}, n(r.topics.length))),
      h("div", {}, h("dt", {}, "Written in"), h("dd", {}, `${secsBuilt} s`)),
      h("div", {}, h("dt", {}, "AI Gateway"), h("dd", {}, `${r.stats.credits.toFixed(2)} credits`)),
    ),
    h("p", { class: "ds-models" }, r.stats.models.join(" · ")),
  );
}

function head(r: Release, navigate: (to: string) => void): HTMLElement {
  const copy = h("button", { class: "btn btn-ghost", type: "button" }, "Copy link");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${SITE}/r/${r.handle}`);
      toast("Link copied");
    } catch {
      toast(`${SITE}/r/${r.handle}`);
    }
  });
  const toc = (id: string, label: string, count: number) => h("a", { href: `#${id}`, "data-nav": "" }, label, h("span", { class: "toc-n" }, n(count)));
  return h(
    "section",
    { class: "rel-head" },
    h(
      "div",
      { class: "wrap rel-head-grid" },
      h(
        "div",
        { class: "rel-main" },
        h(
          "div",
          { class: "rel-who" },
          avatar(r.avatar, r.name, 56),
          h("div", {}, h("strong", {}, r.name), link(`https://bsky.app/profile/${r.handle}`, `@${r.handle}`, { class: "muted" })),
        ),
        h("div", { class: "rel-tags" }, h("span", { class: "tag-pill tag-lg" }, r.version), chip("Latest", "stable"), h("span", { class: "muted" }, `Released ${day(r.builtAt)}`)),
        h("h1", { class: "rel-code" }, r.codename),
        h("p", { class: "lede" }, r.summary),
        h(
          "div",
          { class: "rel-stats" },
          h("div", {}, h("b", {}, n(r.stats.posts)), h("span", {}, "posts read")),
          h("div", {}, h("b", {}, n(r.stats.likes)), h("span", {}, "likes")),
          h("div", {}, h("b", {}, n(r.stats.reposts)), h("span", {}, "reposts")),
          h("div", {}, h("b", {}, n(r.stats.follows)), h("span", {}, "new follows")),
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "a",
            { class: "btn btn-primary", href: `https://bsky.app/intent/compose?text=${encodeURIComponent(shareText(r))}`, rel: "noopener noreferrer", target: "_blank" },
            "Share on Bluesky",
          ),
          copy,
          h("button", { class: "btn btn-ghost", type: "button", onclick: () => navigate("/#write") }, "Write yours"),
        ),
        h(
          "nav",
          { class: "toc", "aria-label": "Sections" },
          toc("breaking", "Breaking", r.changes.length),
          toc("stable", "Stable", r.stable.length),
          toc("shipped", "Shipped", r.shipped.length),
          toc("read", "Read", r.topics.length),
          toc("build", "Build", r.log.length),
        ),
      ),
      diffstat(r),
    ),
  );
}

function part(id: string, label: string, labelClass: string, title: string, lede: string | null, ...body: (Node | null)[]): HTMLElement {
  return h(
    "section",
    { class: "section rel-part", id },
    h("div", { class: "wrap" }, h("div", { class: "section-head" }, h("span", { class: labelClass }, label), h("h2", {}, title), lede ? h("p", {}, lede) : null), ...body),
  );
}

function breaking(r: Release): HTMLElement {
  if (r.changes.length === 0) {
    return part(
      "breaking",
      "Breaking changes",
      "label-breaking",
      "No breaking changes this year",
      null,
      h(
        "div",
        { class: "stable-release" },
        h("span", { class: "sr-check", "aria-hidden": "true" }),
        h(
          "div",
          {},
          h("strong", {}, "Stable release"),
          h(
            "p",
            { class: "muted" },
            r.stats.questions
              ? `The desk diffed ${plural(r.stats.questions, "question", "questions")} you kept coming back to. ${r.stable.length ? `${plural(r.stable.length, "view", "views")} held all year and none changed.` : "None of them moved."} Your API is stable.`
              : "Not enough posts that state a view to diff this year. Your API is stable by default.",
          ),
        ),
      ),
    );
  }
  return part(
    "breaking",
    "Breaking changes",
    "label-breaking",
    plural(r.changes.length, "view you changed", "views you changed"),
    "Then and now, checked by a second model against both posts. With each, the posts you liked before the change that point to the new view.",
    h(
      "div",
      { class: "changes" },
      ...r.changes.map((c) =>
        h(
          "div",
          { class: "change" },
          diffCard(c),
          c.influences.length
            ? h(
                "div",
                { class: "influences" },
                h("p", { class: "inf-head" }, "Read before the change"),
                ...c.influences.map((i) =>
                  h(
                    "figure",
                    { class: "inf" },
                    h("blockquote", {}, i.text),
                    h("figcaption", {}, postLink(i.url, `@${i.author.handle}`), h("span", { class: "muted" }, ` · ${i.kind === "repost" ? "reposted" : "liked"} ${day(i.at)}`)),
                    h("p", { class: "inf-why" }, i.why),
                  ),
                ),
              )
            : h("p", { class: "inf-none muted" }, "No post you liked before this change argued for it. This one may have come from living it."),
        ),
      ),
    ),
  );
}

function stable(r: Release): HTMLElement {
  if (r.stable.length === 0)
    return part("stable", "Stable", "label-stable", "No view stated twice, months apart", "A stable view needs two posts at least eight weeks apart that say the same thing.");
  return part(
    "stable",
    "Stable",
    "label-stable",
    plural(r.stable.length, "view you held all year", "views you held all year"),
    "Said once, said again months later, never moved.",
    h(
      "ul",
      { class: "stables" },
      ...r.stable.map((s) =>
        h(
          "li",
          { class: "stable" },
          h("span", { class: "stable-topic" }, cap(s.topic)),
          h("p", { class: "stable-view" }, s.view),
          h("p", { class: "stable-when muted" }, "First said ", postLink(s.first.url, monthYear(s.first.at)), ", still saying it ", postLink(s.last.url, monthYear(s.last.at))),
          h("details", {}, h("summary", {}, "Read both posts"), h("blockquote", {}, s.first.text), h("blockquote", {}, s.last.text)),
        ),
      ),
    ),
  );
}

function shipped(r: Release): HTMLElement {
  if (r.shipped.length === 0)
    return part("shipped", "Shipped", "label-shipped", "No launches in your posts", "Announce a launch, a release, a talk or a post on Bluesky and it lands here next year.");
  return part(
    "shipped",
    "Shipped",
    "label-shipped",
    plural(r.shipped.length, "thing you shipped", "things you shipped"),
    "Launches, releases, posts and talks you announced, in date order.",
    h(
      "ol",
      { class: "ships" },
      ...r.shipped.map((s) =>
        h(
          "li",
          { class: "ship" },
          h("span", { class: "ship-date" }, day(s.at)),
          h(
            "div",
            {},
            h("strong", {}, s.title),
            h("p", { class: "muted" }, s.text),
            postLink(s.url, s.likes ? `${plural(s.likes, "like", "likes")} on the announcement` : "The announcement"),
          ),
        ),
      ),
    ),
  );
}

function bars(t: Topic): HTMLElement {
  const max = Math.max(...t.quarters, 0.0001);
  return h(
    "div",
    { class: "bars", role: "img", "aria-label": t.quarters.map((q, i) => `Q${i + 1} ${Math.round(q * 100)} percent`).join(", ") },
    ...t.quarters.map((q, i) => {
      const bar = h("span", { class: "bar" });
      bar.style.setProperty("--h", `${Math.max(4, Math.round((q / max) * 100))}%`);
      return h("div", { class: "bar-col" }, h("div", { class: "bar-track" }, bar), h("span", { class: "bar-q" }, `Q${i + 1}`));
    }),
  );
}

function read(r: Release): HTMLElement {
  const topics = r.topics.length
    ? h(
        "div",
        { class: "topics" },
        ...r.topics.map((t) =>
          h(
            "article",
            { class: "topic" },
            h(
              "header",
              {},
              h("strong", {}, t.label),
              t.trend === "added" ? chip("Added", "stable") : t.trend === "deprecated" ? chip("Deprecated", "muted") : null,
              h("span", { class: "muted topic-share" }, `${Math.round(t.share * 100)}% of the year`),
            ),
            bars(t),
            t.examples[0] ? h("p", { class: "topic-ex" }, h("span", { class: "muted" }, `@${t.examples[0].author}: `), postLink(t.examples[0].url, t.examples[0].text)) : null,
          ),
        ),
      )
    : h("p", { class: "muted" }, "Not enough likes and reposts this year to sort into topics.");
  const people = (title: string, rows: HTMLElement[]) => (rows.length ? h("div", { class: "people" }, h("h3", {}, title), h("ol", {}, ...rows)) : null);
  return part(
    "read",
    "Read",
    "label-read",
    "What you read",
    `From ${plural(r.stats.likes, "like", "likes")} and ${plural(r.stats.reposts, "repost", "reposts")}, sampled evenly across the year. Politics and news are left out, so the shares add up to less than the whole.`,
    topics,
    h(
      "div",
      { class: "people-grid" },
      people(
        "Dependencies: the people you read most",
        r.dependencies
          .slice(0, 6)
          .map((d) => h("li", {}, link(`https://bsky.app/profile/${d.handle}`, `@${d.handle}`), h("span", { class: "muted" }, ` ${plural(d.count, "post", "posts")}`))),
      ),
      people(
        "Contributors: followed this year, read since",
        r.contributors.map((c) =>
          h(
            "li",
            {},
            link(`https://bsky.app/profile/${c.handle}`, `@${c.handle}`),
            h("span", { class: "muted" }, ` followed ${monthYear(c.followedAt)}, ${plural(c.reads, "post", "posts")} since`),
          ),
        ),
      ),
      people(
        "Sites you read most",
        r.links.slice(0, 6).map((l) => h("li", {}, h("span", {}, l.domain), h("span", { class: "muted" }, ` ${plural(l.count, "link", "links")}`))),
      ),
    ),
  );
}

function build(r: Release): HTMLElement {
  return part(
    "build",
    "Build",
    "label-muted",
    "How this release was written",
    `${plural(r.stats.questions, "question", "questions")} diffed, ${plural(r.stats.candidates, "possible change", "possible changes")} checked, ${plural(r.stats.confirmed, "kept", "kept")}. ${Math.round(r.stats.ms / 1000)} s and ${r.stats.credits.toFixed(2)} Netlify credits on Netlify AI Gateway.`,
    h("div", { class: "chips" }, ...r.stats.models.map((m) => chip(m, "muted"))),
    h("div", { class: "terminal" }, h("div", { class: "terminal-bar" }, h("span", {}), h("span", {}), h("span", {}), h("em", {}, "release desk")), logBox(r.log)),
  );
}

function renderRelease(main: HTMLElement, r: Release, navigate: (to: string) => void): void {
  clear(main);
  document.title = `@${r.handle} ${r.version} "${r.codename}", Breaking Changes`;
  main.append(
    head(r, navigate),
    breaking(r),
    stable(r),
    shipped(r),
    read(r),
    build(r),
    h("section", { class: "section band" }, h("div", { class: "wrap band-inner" }, h("h2", {}, "Write your own release"), handleForm(navigate))),
  );
}

export const release: View = async (main, { params, signal, navigate }) => {
  const who = parseWho(params[0] ?? "");
  if (!who) return;
  const key = who.kind === "handle" ? who.handle : who.did;
  main.append(h("div", { class: "wrap section" }, h("div", { class: "skeleton rel-skel" })));
  let wrote = false;
  let live: ReturnType<typeof buildingView> | null = null;
  for (let tick = 0; tick < 600 && !signal.aborted; tick++) {
    const res = await getRelease(key);
    if (signal.aborted) return;
    if (res.status === "ready") {
      renderRelease(main, res.release, navigate);
      return;
    }
    if (res.status === "building") {
      if (!live) {
        live = buildingView(key);
        clear(main);
        main.append(live.el);
      }
      live.update(res.job);
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    if (res.status === "none" && !wrote) {
      // No release yet: ask for one once, then follow its build.
      wrote = true;
      const w = await writeRelease(key);
      if (signal.aborted) return;
      if (w.status === "error") {
        clear(main);
        main.append(
          h(
            "div",
            { class: "wrap section" },
            notice(`No release for @${key} yet`, w.message, [h("a", { class: "btn btn-primary", href: "/#write", "data-nav": "" }, "Try another handle")], true),
          ),
        );
        return;
      }
      if (w.handle !== key) {
        navigate(`/r/${w.handle}`);
        return;
      }
      continue;
    }
    clear(main);
    if (res.status === "failed") {
      main.append(
        h(
          "div",
          { class: "wrap section" },
          notice(`The release for @${key} did not go out`, res.job.error?.message ?? "The desk stopped before the release was written.", [
            h("a", { class: "btn btn-primary", href: "/#write", "data-nav": "" }, "Try another handle"),
            h("a", { class: "btn btn-ghost", href: "/r/seldo.com", "data-nav": "" }, "Read @seldo.com"),
          ]),
          res.job.log.length ? h("div", { class: "terminal" }, logBox(res.job.log)) : null,
        ),
      );
      return;
    }
    const msg = res.status === "error" ? res.message : "Nobody has written this release yet.";
    main.append(
      h("div", { class: "wrap section" }, notice(`No release for @${key}`, msg, [h("a", { class: "btn btn-primary", href: "/#write", "data-nav": "" }, "Write a release")], true)),
    );
    return;
  }
};
