// SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
// Releases shown on the home page. They are ordinary releases, built the same way as anyone's.

export const FEATURED = ["seldo.com", "danabra.mov", "netlify.com"] as const;

/** The demo video on YouTube, linked from the home page, the how page and the footer. */
export const DEMO_VIDEO: { url: string; length: string } | null = { url: "https://youtu.be/qtaa2BBBPGo", length: "2:45" };
