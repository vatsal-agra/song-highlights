import { describe, expect, it } from "vitest";
import { findHighlight } from "../src/index.js";
import { parseSyncedLyrics } from "../src/lyricLines.js";
import { stanzaBreaks } from "../src/sectionFeatures.js";
import { soundsOf } from "../src/soundAlike.js";

const verse = (n: number) => ["alpha", "bravo", "delta", "echo"].map((word) => `${word}${n} walking${n} along${n}`);
const chorus = ["golden night tonight", "everybody sing it loud", "never going home again", "hands up in the crowd"];
/** One line every 5 seconds: verse 10-30s, chorus 30-50s, verse 50-70s, chorus 70-90s. */
const song = [...verse(1), ...chorus, ...verse(2), ...chorus];
const time = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const lrc = (rows: string[], shift = 0) => rows.map((row, index) => `[${time(10 + index * 5 + shift)}.00] ${row}`).join("\n");
const split = (rows: string[]) => rows.map((row, index) => index % 4 === 0 ? `\n${row}` : row).join("\n");
const input = { lrc: lrc(song), title: "Golden Night", durationMs: 120_000 };

describe("findHighlight", () => {
  it("picks the first full chorus, not a verse or the closing repeat", () => {
    expect(findHighlight({ ...input, plainLyrics: split(song) })).toMatchObject({ startMs: 29_300, endMs: 50_000 });
  });
  it("offers alternatives that do not overlap the pick or each other", () => {
    const part = findHighlight({ ...input, plainLyrics: split(song) })!;
    const windows = [part, ...part.alternatives.map(({ window }) => window)].sort((a, b) => a.startMs - b.startMs);
    expect(windows.length).toBeGreaterThan(1);
    for (let index = 1; index < windows.length; index += 1) expect(windows[index].startMs).toBeGreaterThanOrEqual(windows[index - 1].endMs);
    for (const { score } of part.alternatives) expect(score).toBeLessThanOrEqual(part.score);
  });
  it("lets several versions outvote a badly timed one", () => {
    const part = findHighlight({ ...input, lrc: [lrc(song, 20), lrc(song), lrc(song, 1)] });
    // Either real chorus will do; the copy timed 20 seconds late must not win.
    expect([29_300, 69_300]).toContain(part?.startMs);
  });
  it("returns null rather than guessing", () => {
    expect(findHighlight({ ...input, lrc: lrc([...verse(1), ...verse(2), ...verse(3)]), title: "Other" })).toBeNull();
    expect(findHighlight({ ...input, lrc: "" })).toBeNull();
    expect(findHighlight({ ...input, lrc: "words with no times" })).toBeNull();
  });
  it("rejects a missing duration", () => {
    expect(() => findHighlight({ ...input, durationMs: NaN })).toThrow(RangeError);
  });
});

describe("reading lyrics", () => {
  it("reads repeated timestamps, offsets and non-Latin words", () => {
    const lines = parseSyncedLyrics("[offset:500]\n[00:10.00][00:20.00] ਤੇਰਾ ਨੀ ਮੈਂ\n[00:24.00]", 60_000);
    expect(lines.map((line) => [line.startMs, line.endMs])).toEqual([[9_500, 17_500], [19_500, 23_500]]);
    expect(lines[0].words).toHaveLength(3);
  });
  it("reads section breaks by majority, even when a version misses a line", () => {
    const lines = parseSyncedLyrics(lrc(song), 120_000);
    const missingLine = song.map((row, index) => index % 4 === 0 ? `\n${row}` : row).filter((_, index) => index !== 5).join("\n");
    expect(stanzaBreaks(lines, [split(song), missingLine, song.join("\n")]).slice(0, 9)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(stanzaBreaks(lines, [song.join("\n")])[4]).toBeNull();
  });
});

describe("matching across scripts", () => {
  const sounds = (text: string) => soundsOf(text.split(" ")).join(" ");
  const hindiVerse = (n: number) => [`पहली बात ${n}क`, `दूसरी रात ${n}ख`, `तीसरा साथ ${n}ग`, `चौथा हाथ ${n}घ`];
  const hook = ["घुँघरू बोले आज", "नाचे सारी रात", "घुँघरू बोले आज", "दिल की सुनो बात"];
  it("hears Hindi, Punjabi and Latin spellings as the same words", () => {
    expect(sounds("घुँघरू टूट गए")).toBe(sounds("ghungroo toot gaye"));
    expect(sounds("ਲਵਰ")).toBe(sounds("lover"));
    expect(sounds("दिल")).not.toBe(sounds("raat"));
  });
  it("finds the hook when the title is in Latin letters and the lyrics are not", () => {
    const rows = [...hindiVerse(1), ...hook, ...hindiVerse(2), ...hook, ...hindiVerse(3)];
    const part = findHighlight({ lrc: lrc(rows), title: "Ghungroo", durationMs: 115_000, plainLyrics: split(rows) });
    expect([29_300, 69_300]).toContain(part?.startMs);
  });
});
