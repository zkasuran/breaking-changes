// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Small text helpers shared by the desk and the tests.

export function words(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/** House style for anything a model writes: no em or en dashes. */
export function tidy(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  const t = s
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s*[\u2014\u2013]\s*/g, ", ")
    .replace(/,\s+(and|or)\s/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const STOP = new Set(
  "a an the and or but if then than so of to in on at by for from with without about into over under up down out is are was were be been being am do does did have has had i you he she it we they me my your our their this that these those there here what which who whom how why when where not no yes just very really can could would should will shall may might must also too more most less least much many some any all each every other such own same only one two new now get got like".split(
    " ",
  ),
);

/** Lowercase word stems for keyword matching. Keeps product names like "next.js" whole. */
export function terms(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9][a-z0-9.+#-]*[a-z0-9+#]|[a-z0-9]/g) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w));
}

/** How strongly a text matches a list of keywords or short phrases (whole phrases count double). */
export function matchScore(text: string, keywords: readonly string[]): number {
  const lower = ` ${text.toLowerCase()} `;
  const have = new Set(terms(text));
  let score = 0;
  for (const k of keywords) {
    const kw = k.toLowerCase().trim();
    if (!kw) continue;
    if (kw.includes(" ")) {
      if (lower.includes(kw)) score += 2;
      else {
        const parts = terms(kw);
        if (parts.length && parts.every((p) => have.has(p))) score += 1;
      }
    } else {
      const t = terms(kw)[0];
      if (t && have.has(t)) score += 1;
    }
  }
  return score;
}

export function quarterOf(iso: string): 0 | 1 | 2 | 3 {
  const m = Number(iso.slice(5, 7));
  return m <= 3 ? 0 : m <= 6 ? 1 : m <= 9 ? 2 : 3;
}

/** Rough token count for budget checks. Measured on Claude Haiku 5.5: 72,576 tokens for 241,000 characters of posts. */
export function tokensOf(s: string): number {
  return Math.ceil(s.length / 3.3);
}

/**
 * A second line of defence behind the prompts: labels and views that touch politics, religion,
 * health or identity never reach the page, even when a model let one through.
 */
export const SENSITIVE =
  /(politic|partisan|election|\bvot(e|es|ing)\b|immigra|deport|trump|biden|harris|obama|democrat|republican|\bgop\b|maga|congress|senate|parliament|government|abortion|\bguns?\b|israel|gaza|palestin|ukrain|russia|\b(war|warfare)\b|genocide|protest|police|religio|church|mosque|\bgod\b|faith|health|covid|vaccin|\bmedic|disease|sexual|lgbt|\btrans\b|gender|racis|\brace\b)/i;
