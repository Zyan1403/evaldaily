// Single source of truth for site-wide settings. Imported by web and api.
// Renaming the site or switching domains should only require edits here.
export const site = {
  name: "evaldaily",
  // The header shows the name in two colours: the board's light and dark squares.
  wordmark: ["eval", "daily"],
  // How the name is written in the share text.
  shareName: "EvalDaily",
  url: "https://evaldaily.com",
  launchDate: "2026-12-01", // puzzle #1
  scoring: {
    scale: 20,
    emoji: { green: 90, yellow: 70, orange: 45, red: 15 },
    // A guess on the other side of 0.0 scores at most 🟧 when the answer is at least this far from 0.
    wrongSideMinCp: 30,
  },
  bar: { minP: 0.005, maxP: 0.995, typedMaxPawns: 99.9 },
  averages: { minCount: 5 },
} as const;

export type SiteConfig = typeof site;
