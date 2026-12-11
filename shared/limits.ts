// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Every ceiling on untrusted input and on spend lives here, in one place.

export const LIMITS = {
  /** Longest handle input we accept (a handle, an @handle, a profile URL or a DID). */
  INPUT_MAX: 300,
  /** The year the release notes cover. */
  YEAR: 2026,
  /** Earliest own post read, so a view stated late last year can still change this year. */
  POSTS_FROM: "2025-07-01T00:00:00.000Z",
  /**
   * Records read per calendar month. Busy accounts are sampled evenly across the months (the
   * newest records of each month), so January weighs as much as December.
   */
  POSTS_PER_MONTH: 180,
  /** Own posts per month before the year starts, read only as the "before" side of a change. */
  POSTS_PER_MONTH_BEFORE: 60,
  LIKES_PER_MONTH: 160,
  REPOSTS_PER_MONTH: 40,
  FOLLOWS_MAX: 800,
  /** Own posts shorter than this many words carry no view worth diffing. */
  VIEW_WORDS_MIN: 7,
  /** Characters of one post sent to a model. */
  POST_CHARS_MAX: 600,
  /** Rough token budget for the question finder's input (Claude Haiku 5.5 bills 5x above 100k). */
  FINDER_TOKENS_MAX: 50000,
  /** Questions the person kept coming back to, each diffed on its own. */
  QUESTIONS_MAX: 12,
  /** Own posts read for one question, oldest first. */
  QUESTION_POSTS_MAX: 36,
  /** Changes the checker reads, from the diffs and from posts that say "I changed my mind". */
  CANDIDATES_MAX: 14,
  /** Breaking changes and stable views printed in one release. */
  CHANGES_MAX: 8,
  STABLE_MAX: 8,
  /** Days between the first and the last post of a view held all year. */
  STABLE_GAP_DAYS: 56,
  SHIPPED_MAX: 10,
  /** Liked posts the influence judge reads for one change. */
  INFLUENCE_POOL: 30,
  /** Liked posts the topic sorter reads, spread evenly over the year. */
  TOPIC_SAMPLE: 300,
  TOPICS_MAX: 8,
  /** Bluesky requests in flight at once. */
  FETCH_CONCURRENCY: 6,
  FETCH_TIMEOUT_MS: 12000,
  AI_TIMEOUT_MS: 90000,
  /** Model output we are willing to parse. */
  AI_TEXT_MAX: 80000,
  /** New releases per UTC day for everyone together, and per visitor address. */
  BUILDS_PER_DAY: 40,
  BUILDS_PER_IP_PER_DAY: 4,
  /** Build attempts per account per UTC day, so a failing account cannot loop. */
  ATTEMPTS_PER_ACCOUNT_PER_DAY: 2,
  /** A release younger than this is served from the cache instead of being written again. */
  RELEASE_FRESH_MS: 7 * 24 * 3600 * 1000,
  /** Credits the app may spend on models per UTC day, and per calendar month, before new releases wait. */
  CREDITS_PER_DAY: 40,
  CREDITS_PER_MONTH: 300,
  BODY_MAX_BYTES: 2048,
  /** A build that has not finished after this is treated as failed. */
  JOB_STALE_MS: 12 * 60 * 1000,
} as const;
