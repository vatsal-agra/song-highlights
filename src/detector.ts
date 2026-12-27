import type { LyricLine } from "./lyricLines.js";
import { describeSections } from "./sectionFeatures.js";
import model from "./sectionModel.json" with { type: "json" };

export type TimeWindow = { startMs: number; endMs: number };

export type ScoredSection = { window: TimeWindow; score: number };

const LEAD_IN_MS = 700;
const DROP_MS = 16_000;
/** Closing choruses are full of ad-libs; when scores are close, the earlier one cuts cleaner. */
const LATE_PENALTY = 0.2;
/** A song that has barely started is rarely at its best part. */
const OPENING_PENALTY = 0.15;
const OPENING_MS = 12_000;

const trees = model.trees as number[][][];

/** Predicted quality from 0 to about 1, learned from human section labels (see README). */
export function sectionQuality(features: number[]): number {
  let total = model.base;
  for (const tree of trees) {
    let node = tree[0];
    while (node.length > 1) node = tree[features[node[0]] <= node[1] ? node[2] : node[3]];
    total += node[0];
  }
  return total;
}

/** Every stretch of lines that could be the hook, scored, plus the overall pick. */
export function findSections(lines: LyricLine[], durationMs: number, title: string, breaks: (number | null)[] = []): { best: ScoredSection; all: ScoredSection[] } | null {
  if (lines.length < 4) return null;
  const candidates = describeSections(lines, durationMs, title, breaks);
  const repeats = candidates.some(({ features }) => features[4] > 0 || features[14] > 0);
  if (!repeats) return null;

  const vocalMs = lines.reduce((sum, line) => sum + line.endMs - line.startMs, 0);
  const byStart = new Map<number, ScoredSection>();
  for (const { from, to, features } of candidates) {
    const score = sectionQuality(features) - LATE_PENALTY * (lines[from].startMs / durationMs) - (lines[from].startMs < OPENING_MS ? OPENING_PENALTY : 0);
    if (score <= (byStart.get(from)?.score ?? -Infinity)) continue;
    const startMs = Math.max(lines[from - 1]?.startMs ?? 0, lines[from].startMs - LEAD_IN_MS, 0);
    let endMs = lines[to].endMs;
    // In mostly instrumental songs the vocal hook is the build-up: keep the drop after it.
    const silenceMs = (lines[to + 1]?.startMs ?? durationMs) - endMs;
    if (vocalMs < durationMs * 0.45 && silenceMs >= 8_000) endMs += Math.min(DROP_MS, silenceMs);
    byStart.set(from, { window: { startMs, endMs: Math.min(endMs, durationMs) }, score });
  }
  const all = [...byStart.values()];
  return { best: all.reduce((a, b) => b.score > a.score ? b : a), all };
}
