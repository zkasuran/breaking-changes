// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// The year as read from Bluesky, and the release notes written from it. Shared by the functions
// and the browser, so both sides agree on every field.

export interface Person {
  did: string;
  handle: string;
  name: string;
}

export interface LinkCard {
  url: string;
  title: string;
  domain: string;
}

/** Something the person posted themselves. `id` is the short label the models see ("p12"). */
export interface OwnPost {
  id: string;
  uri: string;
  url: string;
  at: string;
  text: string;
  /** Filled in only for the posts shown as shipped. */
  likes: number;
  reposts: number;
  /** Set when the post replies to or quotes another post; the text is read later, only when needed. */
  parentUri?: string;
  quoteUri?: string;
  /** The post it replies to, for context. */
  parent?: { author: string; text: string };
  /** The post it quotes, for context. */
  quote?: { author: string; text: string };
  link?: LinkCard;
}

/** Something the person read and liked or reposted. `at` is when they liked it, not when it was posted. */
export interface ReadPost {
  id: string;
  uri: string;
  url: string;
  kind: "like" | "repost";
  at: string;
  postedAt: string;
  author: Person;
  text: string;
  link?: LinkCard;
}

export interface Follow {
  did: string;
  at: string;
}

export interface Year {
  did: string;
  handle: string;
  name: string;
  avatar: string | null;
  posts: OwnPost[];
  read: ReadPost[];
  follows: Follow[];
  counts: {
    /** Own posts read, from POSTS_FROM on. */
    posts: number;
    postsThisYear: number;
    likes: number;
    reposts: number;
    follows: number;
    /** Liked or reposted posts that could not be read any more (deleted or hidden). */
    unreadable: number;
    /** True when a monthly ceiling sampled at least one month. */
    capped: boolean;
  };
  fetchedAt: string;
  ms: number;
}

/** A quoted post. The text is copied from the data, never from a model. */
export interface Quote {
  url: string;
  at: string;
  text: string;
  context?: string;
}

export interface Influence {
  url: string;
  at: string;
  kind: "like" | "repost";
  author: { handle: string; name: string };
  text: string;
  why: string;
}

export type ChangeKind = "reversed" | "softened" | "hardened" | "self-reported";

export interface Change {
  topic: string;
  kind: ChangeKind;
  /** Missing when the person said in one post that they changed their mind. */
  before: Quote | null;
  after: Quote;
  then: string;
  now: string;
  influences: Influence[];
}

export interface Shipped {
  title: string;
  at: string;
  url: string;
  text: string;
  likes: number;
}

/** A view held all year: said at least twice, months apart, with no change between. */
export interface Stable {
  topic: string;
  view: string;
  first: Quote;
  last: Quote;
}

export type Trend = "added" | "deprecated" | "steady";

export interface Topic {
  label: string;
  /** Share of each quarter's reading that was on this topic, 0 to 1. */
  quarters: [number, number, number, number];
  trend: Trend;
  /** Share of the whole year's reading, 0 to 1. */
  share: number;
  examples: { url: string; author: string; text: string }[];
}

export interface Release {
  version: string;
  codename: string;
  summary: string;
  handle: string;
  did: string;
  name: string;
  avatar: string | null;
  changes: Change[];
  stable: Stable[];
  shipped: Shipped[];
  topics: Topic[];
  /** The people whose posts were liked or reposted most. */
  dependencies: { handle: string; name: string; count: number }[];
  /** People followed this year, ranked by how often they were read after the follow. */
  contributors: { handle: string; name: string; followedAt: string; reads: number }[];
  links: { domain: string; count: number }[];
  stats: {
    posts: number;
    postsThisYear: number;
    likes: number;
    reposts: number;
    follows: number;
    /** Questions the person kept coming back to, and what the diffs and the checker made of them. */
    questions: number;
    candidates: number;
    confirmed: number;
    rejected: number;
    credits: number;
    ms: number;
    models: string[];
  };
  /** The build log as the visitor saw it, kept with the release. */
  log: LogLine[];
  builtAt: string;
}

export interface LogLine {
  /** Milliseconds since the build started. */
  ms: number;
  text: string;
}

export type JobState = "queued" | "reading" | "finding" | "diffing" | "checking" | "tracing" | "writing" | "done" | "failed";

export interface Job {
  state: JobState;
  handle: string;
  did: string;
  log: LogLine[];
  startedAt: string;
  updatedAt: string;
  error?: { code: string; message: string };
}
