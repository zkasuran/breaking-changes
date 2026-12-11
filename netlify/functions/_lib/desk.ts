// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// The release desk. Three model vendors through Netlify AI Gateway, each with its own job:
//   Claude reads every post for the questions the person kept coming back to and for what they
//   shipped, sorts what they read into topics, and writes the header.
//   GPT reads the posts on one question at a time, oldest first, and says whether the view changed.
//   Gemini checks each change against both posts in full, with what they replied to, and looks
//   for the posts read before the change that point to the new view.
// Models only ever return post ids and short labels. Every quote on the page is copied from the
// data by this code, so a model cannot put words in anyone's mouth.

import { LIMITS } from "../../../shared/limits.ts";
import { matchScore, quarterOf, SENSITIVE, tidy, tokensOf, words } from "../../../shared/text.ts";

export { SENSITIVE };
import type { Change, ChangeKind, Influence, OwnPost, Quote, ReadPost, Release, Shipped, Stable, Topic, Trend, Year } from "../../../shared/year.ts";
import { type Ask, Meter, parseJsonObject } from "./ai.ts";
import { addContext, addCounts, type Fetch, pool } from "./bluesky.ts";

export const MODELS = {
  finder: ["claude-haiku-5-5", "claude-haiku-4-5"],
  differ: ["gpt-6-luna", "gpt-5.4-nano", "gpt-5.4-mini"],
  checker: ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash-lite"],
  writer: ["claude-haiku-5-5", "claude-haiku-4-5"],
} as const;

export const SELF_REPORT =
  /\b(i was wrong|i used to (think|believe|say|be)|changed my mind|change my mind|came around|coming around|i take (it|that) back|i stand corrected|i now think|i no longer (think|believe)|turns out i was|i was too (harsh|quick|optimistic|pessimistic|skeptical)|i've (been )?(updated|revised|changed)|my (view|opinion|mind) (has )?changed|i retract|i was skeptical)\b/i;
const OPINION =
  /\b(i think|i believe|imo|imho|honestly|i'm convinced|hot take|unpopular opinion|i don't think|should|shouldn't|never|always|overrated|underrated|the problem with|the best|the worst|i love|i hate|is dead|is the future|bad idea|good idea)\b/i;

export interface Question {
  question: string;
  keywords: string[];
  posts: string[];
}

export interface ShipCandidate {
  post: string;
  title: string;
}

export interface Candidate {
  before: string | null;
  after: string;
  kind: ChangeKind;
  topic: string;
  then: string;
  now: string;
  keywords: string[];
}

function form(p: OwnPost): string {
  return p.parentUri ? "reply" : p.quoteUri ? "quote" : "post";
}

function lineText(p: OwnPost, max: number = LIMITS.POST_CHARS_MAX): string {
  const link = p.link?.title ? ` [link: ${p.link.title}]` : p.link ? ` [link: ${p.link.domain}]` : "";
  return `${p.text.slice(0, max)}${link}`.replace(/\|/g, "/");
}

/** The own posts the finder reads: posts that can carry a view, within the token budget. */
export function finderPosts(posts: OwnPost[]): OwnPost[] {
  const usable = posts.filter((p) => words(p.text) >= LIMITS.VIEW_WORDS_MIN || SELF_REPORT.test(p.text) || (p.link && words(p.text) >= 2));
  const cost = (p: OwnPost) => tokensOf(`${p.id} | 2026-01-01 | reply | ${lineText(p)}\n`);
  let total = usable.reduce((s, p) => s + cost(p), 0);
  if (total <= LIMITS.FINDER_TOKENS_MAX) return usable;
  // Over budget: drop the posts least likely to state a view, keeping the order of the rest.
  const score = (p: OwnPost) => Math.min(words(p.text), 50) + (SELF_REPORT.test(p.text) ? 40 : 0) + (OPINION.test(p.text) ? 12 : 0) + (p.link ? 6 : 0);
  const ranked = [...usable].sort((a, b) => score(a) - score(b));
  const drop = new Set<string>();
  for (const p of ranked) {
    if (total <= LIMITS.FINDER_TOKENS_MAX) break;
    drop.add(p.id);
    total -= cost(p);
  }
  return usable.filter((p) => !drop.has(p.id));
}

export const FINDER_SYSTEM =
  "You read one person's public posts and list the questions they kept coming back to and what they shipped. Answer with one JSON object and nothing else.";

export function finderPrompt(handle: string, posts: OwnPost[]): string {
  const lines = posts.map((p) => `${p.id} | ${p.at.slice(0, 10)} | ${form(p)} | ${lineText(p)}`).join("\n");
  return `These are public Bluesky posts by @${handle}, oldest first, from ${posts[0]?.at.slice(0, 7) ?? ""} to ${posts.at(-1)?.at.slice(0, 7) ?? ""}.
Each line: id | date | form | text. Form is "post", "reply" (answers someone; their post is not shown) or "quote" (comments on a quoted post; it is not shown).

${lines}

Task 1, questions. List up to ${LIMITS.QUESTIONS_MAX} specific questions on which this person states their own view in at least two posts, ideally months apart. A question is specific ("Are AI coding agents good enough for real work?", "Is remote work better for juniors?"), never a broad area ("technology"). For each, give 8 to 14 lowercase keywords or short phrases that their posts on it use, and the ids of up to 8 posts where they state their view on it.
Leave out partisan politics, elections, religion, health, sexuality and personal relationships.

Task 2, shipped. List posts where this person, or a team they say they belong to, announces something they made and released in ${LIMITS.YEAR}: a product, feature, release, project, article, talk, video, paper or book. Not things other people made. At most ${LIMITS.SHIPPED_MAX}, the most notable first.

Answer with only this JSON:
{"questions":[{"question":"...","keywords":["..."],"posts":["p12","p140"]}],"shipped":[{"post":"p88","title":"3 to 8 words naming what they shipped"}]}`;
}

/** The objects in a model's array, skipping anything else it put there. */
function objects(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];
}

function strings(v: unknown, max: number, len: number): string[] {
  return Array.isArray(v)
    ? v
        .filter((k): k is string => typeof k === "string")
        .map((k) => tidy(k, len))
        .filter(Boolean)
        .slice(0, max)
    : [];
}

/** Keeps well-formed finder output. Post ids that do not exist, or that do not share a keyword with their question, are dropped. */
export function readFinder(raw: Record<string, unknown> | null, byId: Map<string, OwnPost>): { questions: Question[]; ships: ShipCandidate[] } {
  const yearStart = `${LIMITS.YEAR}-01-01`;
  const questions: Question[] = [];
  for (const x of objects(raw?.questions)) {
    const question = tidy(x.question, 120);
    const keywords = strings(x.keywords, 16, 40).map((k) => k.toLowerCase());
    if (!question || keywords.length < 2 || SENSITIVE.test(question)) continue;
    const posts = strings(x.posts, 12, 12).filter((id) => {
      const p = byId.get(id);
      return p !== undefined && matchScore(`${p.text} ${p.link?.title ?? ""}`, keywords) >= 1;
    });
    questions.push({ question, keywords, posts });
    if (questions.length >= LIMITS.QUESTIONS_MAX) break;
  }
  const ships: ShipCandidate[] = [];
  for (const x of objects(raw?.shipped)) {
    const post = typeof x.post === "string" ? byId.get(x.post) : undefined;
    const title = tidy(x.title, 70);
    if (!post || !title || post.at < yearStart || ships.some((o) => o.post === post.id)) continue;
    ships.push({ post: post.id, title });
    if (ships.length >= LIMITS.SHIPPED_MAX) break;
  }
  return { questions, ships };
}

/** The posts one question is diffed on: the finder's picks plus the best keyword matches, oldest first. */
export function postsForQuestion(q: Question, posts: OwnPost[], byId: Map<string, OwnPost>): OwnPost[] {
  const picked = new Set(q.posts);
  const scored = posts
    .filter((p) => !picked.has(p.id))
    .map((p) => ({ p, s: matchScore(`${p.text} ${p.link?.title ?? ""}`, q.keywords) }))
    .filter((x) => x.s >= 2 && words(x.p.text) >= 5)
    .sort((a, b) => b.s - a.s)
    .slice(0, Math.max(0, LIMITS.QUESTION_POSTS_MAX - picked.size))
    .map((x) => x.p);
  return [...q.posts.map((id) => byId.get(id) as OwnPost), ...scored].sort((a, b) => (a.at < b.at ? -1 : 1));
}

function contextLine(p: OwnPost): string {
  if (p.parent) return ` (replying to @${p.parent.author}: "${p.parent.text.slice(0, 200)}")`;
  if (p.quote) return ` (quoting @${p.quote.author}: "${p.quote.text.slice(0, 200)}")`;
  return "";
}

export const DIFFER_SYSTEM =
  "You read one person's posts on one question, oldest first, and say whether their own view changed. Be careful: most views do not change. Answer with one JSON object and nothing else.";

export function diffPrompt(handle: string, q: Question, posts: OwnPost[]): string {
  const lines = posts.map((p) => `${p.id} | ${p.at.slice(0, 10)} | ${lineText(p, 400)}${contextLine(p)}`).join("\n");
  return `Question: ${q.question}

Posts by @${handle} that may touch it, oldest first. Each line: id | date | text, with what it replied to or quoted in brackets.
${lines}

Read them in order. Only posts that state @${handle}'s own view on this exact question count; ignore the rest.
- "changed": a later post (dated ${LIMITS.YEAR}) holds a different view from an earlier one. Give both ids. A new detail, a different product or a joke is not a change.
- "stable": they state the same view in posts at least eight weeks apart. Give the earliest and the latest of those posts.
- "unclear": anything else.

Answer with only JSON:
{"verdict":"changed" or "stable" or "unclear","before":"p12 or null","after":"p40 or null","kind":"reversed" or "softened" or "hardened" or null,"then":"their earlier view, at most 14 words, starting 'You '","now":"their later view (or their view, when stable), at most 14 words, starting 'You '","topic":"the question in 3 to 6 words","confidence":0.0 to 1.0}`;
}

export const CHECKER_SYSTEM =
  "You check one claimed change of view in a person's public posts. Be strict: many claims you get are wrong. Answer with one JSON object and nothing else.";

export function checkerPrompt(handle: string, c: Candidate, byId: Map<string, OwnPost>): string {
  const after = byId.get(c.after) as OwnPost;
  const before = c.before ? byId.get(c.before) : undefined;
  const block = (label: string, p: OwnPost) =>
    `${label}, ${p.at.slice(0, 10)}:\n${p.parent ? `(replying to @${p.parent.author}: "${p.parent.text}")\n` : p.quote ? `(quoting @${p.quote.author}: "${p.quote.text}")\n` : p.parentUri ? "(a reply; the post it answers could not be read)\n" : ""}"${lineText(p)}"`;
  if (!before) {
    return `Person: @${handle}

${block("POST", after)}

Decide: does this post say that @${handle}'s own view changed, on something specific? If so, what was the old view and what is the new one? A post that only reports someone else's change, asks a question or jokes is not a change.

Answer with only JSON:
{"verdict":"change" or "no","reason":"at most 20 words","kind":"self-reported","topic":"3 to 6 words naming the question","then":"the old view, at most 14 words, starting 'You '","now":"the new view, at most 14 words, starting 'You '","confidence":0.0 to 1.0}`;
  }
  return `Person: @${handle}
Claimed question: ${c.topic}
Claimed change: "${c.then}" became "${c.now}"

${block("EARLIER POST", before)}

${block("LATER POST", after)}

Decide:
1. Does each post state @${handle}'s own view (not a quote of someone else, not a question, not a joke)?
2. Are both about the same specific question?
3. Does the later post hold a different view from the earlier one? A different product, a different situation or a new detail on the same view is not a change.

Answer with only JSON:
{"verdict":"change" or "no","reason":"at most 20 words","kind":"reversed" or "softened" or "hardened","topic":"3 to 6 words naming the question","then":"the earlier view, at most 14 words, starting 'You '","now":"the later view, at most 14 words, starting 'You '","confidence":0.0 to 1.0}`;
}

function quoteOf(p: OwnPost): Quote {
  const q: Quote = { url: p.url, at: p.at, text: p.text || p.link?.title || "" };
  if (p.parent) q.context = `Replying to @${p.parent.author}: ${p.parent.text}`;
  else if (p.quote) q.context = `Quoting @${p.quote.author}: ${p.quote.text}`;
  return q;
}

function confidenceOf(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Reads a diff answer into a change candidate or a stable view. Ids must be among the posts the differ saw. */
export function readDiff(raw: Record<string, unknown> | null, q: Question, seen: OwnPost[]): { candidate?: Candidate; stable?: Stable } {
  if (!raw) return {};
  const byId = new Map(seen.map((p) => [p.id, p]));
  const before = typeof raw.before === "string" ? byId.get(raw.before) : undefined;
  const after = typeof raw.after === "string" ? byId.get(raw.after) : undefined;
  const topic = tidy(raw.topic, 60) || tidy(q.question, 60);
  const then = tidy(raw.then, 110);
  const now = tidy(raw.now, 110);
  const conf = confidenceOf(raw.confidence);
  if (raw.verdict === "changed" && before && after && before.at < after.at && after.at >= `${LIMITS.YEAR}-01-01` && then && now && conf >= 0.6) {
    const kind = ["reversed", "softened", "hardened"].includes(String(raw.kind)) ? (raw.kind as ChangeKind) : "reversed";
    return { candidate: { before: before.id, after: after.id, kind, topic, then, now, keywords: q.keywords } };
  }
  if (raw.verdict === "stable" && before && after && now && conf >= 0.7) {
    const gap = Date.parse(after.at) - Date.parse(before.at);
    if (gap >= LIMITS.STABLE_GAP_DAYS * 86400_000) return { stable: { topic, view: now, first: quoteOf(before), last: quoteOf(after) } };
  }
  return {};
}

/** Turns a checker answer into a change, or null when the checker did not confirm it. */
export function readChecker(raw: Record<string, unknown> | null, c: Candidate, byId: Map<string, OwnPost>): Change | null {
  if (!raw || raw.verdict !== "change" || confidenceOf(raw.confidence) < 0.75) return null;
  const after = byId.get(c.after);
  if (!after) return null;
  const before = c.before ? byId.get(c.before) : undefined;
  const then = tidy(raw.then, 110) || c.then;
  const now = tidy(raw.now, 110) || c.now;
  if (!then || !now) return null;
  const kind: ChangeKind = before ? (["reversed", "softened", "hardened"].includes(String(raw.kind)) ? (raw.kind as ChangeKind) : c.kind) : "self-reported";
  return { topic: tidy(raw.topic, 60) || c.topic, kind, before: before ? quoteOf(before) : null, after: quoteOf(after), then, now, influences: [] };
}

export function stablePrompt(handle: string, s: Stable): string {
  const block = (label: string, q: Quote) => `${label}, ${q.at.slice(0, 10)}:\n${q.context ? `(${q.context.slice(0, 240)})\n` : ""}"${q.text}"`;
  return `Person: @${handle}
Claimed view held all year, on "${s.topic}": ${s.view}

${block("EARLIER POST", s.first)}

${block("LATER POST", s.last)}

Decide: do both posts state @${handle}'s own view on this question, and is it the same view in both? A quote of someone else, a question or a joke does not count.

Answer with only JSON:
{"verdict":"same" or "no","reason":"at most 20 words","view":"the view, at most 14 words, starting 'You '","confidence":0.0 to 1.0}`;
}

export function readStable(raw: Record<string, unknown> | null, s: Stable): Stable | null {
  if (!raw || raw.verdict !== "same" || confidenceOf(raw.confidence) < 0.75) return null;
  return { ...s, view: tidy(raw.view, 110) || s.view };
}

function sampleRead(read: ReadPost[], n: number): ReadPost[] {
  if (read.length <= n) return read;
  const step = read.length / n;
  const out: ReadPost[] = [];
  for (let i = 0; i < n; i++) out.push(read[Math.floor(i * step)] as ReadPost);
  return out;
}

function readLine(r: ReadPost, withDate: boolean): string {
  const link = r.link?.title ? ` [link: ${r.link.title}]` : "";
  const when = withDate ? r.at.slice(0, 10) : `Q${quarterOf(r.at) + 1}`;
  return `${r.id} | ${when} | @${r.author.handle} | ${`${r.text.slice(0, 240)}${link}`.replace(/\|/g, "/")}`;
}

export function topicsPrompt(handle: string, sample: ReadPost[]): string {
  return `Posts that @${handle} liked or reposted in ${LIMITS.YEAR}, spread evenly over the year. Each line: id | quarter | author | text.

${sample.map((r) => readLine(r, false)).join("\n")}

Step 1. Name the 5 to ${LIMITS.TOPICS_MAX} topics that cover most of these posts. Labels are specific and plain, 1 to 4 words ("AI coding agents", "Discworld", "dog photos", "Formula 1"), never vague ("technology", "daily life", "media", "humor"). No topic about partisan politics, elections, religion, health, sexuality or personal relationships.
Step 2. Give every post id above the number of its topic (1 for the first topic), or 0 when it fits none of them.

Answer with only JSON:
{"topics":["label one","label two"],"posts":{"r12":1,"r40":0}}`;
}

/** Topic shares from the sorted sample. The sample is even over the year, so shares stand for the whole year. */
export function readTopics(raw: Record<string, unknown> | null, sample: ReadPost[]): Topic[] {
  const labels = strings(raw?.topics, LIMITS.TOPICS_MAX, 40);
  const map = raw?.posts && typeof raw.posts === "object" && !Array.isArray(raw.posts) ? (raw.posts as Record<string, unknown>) : {};
  const perQuarter: [number, number, number, number] = [0, 0, 0, 0];
  for (const r of sample) perQuarter[quarterOf(r.at)] += 1;
  const members: ReadPost[][] = labels.map(() => []);
  for (const r of sample) {
    const n = Number(map[r.id]);
    if (Number.isInteger(n) && n >= 1 && n <= labels.length) members[n - 1]?.push(r);
  }
  const topics: Topic[] = [];
  labels.forEach((label, i) => {
    const m = members[i] ?? [];
    if (!label || m.length < 3 || SENSITIVE.test(label) || /^(technology|tech|daily life|life|media|news|misc|other|general|entertainment|culture|humor|humour)$/i.test(label))
      return;
    const q: [number, number, number, number] = [0, 0, 0, 0];
    for (const r of m) q[quarterOf(r.at)] += 1;
    const quarters = q.map((n, k) => (perQuarter[k] ? n / perQuarter[k] : 0)) as [number, number, number, number];
    const h1 = (quarters[0] + quarters[1]) / 2;
    const h2 = (quarters[2] + quarters[3]) / 2;
    const trend: Trend = h2 >= 0.04 && h2 >= 2 * h1 ? "added" : h1 >= 0.04 && h1 >= 2 * h2 ? "deprecated" : "steady";
    const examples = m
      .filter((r) => r.text.length >= 40)
      .slice(0, 3)
      .map((r) => ({ url: r.url, author: r.author.handle, text: r.text.slice(0, 220) }));
    topics.push({ label, quarters, trend, share: m.length / sample.length, examples });
  });
  return topics.sort((a, b) => b.share - a.share);
}

/** Read posts inside a change's window that share its words, best match first. */
export function influencePool(change: Change, keywords: string[], read: ReadPost[]): ReadPost[] {
  const end = change.after.at;
  const start = change.before?.at ?? new Date(Date.parse(end) - 120 * 86400_000).toISOString();
  const kw = [
    ...keywords,
    ...change.topic
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3),
  ];
  return read
    .filter((r) => r.at >= start && r.at < end)
    .map((r) => ({ r, s: matchScore(`${r.text} ${r.link?.title ?? ""}`, kw) }))
    .filter((x) => x.s >= 1)
    .sort((a, b) => b.s - a.s || (a.r.at < b.r.at ? 1 : -1))
    .slice(0, LIMITS.INFLUENCE_POOL)
    .map((x) => x.r);
}

export function influencePrompt(handle: string, change: Change, poolPosts: ReadPost[]): string {
  return `@${handle} changed their view on: ${change.topic}
Then${change.before ? ` (${change.before.at.slice(0, 10)})` : ""}: ${change.then}
Now (${change.after.at.slice(0, 10)}): ${change.now}

Posts they liked or reposted before the later post. Each line: id | date liked | author | text.
${poolPosts.map((r) => readLine(r, true)).join("\n")}

Which of these posts argue for the newer view, or show the experience behind it? Pick at most 2, and only clear ones. None is a fine answer.

Answer with only JSON:
{"picks":[{"id":"r12","why":"at most 14 words on how this post points to the newer view"}]}`;
}

export function readInfluences(raw: Record<string, unknown> | null, poolPosts: ReadPost[]): Influence[] {
  const byId = new Map(poolPosts.map((r) => [r.id, r]));
  const out: Influence[] = [];
  for (const x of objects(raw?.picks)) {
    const r = typeof x.id === "string" ? byId.get(x.id) : undefined;
    const why = tidy(x.why, 100);
    if (!r || !why || out.some((o) => o.url === r.url)) continue;
    out.push({ url: r.url, at: r.at, kind: r.kind, author: { handle: r.author.handle, name: r.author.name }, text: r.text || r.link?.title || "", why });
    if (out.length >= 2) break;
  }
  return out;
}

export function writerPrompt(year: Year, changes: Change[], stable: Stable[], shipped: Shipped[], topics: Topic[], deps: { handle: string }[]): string {
  const facts = {
    handle: year.handle,
    name: year.name,
    viewsTheyChanged: changes.map((c) => ({ question: c.topic, then: c.then, now: c.now })),
    viewsTheyHeldAllYear: stable.map((s) => ({ question: s.topic, view: s.view })),
    thingsTheyShipped: shipped.map((s) => s.title),
    whatTheyReadMost: topics.map((t) => ({ topic: t.label, trend: t.trend })),
    peopleTheyReadMost: deps.slice(0, 3).map((d) => `@${d.handle}`),
  };
  return `Write the header of @${year.handle}'s ${LIMITS.YEAR} release notes, from these facts only:
${JSON.stringify(facts)}

Answer with only JSON:
{"codename":"a playful release codename of 2 or 3 words drawn from the facts","summary":"two sentences, at most 45 words, in the second person, warm and specific, using only the facts"}
Use no numbers. Use no dashes.`;
}

export type Stage = "finding" | "diffing" | "checking" | "tracing" | "writing";

export interface DeskDeps {
  ask: Ask;
  fetch?: Fetch;
  now?: Date;
  onStage?: (stage: Stage, detail: string) => Promise<void> | void;
}

/** Writes the release notes for one year. Each model step degrades to "nothing found", never to invented content. */
export async function buildRelease(year: Year, deps: DeskDeps): Promise<Release> {
  const started = Date.now();
  const meter = new Meter();
  const stage = deps.onStage ?? (() => undefined);
  const f = deps.fetch ?? fetch;
  const byId = new Map(year.posts.map((p) => [p.id, p]));
  const yearIso = `${LIMITS.YEAR}-01-01`;

  const readable = finderPosts(year.posts);
  const sample = sampleRead(year.read, LIMITS.TOPIC_SAMPLE);
  await stage("finding", `Claude reads ${readable.length} of your posts for the questions you kept coming back to`);

  const finderJob = (async () => {
    if (readable.length < 4) return { questions: [] as Question[], ships: [] as ShipCandidate[] };
    const r = meter.add(await deps.ask("anthropic", MODELS.finder, FINDER_SYSTEM, finderPrompt(year.handle, readable), 4000));
    return readFinder(parseJsonObject(r.text), byId);
  })().catch(() => ({ questions: [] as Question[], ships: [] as ShipCandidate[] }));
  const topicsJob = (async () => {
    if (sample.length < 12) return [] as Topic[];
    const r = meter.add(
      await deps.ask(
        "anthropic",
        MODELS.finder,
        "You sort the posts one person read this year into topics. Answer with one JSON object and nothing else.",
        topicsPrompt(year.handle, sample),
        4000,
      ),
    );
    return readTopics(parseJsonObject(r.text), sample);
  })().catch(() => [] as Topic[]);

  const found = await finderJob;
  await stage("diffing", `GPT diffs your view on ${found.questions.length} ${found.questions.length === 1 ? "question" : "questions"}, one at a time`);

  const perQuestion = found.questions.map((q) => ({ q, posts: postsForQuestion(q, year.posts, byId) })).filter((x) => x.posts.length >= 2);
  const selfReports = year.posts.filter((p) => p.at >= yearIso && SELF_REPORT.test(p.text)).slice(-6);
  await addContext([...perQuestion.flatMap((x) => x.posts), ...selfReports], f).catch(() => undefined);

  const diffs = await pool(perQuestion, 4, async (x) => {
    try {
      const r = meter.add(await deps.ask("openai", MODELS.differ, DIFFER_SYSTEM, diffPrompt(year.handle, x.q, x.posts), 500));
      return readDiff(parseJsonObject(r.text), x.q, x.posts);
    } catch {
      return {};
    }
  });
  const candidates: Candidate[] = [];
  for (const d of diffs) if (d.candidate && !candidates.some((c) => c.after === d.candidate?.after)) candidates.push(d.candidate);
  for (const p of selfReports) {
    if (!candidates.some((c) => c.after === p.id)) candidates.push({ before: null, after: p.id, kind: "self-reported", topic: "", then: "", now: "", keywords: [] });
  }
  const stableFound: Stable[] = [];
  for (const d of diffs) {
    const s = d.stable;
    if (!s) continue;
    // Two questions answered by the same pair of posts are one view.
    if (stableFound.some((o) => [o.first.url, o.last.url].some((u) => u === s.first.url || u === s.last.url))) continue;
    stableFound.push(s);
  }

  await stage(
    "checking",
    `Gemini checks ${candidates.length} possible ${candidates.length === 1 ? "change" : "changes"} and ${stableFound.length} ${stableFound.length === 1 ? "view" : "views"} held all year, against the posts in full`,
  );
  const checked = await pool(candidates.slice(0, LIMITS.CANDIDATES_MAX), 4, async (c) => {
    try {
      const r = meter.add(await deps.ask("gemini", MODELS.checker, CHECKER_SYSTEM, checkerPrompt(year.handle, c, byId), 400));
      const change = readChecker(parseJsonObject(r.text), c, byId);
      return change ? { change, keywords: c.keywords.length ? c.keywords : change.topic.toLowerCase().split(/\s+/) } : null;
    } catch {
      return null;
    }
  });
  const confirmed = checked
    .filter((x): x is NonNullable<typeof x> => x !== null && !SENSITIVE.test(`${x.change.topic} ${x.change.then} ${x.change.now}`))
    .slice(0, LIMITS.CHANGES_MAX);
  const stableChecked = await pool(stableFound.slice(0, LIMITS.STABLE_MAX + 2), 4, async (st) => {
    try {
      const r = meter.add(await deps.ask("gemini", MODELS.checker, CHECKER_SYSTEM, stablePrompt(year.handle, st), 300));
      return readStable(parseJsonObject(r.text), st);
    } catch {
      return null;
    }
  });
  const changedUrls = new Set(confirmed.flatMap((c) => [c.change.before?.url, c.change.after.url]));
  const stable = stableChecked
    .filter((s): s is Stable => s !== null && !SENSITIVE.test(`${s.topic} ${s.view}`) && !changedUrls.has(s.first.url) && !changedUrls.has(s.last.url))
    .sort((a, b) => (a.first.at < b.first.at ? -1 : 1))
    .slice(0, LIMITS.STABLE_MAX);

  if (confirmed.length) {
    await stage("tracing", `Gemini looks through what you read before ${confirmed.length === 1 ? "that change" : `those ${confirmed.length} changes`}`);
    await pool(confirmed, 4, async (x) => {
      const poolPosts = influencePool(x.change, x.keywords, year.read);
      if (poolPosts.length === 0) return;
      try {
        const r = meter.add(
          await deps.ask(
            "gemini",
            MODELS.checker,
            "You find the posts that point to a change of view. Answer with one JSON object.",
            influencePrompt(year.handle, x.change, poolPosts),
            600,
          ),
        );
        x.change.influences = readInfluences(parseJsonObject(r.text), poolPosts);
      } catch {
        // No influences is an honest answer.
      }
    });
  }

  const topics = await topicsJob;
  const shipPosts = found.ships.map((s) => byId.get(s.post) as OwnPost);
  await addCounts(shipPosts, f).catch(() => undefined);
  const shipped: Shipped[] = found.ships
    .map((s) => {
      const p = byId.get(s.post) as OwnPost;
      return { title: s.title, at: p.at, url: p.url, text: p.text || p.link?.title || "", likes: p.likes };
    })
    .sort((a, b) => (a.at < b.at ? -1 : 1));

  const authorCount = new Map<string, { handle: string; name: string; count: number }>();
  const domainCount = new Map<string, number>();
  for (const r of year.read) {
    const a = authorCount.get(r.author.did) ?? { handle: r.author.handle, name: r.author.name, count: 0 };
    a.count++;
    authorCount.set(r.author.did, a);
    if (r.link && !/(^|\.)(bsky\.app|bsky\.social|tenor\.com|klipy\.com|giphy\.com)$/.test(r.link.domain))
      domainCount.set(r.link.domain, (domainCount.get(r.link.domain) ?? 0) + 1);
  }
  const dependencies = [...authorCount.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  const links = [...domainCount.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .filter((l) => l.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  const contributors = year.follows
    .map((fo) => {
      const who = authorCount.get(fo.did);
      const reads = year.read.filter((r) => r.author.did === fo.did && r.at >= fo.at).length;
      return who ? { handle: who.handle, name: who.name, followedAt: fo.at, reads } : null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null && c.reads > 0)
    .sort((a, b) => b.reads - a.reads)
    .slice(0, 6);

  const changes = confirmed.map((c) => c.change).sort((a, b) => (a.after.at < b.after.at ? -1 : 1));
  await stage("writing", "Claude writes the release header");
  let codename = "";
  let summary = "";
  try {
    const r = meter.add(
      await deps.ask(
        "anthropic",
        MODELS.writer,
        "You write the header of a person's year-in-review release notes from facts you are given. Answer with one JSON object and nothing else.",
        writerPrompt(year, changes, stable, shipped, topics, dependencies),
        400,
      ),
    );
    const w = parseJsonObject(r.text);
    codename = tidy(w?.codename, 40);
    summary = tidy(w?.summary, 320);
  } catch {
    // The header falls back to a plain line below.
  }
  const now = deps.now ?? new Date();
  return {
    version: `v${LIMITS.YEAR}.${String(now.getUTCMonth() + 1).padStart(2, "0")}`,
    codename: codename || (changes.length ? "Second Thoughts" : "Stable Release"),
    summary: summary || "Your year on Bluesky, read from your own posts and the posts you liked and reposted.",
    handle: year.handle,
    did: year.did,
    name: year.name,
    avatar: year.avatar,
    changes,
    stable,
    shipped,
    topics,
    dependencies,
    contributors,
    links,
    stats: {
      posts: year.counts.posts,
      postsThisYear: year.counts.postsThisYear,
      likes: year.counts.likes,
      reposts: year.counts.reposts,
      follows: year.counts.follows,
      questions: found.questions.length,
      candidates: candidates.length,
      confirmed: changes.length,
      rejected: Math.min(candidates.length, LIMITS.CANDIDATES_MAX) - confirmed.length,
      credits: Math.round(meter.credits * 100) / 100,
      ms: Date.now() - started + year.ms,
      models: [...meter.models],
    },
    log: [],
    builtAt: now.toISOString(),
  };
}
