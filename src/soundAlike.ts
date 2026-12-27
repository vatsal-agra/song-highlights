/**
 * The same Hindi or Punjabi line turns up as "घुँघरू टूट गए", "ghungroo toot gaye"
 * or "ghungru tut gae". This reduces a word to how it roughly sounds, so different
 * scripts and spellings can be compared.
 */

// Indian scripts sit in parallel Unicode blocks of 128, so one table covers all of them.
const CONSONANTS: Record<number, string> = {
  0x15: "k", 0x16: "k", 0x17: "g", 0x18: "g", 0x19: "n", 0x1a: "ch", 0x1b: "ch", 0x1c: "j", 0x1d: "j", 0x1e: "n",
  0x1f: "t", 0x20: "t", 0x21: "d", 0x22: "d", 0x23: "n", 0x24: "t", 0x25: "t", 0x26: "d", 0x27: "d", 0x28: "n", 0x29: "n",
  0x2a: "p", 0x2b: "f", 0x2c: "b", 0x2d: "b", 0x2e: "m", 0x2f: "y", 0x30: "r", 0x31: "r", 0x32: "l", 0x33: "l", 0x34: "l", 0x35: "v",
  0x36: "s", 0x37: "s", 0x38: "s", 0x39: "h", 0x58: "k", 0x59: "k", 0x5a: "g", 0x5b: "j", 0x5c: "r", 0x5d: "r", 0x5e: "f", 0x5f: "y",
};
const INDIC = /[\u0900-\u0d7f]/;
const NUKTA = 0x3c;
const NASAL = new Set([0x01, 0x02, 0x70]);

export const isIndic = (text: string): boolean => INDIC.test(text);

function fromIndic(word: string): string {
  let out = "";
  let nasal = false;
  for (const letter of word.normalize("NFD")) {
    const code = letter.codePointAt(0)!;
    if (code < 0x0900 || code > 0x0d7f) { out += letter; continue; }
    const at = (code - 0x0900) % 0x80;
    // "सिंह" is said and spelled "Singh".
    if (at === 0x39 && nasal) out += "g";
    else if (CONSONANTS[at]) out += CONSONANTS[at];
    else if (NASAL.has(at)) out += "n";
    else if (at === NUKTA) out = out.replace(/d$/, "r");
    else if (at >= 0x05 && at <= 0x14) out += "a";
    nasal = NASAL.has(at);
  }
  return out;
}

const cache = new Map<string, string>();

export function soundOf(word: string): string {
  const known = cache.get(word);
  if (known !== undefined) return known;
  const letters = (isIndic(word) ? fromIndic(word) : word.normalize("NFD").replace(/\p{M}/gu, ""))
    .replace(/x/g, "ks").replace(/ph/g, "f").replace(/ch+/g, "C").replace(/c(?=[eiy])/g, "s").replace(/ck|c|q/g, "k").replace(/C/g, "c")
    .replace(/z/g, "j").replace(/w/g, "v")
    .replace(/(?<=[^aeiou])h/g, "");
  // Vowels and y are spelled too freely to compare, and so is a nasal ending.
  const bones = letters.replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1").replace(/m(?=[pb])/g, "n");
  const sound = (bones.length > 1 ? bones.replace(/n$/, "") : bones) || "a";
  if (cache.size > 20_000) cache.clear();
  cache.set(word, sound);
  return sound;
}

export const soundsOf = (words: string[]): string[] => words.map(soundOf);
