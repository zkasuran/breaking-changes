<!-- SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
    <img src="docs/assets/banner-light.svg" alt="Breaking Changes: your 2026 on Bluesky, written as release notes" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://breaking-changes-2026.netlify.app"><b>Live site</b></a> ·
  <a href="https://youtu.be/qtaa2BBBPGo"><b>Demo video</b></a> ·
  <a href="#try-it-in-60-seconds">Try it</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="#api-quickstart">API</a>
</p>

<p align="center">
  <b>Netlify Unwrapped submission complete.</b> Entered 11 December 2026. Source mirror: <a href="https://gitlab.com/zkasuran/breaking-changes">gitlab.com/zkasuran/breaking-changes</a>
</p>

<p align="center">
  <img alt="Built on Netlify AI Gateway" src="https://img.shields.io/badge/built%20on-Netlify%20AI%20Gateway-d9480f?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/tests-34%20passing-2ea44f?style=flat-square">
  <img alt="Browser checks" src="https://img.shields.io/badge/browser%20checks-33%20passing-2ea44f?style=flat-square">
  <img alt="Audit" src="https://img.shields.io/badge/npm%20audit-0%20findings-2ea44f?style=flat-square">
  <img alt="Licence" src="https://img.shields.io/badge/licence-SAND--1.0-555?style=flat-square">
</p>

---

**Breaking Changes turns a year on Bluesky into release notes.** Type a handle. Claude finds the
questions you kept coming back to and what you shipped, GPT diffs your posts on each question oldest
first and Gemini rereads both posts of every claimed change before it reaches the page. Then Gemini
looks through the posts you liked between the two dates for the ones that point to your new view. All
three run through Netlify AI Gateway with no key in the code.

For **[@seldo.com](https://breaking-changes-2026.netlify.app/r/seldo.com)** the desk read **1,942 posts
and 1,953 likes and reposts in 19 seconds for 2.30 Netlify credits**: 10 questions diffed, 1 breaking
change (he used to say git was a superpower to master; by May 2026 Claude Code did all his git),
2 views held all year and 9 launches. Every line links to the post that proves it.

<p align="center">
  <a href="https://youtu.be/qtaa2BBBPGo"><img src="docs/assets/demo-video.jpg" alt="The Breaking Changes demo video on YouTube, 2:45: a release-notes card with a removed row, an added row and a diffstat" width="70%"></a><br>
  <a href="https://youtu.be/qtaa2BBBPGo"><b>Watch the 2:45 demo</b></a>: the desk writing @danabra.mov's release live on production, then the release it wrote.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.png">
    <img src="docs/assets/hero-light.png" alt="The Breaking Changes home page: the headline Your 2026, written as release notes, a handle box and a real breaking change from @seldo.com drawn as a diff" width="100%">
  </picture>
</p>

## Try it in 60 seconds

Open **[breaking-changes-2026.netlify.app](https://breaking-changes-2026.netlify.app)**. No account, no key.

| | Do this | You will see |
|---|---|---|
| 1 | Open **[@seldo.com](https://breaking-changes-2026.netlify.app/r/seldo.com)** | A finished release: a breaking change drawn as a diff, with the post he liked first |
| 2 | Click **Stable**, **Shipped** and **Read** | Views held all year, launches in date order, reading topics quarter by quarter |
| 3 | Open **Build** at the bottom | The log of the desk that wrote it: counts, the three models, seconds and credits |
| 4 | Type your own handle on the home page | The desk at work, step by step, then your release |
| 5 | Press **Share on Bluesky** | A draft post with your counts and your release link |

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant V as Visitor
    participant S as Netlify Functions
    participant P as Bluesky (public records)
    participant A as Netlify AI Gateway
    participant B as Netlify Blobs
    V->>S: write the release for a handle
    S->>B: a fresh release already? (served at once)
    S->>P: posts since July 2025, likes, reposts and follows of 2026, month by month
    S->>A: Claude lists the questions you kept coming back to and your launches
    S->>A: GPT diffs your posts on each question, oldest first
    S->>A: Gemini rereads both posts of every change and stable view
    S->>A: Gemini picks the liked posts from between the two dates that point to the new view
    S->>A: Claude writes the codename and the summary from the facts
    S->>B: the release, with its build log
    S-->>V: release notes, every line linked to its post
```

1. **Read.** Posts, likes, reposts and follows are public records in each account's own repository. The reader jumps straight to each month with a record key cursor, so a busy account is sampled evenly across the year (up to 180 posts and 160 likes a month). On production the records of @seldo.com's year came back in under 4 seconds.
2. **Find.** Claude reads every post that can carry a view and lists up to 12 specific questions you stated a view on more than once, with the posts and the words you used. It also lists what you shipped.
3. **Diff.** For each question the code gathers your posts that use its words, oldest first, with what each one replied to. GPT answers changed, stable or unclear and names the two posts.
4. **Check.** Gemini rereads both posts of every claimed change and every stable view and drops what it cannot confirm. Posts where you say it yourself ("I used to think", "changed my mind") go through the same check.
5. **Trace.** For each confirmed change Gemini reads the posts you liked or reposted between the two dates that share its words and picks at most two that argue for the new view.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/breaking.png" alt="A breaking change for @seldo.com: minus You need to intuitively understand git as a superpower, plus You should use AI tools like Claude Code to handle git operations, May 2026, beside a post from @richsnapp.com he liked on Feb 21, 2026"><p align="center"><sub><b>Breaking changes.</b> Then and now, with what you read before it.</sub></p></td>
    <td width="50%"><img src="docs/assets/building.png" alt="The desk writing @atproto.com's release live: six steps with Bluesky, Claude, GPT and Gemini, beside the build log"><p align="center"><sub><b>The desk at work.</b> Every step of a live build.</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/stable.png" alt="Six views @netlify.com held all year, such as You support open models and the broader open ecosystem, first said Sep 2025 and still said Aug 2026"><p align="center"><sub><b>Stable.</b> Views said months apart that never moved.</sub></p></td>
    <td width="50%"><img src="docs/assets/shipped.png" alt="Seven things @bsky.app shipped in 2026 in date order: cashtags, drafts, Bandcamp embeds, photo quality, group chats, profile links and the moderation inbox beta"><p align="center"><sub><b>Shipped.</b> Launches in date order, linked to the announcement.</sub></p></td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/read.png" alt="What @netlify.com read in 2026: six topics with quarterly bars, Netlify platform launches added in Q4, npm and npmx ecosystem deprecated after Q1, then the people and sites it read most" width="80%">
</p>

## Releases on the live site

Written on 11 December 2026 from live data. Every figure comes from the release's own `stats`.

| Account | Posts read | Likes and reposts read | Questions diffed | Breaking changes | Stable views | Shipped | Credits | Seconds | Codename |
|---|---|---|---|---|---|---|---|---|---|
| [`@seldo.com`](https://breaking-changes-2026.netlify.app/r/seldo.com) | 1,942 | 1,953 | 10 | 1 | 2 | 9 | 2.30 | 19 | Git Gone Agentic |
| [`@danabra.mov`](https://breaking-changes-2026.netlify.app/r/danabra.mov) | 1,898 | 1,806 | 11 | 3 | 3 | 10 | 2.93 | 23 | Lean Lux Idealist |
| [`@netlify.com`](https://breaking-changes-2026.netlify.app/r/netlify.com) | 960 | 117 | 12 | 0 | 6 | 10 | 2.18 | 17 | Prompt To Production |
| [`@bsky.app`](https://breaking-changes-2026.netlify.app/r/bsky.app) | 360 | 942 | 5 | 0 | 1 | 7 | 1.03 | 9 | Cashtag Cider Carousel |
| [`@atproto.com`](https://breaking-changes-2026.netlify.app/r/atproto.com) | 182 | 33 | 8 | 0 | 3 | 10 | 0.73 | 10 | Scope Spaces Jam |

A release costs **1.83 credits on average** across these five, about one cent of model usage at Netlify's
180 credits per dollar.

## What the desk refuses

| Rule | Why |
|---|---|
| A model answers with post ids and labels only. The code copies every quote | Nobody's words are invented. A model cannot put a view in a real person's mouth |
| An id must exist, be one the model was shown and come in date order | A long context invents ids. In the first design a single pass paired a seldo.com post about automating code review with a post about groceries. GPT rejected it. The desk now diffs one question at a time |
| A change needs two vendors: GPT says changed, Gemini confirms with 0.75 confidence or more | Most views do not change. A weak claim is dropped, never shown |
| A stable view needs two posts at least eight weeks apart and the same second check | "Held all year" means said again later, not said twice in a week |
| Politics, religion, health and identity never become a label or a card | The prompts leave them out and a filter in code drops any that slip through, at build time and on every read |
| Accounts that ask apps not to show them to signed-out people are refused | The `!no-unauthenticated` label holds before a single post is read |

## Who sees what

| Data | Kept | Shown to |
|---|---|---|
| Public posts, likes, reposts and follows | In memory while the desk runs | The models, through Netlify AI Gateway, which stores no prompts or outputs |
| The release: quotes, links, labels, counts, the build log | In Netlify Blobs | Anyone with the link |
| Your address | Only as a daily salted hash, for the caps | Nobody |

## Architecture

```mermaid
flowchart LR
  B[Browser app, Vite and TypeScript] -->|/api/release /api/featured| F[Netlify Functions]
  F -->|queues a build with the desk secret| BG[Background build function]
  BG --> P[(Bluesky: AppView, PLC and each account's repository)]
  BG --> GW[Netlify AI Gateway]
  GW --> C[Claude Haiku 5.5]
  GW --> O[GPT 6 Luna]
  GW --> GE[Gemini 3.1 Flash Lite]
  BG --> BL[(Netlify Blobs)]
  F --> BL
```

## Run it locally

```bash
git clone https://github.com/zkasuran/breaking-changes && cd breaking-changes
npm ci
netlify link                      # a Netlify project on a credit-based plan, deployed once to production
netlify env:set DESK_SECRET "$(openssl rand -hex 32)"
netlify dev                       # http://localhost:8889
```

Netlify AI Gateway injects the provider credentials only when your shell does not already define
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`, so unset them first. On a dual-stack network
start the dev server with `NODE_OPTIONS=--dns-result-order=ipv4first`, so gateway calls leave from the
address the gateway expects.

## API quickstart

```bash
curl -s "https://breaking-changes-2026.netlify.app/api/release?who=seldo.com"     # a release or the live build log
curl -s -X POST "https://breaking-changes-2026.netlify.app/api/release" \
  -H 'content-type: application/json' -d '{"who":"yourname.bsky.social"}'      # write one (202 while it builds)
curl -s "https://breaking-changes-2026.netlify.app/api/featured"                  # the home page cards
```

The full shapes are on the site's [Developers page](https://breaking-changes-2026.netlify.app/developers).

## Built to be attacked

See **[SECURITY.md](SECURITY.md)** for the threat model: one row per attack, the defence, the file and the test.

- **Strangers write the inputs.** A repository host from a DID document must be a public `https` name, so a crafted document cannot aim the reader inside a network.
- **Models never write quotes.** Ids are checked against what each model was shown. Every claim needs a second vendor.
- **Every stored release is validated on every read**, on the server and in the browser, down to each link and avatar host.
- **Credits cannot be burned by visitors.** Caps per address, per account and per day, daily and monthly model ceilings, a week of caching and Netlify rate limits.
- **No keys anywhere.** Bluesky is read without an account and the models are reached through AI Gateway.

```bash
./verify.sh    # types, 34 tests, build, CSP, secret scan and audit; prints ALL GREEN
E2E_BASE=https://breaking-changes-2026.netlify.app ./verify.sh    # adds the 33 browser checks against the live site
```

## What is real and what is simulated

| Real | Simulated |
|---|---|
| Every release is read from Bluesky's live public records and written by live models through Netlify AI Gateway | Nothing in the product |
| The quotes are the posts themselves, copied by the code and linked to bsky.app | |
| The screenshots above are captures of the live site ([`scripts/readme-shots.mjs`](scripts/readme-shots.mjs)). The build view is a live build of `@atproto.com` ([`scripts/primitive-shot.mjs`](scripts/primitive-shot.mjs)) | |
| The demo video is cut from captures of the live site on 11 December 2026. [`scripts/video-shots.mjs`](scripts/video-shots.mjs) followed the `@danabra.mov` build on production and saved the release parts | |

## Repository

```
shared/                  handles, limits, text rules, release shape and its validation: used by the server and the browser
netlify/functions/       the release and featured endpoints and the background build
netlify/functions/_lib/  the desk (desk.ts), AI Gateway clients (ai.ts), the Bluesky reader (bluesky.ts), Blobs storage
src/                     the browser app: router, pages, design system
tests/                   unit, property and attack tests with a fake Bluesky and scripted models
scripts/                 browser checks, screenshots, the social card and the AI Gateway figure
verify.sh                the release gate
```

## Roadmap

- [x] Release notes for any public Bluesky account, with no sign-in
- [x] A three-vendor desk on Netlify AI Gateway: find, diff, check, trace, write
- [x] Breaking changes with the posts read before them, stable views, launches and reading topics
- [x] A live build log on the page and in every release
- [ ] A share card image per release
- [ ] Hacker News and blog feeds as extra sources
- [ ] A side by side diff of two releases, last year against this year

## Licence

Source-Available No-Derivatives Licence 1.0: [`LicenseRef-zkasuran-SAND-1.0`](LICENSE). Third-party
packages keep their own licences ([NOTICE](NOTICE)). Quotes stay their authors' and link to their posts.
