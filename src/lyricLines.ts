export type LyricLine = { startMs: number; endMs: number; words: string[] };

const MAX_LINE_MS = 8_000;

export function wordsOf(text: string): string[] {
  return text.normalize("NFKC").toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/['’`]/g, "")
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** Parses LRC text. Blank timestamps mark where singing stops, so they end the previous line. */
export function parseSyncedLyrics(lrc: string, durationMs: number): LyricLine[] {
  const offset = Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0);
  const stamps: { startMs: number; words: string[] }[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const times = [...row.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)];
    if (!times.length) continue;
    const words = wordsOf(row.replace(/\[[^\]]*\]/g, "").replace(/<[^>]*>/g, ""));
    for (const time of times) {
      stamps.push({ startMs: Math.max(0, Math.round((Number(time[1]) * 60 + Number(time[2])) * 1000) - offset), words });
    }
  }
  stamps.sort((a, b) => a.startMs - b.startMs);
  return stamps
    .map((stamp, index) => ({ ...stamp, endMs: Math.min(stamps[index + 1]?.startMs ?? durationMs, stamp.startMs + MAX_LINE_MS, durationMs) }))
    .filter((line) => line.words.length > 0 && line.endMs > line.startMs);
}
