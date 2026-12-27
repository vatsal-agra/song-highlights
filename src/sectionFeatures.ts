import { wordsOf, type LyricLine } from "./lyricLines.js";
import { soundsOf } from "./soundAlike.js";

export const MIN_SECTION_MS = 12_000;
export const MAX_SECTION_MS = 45_000;

export function similar(a: string[], b: string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size) >= 0.7;
}

function containsPhrase(words: string[], phrase: string[]): boolean {
  return phrase.length > 0 && ` ${words.join(" ")} `.includes(` ${phrase.join(" ")} `);
}

/**
 * People who write lyrics down leave a blank line between sections. For each
 * line, this is the share of transcriptions with a break just before it, or
 * null where none could be matched. One extra entry covers the end of the song.
 */
export function stanzaBreaks(lines: LyricLine[], transcriptions: string[]): (number | null)[] {
  const breaks = new Array<number>(lines.length + 1).fill(0);
  const seen = new Array<number>(lines.length + 1).fill(0);
  const sounds = lines.map((line) => soundsOf(line.words));
  for (const text of new Set(transcriptions)) {
    const rows: { words: string[]; sounds: string[]; first: boolean }[] = [];
    let blank = true;
    let stanzas = 0;
    for (const row of text.split(/\r?\n/)) {
      const words = wordsOf(row);
      if (!words.length) { blank = true; continue; }
      if (blank) stanzas += 1;
      rows.push({ words, sounds: soundsOf(words), first: blank });
      blank = false;
    }
    if (stanzas < 3 || stanzas > rows.length * 0.6) continue;
    let at = 0;
    for (let index = 0; index < lines.length && at < rows.length; index += 1) {
      const found = rows.slice(at, at + 6).findIndex((row) => similar(row.words, lines[index].words) || similar(row.sounds, sounds[index]));
      if (found < 0) continue;
      at += found;
      seen[index] += 1;
      // A break on a skipped row still separates this line from the last one.
      if (rows.slice(at - found, at + 1).some((row) => row.first)) breaks[index] += 1;
      at += 1;
    }
  }
  return breaks.map((count, index) => index === 0 || index === lines.length ? 1 : seen[index] ? count / seen[index] : null);
}

export const FEATURES = [
  "breakBefore", "breakAfter", "breakInside", "breaksInside", "returnsMean", "returnsMin", "returnsFirst", "returnsLast", "returnsPrevious", "returnsNext",
  "edgeStart", "edgeEnd", "blockReturns", "blockShare", "titleShare", "titleFirst", "titleLast", "titlePrevious", "titleNext", "titleOfAll", "titleSung",
  "seconds", "lines", "gapBefore", "gapAfter", "sungShare", "position", "startSecond", "firstTime", "pace", "paceChange", "stanzaSeconds", "earlierCopies", "breaksKnown",
  "beforeReturns", "afterReturns", "beforeSeconds", "afterSeconds", "beforeTitled", "afterTitled", "beforeSame", "afterSame", "copyLeadSame", "repeatedInside",
] as const;

export type SectionCandidate = { from: number; to: number; features: number[] };

/** Describes every stretch of whole lines that could be the hook. */
export function describeSections(lines: LyricLine[], durationMs: number, title: string, breaks: (number | null)[]): SectionCandidate[] {
  const count = lines.length;
  const titleWords = wordsOf(title);
  const matches = lines.map((line) => lines.flatMap((other, index) => similar(line.words, other.words) ? [index] : []));
  const returns = matches.map((indexes) => indexes.filter((index, at) => at > 0 && index - indexes[at - 1] > 3).length);
  const mostReturns = Math.max(1, ...returns);
  const strength = returns.map((value) => value / mostReturns);
  const singsTitle = (rows: string[][], phrase: string[]) => rows.map((row, index) => Number(containsPhrase(row, phrase)
    || (index + 1 < count && !containsPhrase(rows[index + 1], phrase) && containsPhrase([...row, ...rows[index + 1]], phrase))));
  let titled = singsTitle(lines.map((line) => line.words), titleWords);
  // A title in another script or spelling: compare by sound, if it is long enough to be distinctive.
  const titleSounds = soundsOf(titleWords);
  if (!titled.includes(1) && titleSounds.join("").length >= 3) titled = singsTitle(lines.map((line) => soundsOf(line.words)), titleSounds);
  const allTitled = titled.reduce((sum, value) => sum + value, 0);
  const known = breaks.some((value, index) => index > 0 && index < count && value !== null) ? 1 : 0;
  const breakAt = (index: number) => breaks[index] ?? 0;
  const edge = (index: number, step: -1 | 1) => {
    const neighbour = lines[index + step];
    if (!neighbour) return 1;
    const others = matches[index].filter((other) => other !== index);
    if (!others.length) return 0;
    return others.filter((other) => !lines[other + step] || !similar(lines[other + step].words, neighbour.words)).length / others.length;
  };
  const starts = lines.map((_, index) => edge(index, -1));
  const ends = lines.map((_, index) => edge(index, 1));
  const pace = (from: number, to: number) => {
    let words = 0;
    let ms = 0;
    for (let index = Math.max(0, from); index <= Math.min(count - 1, to); index += 1) { words += lines[index].words.length; ms += lines[index].endMs - lines[index].startMs; }
    return ms ? (words / ms) * 1000 : 0;
  };
  const overall = pace(0, count - 1) || 1;
  const stanzaStart = lines.map((_, index) => { let at = index; while (at > 0 && breakAt(at) < 0.5) at -= 1; return at; });

  /** The stretch between this edge and the next likely one, as [return strength, seconds, sings title]. */
  const beside = (index: number, step: -1 | 1): [number, number, number, number, number] => {
    if (index < 0 || index >= count) return [0, 0, 0, index, index];
    let end = index;
    while (end + step >= 0 && end + step < count && Math.abs(end - index) < 11 && breakAt(step > 0 ? end + 1 : end) < 0.5) end += step;
    const low = Math.min(index, end); const high = Math.max(index, end);
    let sum = 0; let title = 0;
    for (let at = low; at <= high; at += 1) { sum += strength[at]; title = Math.max(title, titled[at]); }
    return [sum / (high - low + 1), (lines[high].endMs - lines[low].startMs) / 1000, title, low, high];
  };
  const before = lines.map((_, index) => beside(index - 1, -1));
  const after = lines.map((_, index) => beside(index + 1, 1));
  // How much of one stretch is also sung in another: a doubled chorus, or a second half.
  const shared = (low: number, high: number, from: number, to: number) => {
    if (low < 0 || high >= count) return 0;
    let hits = 0;
    for (let at = low; at <= high; at += 1) if (matches[at].some((other) => other >= from && other <= to)) hits += 1;
    return hits / (high - low + 1);
  };

  const result: SectionCandidate[] = [];
  for (let from = 0; from < count; from += 1) {
    for (let to = from; to < count; to += 1) {
      const ms = lines[to].endMs - lines[from].startMs;
      if (ms > MAX_SECTION_MS) break;
      if (ms < MIN_SECTION_MS) continue;
      const size = to - from + 1;
      let returnSum = 0; let returnMin = 1; let titleSum = 0; let sung = 0; let inside = 0; let insideMost = 0;
      for (let index = from; index <= to; index += 1) {
        returnSum += strength[index];
        returnMin = Math.min(returnMin, strength[index]);
        titleSum += titled[index];
        sung += lines[index].endMs - lines[index].startMs;
        if (index > from) { inside += breakAt(index); insideMost = Math.max(insideMost, breakAt(index)); }
      }
      // Where else does this whole block come back, from its first line to its last?
      const copies = matches[from].filter((other) => other !== from && matches[to].some((last) => Math.abs(last - other - (to - from)) <= 1));
      result.push({ from, to, features: [
        breakAt(from), breakAt(to + 1), insideMost, inside, returnSum / size, returnMin, strength[from], strength[to], from ? strength[from - 1] : 0, to + 1 < count ? strength[to + 1] : 0,
        starts[from], ends[to], Math.min(copies.length, 6), copies.length / mostReturns, titleSum / size, titled[from], titled[to], from ? titled[from - 1] : 0, to + 1 < count ? titled[to + 1] : 0,
        allTitled ? titleSum / allTitled : 0, Math.min(allTitled, 20), ms / 1000, size,
        from ? Math.max(0, lines[from].startMs - lines[from - 1].endMs) / 1000 : 10, to + 1 < count ? Math.max(0, lines[to + 1].startMs - lines[to].endMs) / 1000 : 10,
        sung / ms, lines[from].startMs / durationMs, lines[from].startMs / 1000, Number(matches[from][0] === from), pace(from, to) / overall,
        (pace(from, to) - pace(from - 4, from - 1)) / overall, (lines[from].startMs - lines[stanzaStart[from]].startMs) / 1000, copies.filter((other) => other < from).length, known,
        before[from][0], after[to][0], before[from][1], after[to][1], before[from][2], after[to][2],
        shared(before[from][3], before[from][4], from, to), shared(after[to][3], after[to][4], from, to),
        copies.length && from ? copies.filter((other) => other > 0 && similar(lines[other - 1].words, lines[from - 1].words)).length / copies.length : 0,
        new Set(Array.from({ length: size }, (_, at) => matches[from + at][0])).size / size,
      ] });
    }
  }
  return result;
}
