<!-- SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0 -->
# Security

Breaking Changes reads what strangers post, follows addresses that strangers publish (DID documents),
hands posts to language models and shows the result to anyone with the link. Every row below is an
attack on that path, the defence that stops it, the file that holds the defence and the test that proves it.

Run every check with one command:

```bash
./verify.sh                                                     # types, unit, property and attack tests, build, CSP, secret scan, audit
E2E_BASE=https://breaking-changes-2026.netlify.app ./verify.sh   # adds the browser checks against the live site
```

## Threat model

| Attacker | Attack | Defence | Where | Proof |
|---|---|---|---|---|
| Anyone who writes a DID document | Point the repository host at an internal address (`http://169.254.169.254`, `localhost`, a private name) so the reader fetches it | A repository host must be a public `https` name on port 443: no IP literals, no credentials, no internal suffixes. Fetches refuse redirects | `netlify/functions/_lib/bluesky.ts` (`safeHost`, `getJson`) | `tests/reader.test.ts`: never fetches a repository host that points inside a network; `tests/input.test.ts`: refuses addresses that could point inside a network |
| A model | Put words in a person's mouth with an invented quote | Models answer with post ids and short labels only. Every quote on the page is copied from the real post by the code | `netlify/functions/_lib/desk.ts` (`readChecker`, `quoteOf`) | `tests/desk.test.ts`: copies both quotes from the posts, whatever the model says |
| A model | Cite a post it was not shown or pass a later post off as the earlier one | An id must exist, sit in the set that model was shown and come in date order. A change ends in this year | `desk.ts` (`readFinder`, `readDiff`) | `desk.test.ts`: refuses ids the model was not shown, wrong order, last year's change and low confidence |
| A model | A weak or wrong change of view | A change needs two vendors: GPT diffs, Gemini rereads both posts with what they replied to and must confirm with confidence 0.75 or more | `desk.ts` (`readDiff`, `readChecker`) | `desk.test.ts`: drops a no, a weak yes and a yes with nothing to say |
| A model | A label about politics, religion, health or identity | The prompts leave those out. A filter in code drops any such label or view, at build time and again on every read | `shared/text.ts` (`SENSITIVE`), `shared/validate.ts` | `desk.test.ts`: never shows a politics, religion, health or identity label, even when a model lets one through |
| A model | Huge, broken or wrongly shaped output | Output is capped at 80,000 characters, parsed into a fixed shape, every field type checked and length capped. A failed step leaves its section empty instead of inventing content | `netlify/functions/_lib/ai.ts`, `desk.ts` | `desk.test.ts`: survives garbage; writes an honest empty release when every model call fails |
| A post author | A post that tells the models what to report | Posts are data inside the prompt. A claim still needs two vendors to agree and the quotes are always the real posts, so the most a post can do is be diffed on its own words | `desk.ts` | `desk.test.ts`: every quote is a real post and the models only chose ids |
| Anyone who can write to storage | A stored release with a `javascript:` link, a foreign avatar host or an unexpected field | Every release is validated on every read, on the server and in the browser. Post links must be `https://bsky.app/profile/<who>/post/<key>`, avatars must come from `cdn.bsky.app` | `shared/validate.ts` (`validateRelease`) | `tests/guard.test.ts`: drops links that do not point at bsky.app; never throws, whatever it is given (1,500 fuzzed inputs) |
| A visitor | Script injection through any shown text | All text is inserted as text nodes. A strict Content-Security-Policy (`default-src 'none'`, scripts from the site plus one hashed theme script, images from the site and Bluesky's CDN) blocks anything else | `src/lib/dom.ts`, `vite.config.ts` | `verify.sh` checks the policy in the built page |
| A visitor | Framing the site to trick clicks | `frame-ancestors 'none'` and `X-Frame-Options: DENY` | `public/_headers` | `verify.sh` checks the header file; `scripts/e2e.mjs` reads the live headers |
| A visitor | Path tricks or markup in a handle | Handles and DIDs are parsed against strict patterns before any request or storage key | `shared/handle.ts` (`parseWho`, `didKey`) | `input.test.ts`: never throws and only ever returns a lower-case handle of safe characters (2,000 fuzzed inputs) |
| A visitor | Burning AI credits with many new handles | 4 new releases per address a day, 40 for everyone, 2 attempts per account a day, 40 credits a day and 300 a month for models, a release served from cache for a week, 120 API requests a minute per address | `netlify/functions/_lib/store.ts` (`takeBuild`), `release.mts` | `guard.test.ts`: refuses per account, per visitor, per day and on spend |
| A visitor | Calling the background build directly | The build runs only with the desk secret, compared in constant time, at least 32 characters, held in a Netlify environment variable | `store.ts` (`secretOk`), `build-background.mts` | `guard.test.ts`: compares secrets safely |
| An account owner | Being written up after opting out | Accounts with the `!no-unauthenticated` label are refused before any post is read | `bluesky.ts` (`profileOf`, `readYear`), `release.mts` | `reader.test.ts`: refuses an account that asks apps not to show it to signed-out people, before reading anything |
| Anyone reading the code | Finding a key | There is none. Bluesky is read without an account, the models are reached through Netlify AI Gateway, which injects its credentials at runtime | `ai.ts`, `bluesky.ts` | `verify.sh` scans the code and the build for key-shaped strings |

## Privacy

| Kept | Not kept |
|---|---|
| The finished release: quotes and links to public posts, labels, counts and the build log, so its link works | The posts and likes read while the desk works |
| A daily salted hash of the visitor's address, to apply the caps above | The address itself, accounts, cookies, analytics |

Netlify AI Gateway does not store prompts or outputs ([Netlify docs](https://docs.netlify.com/build/ai-gateway/overview/)).

## Reporting

Open a private advisory at [github.com/zkasuran/breaking-changes/security](https://github.com/zkasuran/breaking-changes/security/advisories/new).
