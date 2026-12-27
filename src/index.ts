import { findSections, type ScoredSection, type TimeWindow } from "./detector.js";
import { parseSyncedLyrics } from "./lyricLines.js";
import { stanzaBreaks } from "./sectionFeatures.js";

export type { ScoredSection, TimeWindow };

export type HighlightInput = {
  /** Time-stamped lyrics in LRC format. Pass several versions of the same recording and they vote. */
  lrc: string | string[];
  /** The song's title. Where it is sung is one of the strongest clues. */
  title: string;
  durationMs: number;
  /** The same lyrics without times, with a blank line between sections. Optional, but gives cleaner edges. */
  plainLyrics?: string | string[];
};

export type Highlight = TimeWindow & {
  /** Higher is better, from below 0 to about 1. Useful for comparing sections; not a probability. */
  score: number;
  /** The next best sections that do not overlap the pick or each other, best first. */
  alternatives: ScoredSection[];
};

const AGREE_MS = 3_000;
const DISAGREEMENT_COST = 0.6;
const MAX_VERSIONS = 7;

/** Volunteers time lyrics by hand, so every version scores each section and the average counts. */
function vote(versions: ScoredSection[][]): ScoredSection[] {
  return versions.flatMap((own) => own.map(({ window, score }) => {
    const votes = versions.map((other) => other === own ? score : other.reduce((best, section) => {
      const apart = Math.max(Math.abs(section.window.startMs - window.startMs), Math.abs(section.window.endMs - window.endMs));
      return apart <= AGREE_MS ? Math.max(best, section.score * (1 - DISAGREEMENT_COST * apart / AGREE_MS)) : best;
    }, 0));
    return { window, score: votes.reduce((sum, value) => sum + value, 0) / votes.length };
  }));
}

const list = (value: string | string[] | undefined): string[] => value === undefined ? [] : Array.isArray(value) ? value : [value];

/** Finds the best part of a song. Null means nothing repeats and the title is never sung, so any answer would be a guess. */
export function findHighlight({ lrc, title, durationMs, plainLyrics }: HighlightInput): Highlight | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new RangeError("durationMs must be a positive number");
  const plain = list(plainLyrics);
  const versions = [...new Set(list(lrc))].slice(0, MAX_VERSIONS).flatMap((text) => {
    const lines = parseSyncedLyrics(text, durationMs);
    const found = findSections(lines, durationMs, title, stanzaBreaks(lines, plain));
    return found ? [found.all] : [];
  });
  if (!versions.length) return null;

  // Array sorting is stable, so equal scores keep the earlier section first.
  const ranked = vote(versions).sort((a, b) => b.score - a.score);
  const [best, ...rest] = ranked;
  const alternatives: ScoredSection[] = [];
  for (const section of rest) {
    if (alternatives.length === 3) break;
    const clear = [best, ...alternatives].every(({ window }) => section.window.endMs <= window.startMs || section.window.startMs >= window.endMs);
    if (clear) alternatives.push(section);
  }
  return { ...best.window, score: best.score, alternatives };
}
