// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// How it works and the developer page.

import { LIMITS } from "../../shared/limits.ts";
import { h, link } from "../lib/dom.ts";
import type { View } from "../router.ts";
import { section } from "../ui/blocks.ts";
import { demoLink } from "./home.ts";

function pageHead(eyebrow: string, title: string, lede: string, extra: HTMLElement | null = null): HTMLElement {
  return h("section", { class: "page-head" }, h("div", { class: "wrap" }, h("span", { class: "eyebrow" }, eyebrow), h("h1", {}, title), h("p", { class: "lede" }, lede), extra));
}

function rows(items: [string, string][]): HTMLElement {
  return h("dl", { class: "rows" }, ...items.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
}

export const how: View = (main) => {
  main.append(
    pageHead(
      "How it works",
      "A release desk for your year",
      "Your public Bluesky year goes in. Release notes come out. Every line in them links to the post that proves it.",
      demoLink(),
    ),
    section(
      "desk",
      "The release desk",
      "Three models through Netlify AI Gateway, one job each",
      "The functions call Anthropic, OpenAI and Google with their own SDKs and no keys. Netlify injects the credentials and bills the tokens as credits.",
      h(
        "ol",
        { class: "desk-steps wide" },
        h(
          "li",
          { class: "desk-step" },
          h("span", { class: "desk-num" }, "1"),
          h(
            "div",
            {},
            h("span", { class: "desk-who who-claude" }, "Claude Haiku 5.5"),
            h("h3", {}, "Finds the questions you kept coming back to"),
            h(
              "p",
              {},
              "One pass over every post you wrote since July 2025 that can carry a view. It lists up to 12 specific questions you stated a view on more than once, with the posts and the words you used. It also lists the things you shipped this year.",
            ),
          ),
        ),
        h(
          "li",
          { class: "desk-step" },
          h("span", { class: "desk-num" }, "2"),
          h(
            "div",
            {},
            h("span", { class: "desk-who who-gpt" }, "GPT 6 Luna"),
            h("h3", {}, "Diffs each question on its own"),
            h(
              "p",
              {},
              "For each question the code gathers your posts that use its words, oldest first, with what each one replied to. GPT reads them in order and answers changed, stable or unclear, naming the two posts.",
            ),
          ),
        ),
        h(
          "li",
          { class: "desk-step" },
          h("span", { class: "desk-num" }, "3"),
          h(
            "div",
            {},
            h("span", { class: "desk-who who-gemini" }, "Gemini 3.1 Flash Lite"),
            h("h3", {}, "Checks every claim, then traces it"),
            h(
              "p",
              {},
              "A second vendor rereads both posts in full for every change and every stable view and drops what it cannot confirm. For each change it then reads the posts you liked between the two dates and picks the ones that point to the new view.",
            ),
          ),
        ),
      ),
    ),
    section(
      "receipts",
      "Receipts",
      "Every line has a receipt",
      null,
      h(
        "ul",
        { class: "ticks" },
        h("li", {}, "Models only ever answer with post ids and short labels. The code copies each quote from your own post, so a model cannot put words in your mouth."),
        h("li", {}, "An id a model makes up is dropped: it must exist, sit in the set that model was shown and come in the right order."),
        h("li", {}, "A change needs two vendors to agree. A view held all year needs two posts at least eight weeks apart and the same second check."),
        h("li", {}, 'Posts where you say it yourself ("I used to think", "changed my mind") are found by the code and checked the same way.'),
      ),
    ),
    section(
      "sections",
      "Reading your release",
      "What each heading means",
      null,
      rows([
        ["Breaking changes", "A view you stated in one post and moved away from in a later one this year: reversed, softened, hardened or changed in your own words."],
        [
          "Read before the change",
          "Posts you liked or reposted between the two dates that argue for the new view. Liking a post before you change your mind does not prove it changed it, so the release shows them as what you read, not as the cause.",
        ],
        ["Stable", "A view you stated at least twice, eight weeks or more apart, with no change between."],
        ["Shipped", "Posts where you announced something you made: a product, a release, an article, a talk or a video."],
        [
          "Read",
          "Your likes and reposts sorted into topics by Claude, then counted per quarter. Added means a topic grew to at least twice its first half share in the second half; deprecated is the reverse.",
        ],
        ["Dependencies and contributors", "The accounts you liked most. Then the accounts you started following this year that you read the most since."],
      ]),
    ),
    section(
      "privacy",
      "Privacy and data",
      "Public posts only. Your opt-out holds",
      null,
      rows([
        [
          "What is read",
          `Your public posts since ${LIMITS.POSTS_FROM.slice(0, 7)}, your likes, reposts and follows this year, all public atproto records. Busy accounts are read month by month: up to ${LIMITS.POSTS_PER_MONTH} posts and ${LIMITS.LIKES_PER_MONTH} likes a month.`,
        ],
        ["What is skipped", "The desk is told to leave out partisan politics, elections, religion, health, sexuality and personal relationships."],
        ["Opted out", "Accounts that ask apps not to show them to signed-out people (the !no-unauthenticated label) are refused before anything is read."],
        ["What is kept", "The finished release, so its link works. A hashed visitor address for the daily limits. No sign-in, no cookies, no trackers."],
        [
          "Limits",
          `${LIMITS.BUILDS_PER_IP_PER_DAY} new releases per visitor and ${LIMITS.BUILDS_PER_DAY} in total per day. A release is rewritten at most weekly, so the model budget lasts the month.`,
        ],
      ]),
    ),
  );
};

export const developers: View = (main) => {
  main.append(
    pageHead("Developers", "Releases as JSON", "Every release is plain JSON behind a small API. The source is public."),
    section(
      "api",
      "Release API",
      "Read a release",
      null,
      h(
        "pre",
        { class: "code" },
        h(
          "code",
          {},
          'GET /api/release?who=seldo.com\n\n200 {"status":"ready","release":{...}}\n200 {"status":"building","job":{"state":"diffing","log":[...]}}\n404 {"status":"none"}',
        ),
      ),
      h(
        "pre",
        { class: "code" },
        h(
          "code",
          {},
          'POST /api/release  {"who":"seldo.com"}\n\n202 {"status":"building","handle":"seldo.com"}\n200 {"status":"ready","handle":"seldo.com"}\n429 {"status":"error","code":"busy_day","message":"..."}',
        ),
      ),
      rows([
        ["changes", "Breaking changes: topic, kind, before and after quotes (url, at, text, context), then and now, influences."],
        ["stable", "Views held all year: topic, view, first and last quotes."],
        ["shipped", "Title, date, the announcing post and its like count."],
        ["topics", "Label, share of the year, share per quarter, trend and example posts."],
        ["stats and log", "Counts read, questions, candidates, kept, credits, milliseconds, models and the build log."],
      ]),
    ),
    section(
      "gateway",
      "AI Gateway calls",
      "Which model does what",
      "Measured on the featured releases, 2026-12-11. Prices from Netlify's AI Gateway table, 180 credits per US dollar.",
      rows([
        ["claude-haiku-5-5", "Questions and launches (one call of up to about 55k input tokens), topics (one call), header (one call). Falls back to claude-haiku-4-5."],
        ["gpt-6-luna", "One diff per question, up to 12 small calls. Falls back to gpt-5.4-nano, then gpt-5.4-mini."],
        ["gemini-3.1-flash-lite", "One check per change and per stable view, one trace per change. Falls back to gemini-flash-lite-latest, then gemini-3.5-flash-lite."],
        ["Cost", "About 1 credit for a quiet account and about 2.5 for one that posts daily."],
      ]),
    ),
    section(
      "source",
      "Source and security",
      "The code, the gate and the limits on spend",
      null,
      rows([
        ["Source", "github.com/zkasuran/breaking-changes, TypeScript on Netlify Functions and Blobs."],
        ["No keys in code", "The model clients get no key and no base URL. The only project variable is the desk secret that guards the background build."],
        [
          "Input",
          "Handles and DIDs are parsed against strict patterns. Repository hosts from DID documents must be public https names, so a crafted document cannot aim a fetch inside the network.",
        ],
        ["Output", "Every field is shape checked on the server and again in the browser. It is rendered as text, never as HTML. Post links must point at bsky.app."],
        ["Spend", `Daily caps per visitor and overall, ${LIMITS.CREDITS_PER_DAY} credits a day and ${LIMITS.CREDITS_PER_MONTH} a month for models, rate limits on the API.`],
      ]),
      h("p", {}, link("https://github.com/zkasuran/breaking-changes", "Read the source on GitHub"), " · ", link("https://gitlab.com/zkasuran/breaking-changes", "GitLab mirror")),
    ),
  );
};
