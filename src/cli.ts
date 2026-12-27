#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findHighlight } from "./index.js";

const USAGE = `Usage: song-highlights <song.lrc> [more versions.lrc] --title "Song title" --duration 3:24 [--plain lyrics.txt] [--json]`;
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

function toMs(text: string): number {
  const match = text.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!match) throw new Error(`Could not read the duration "${text}". Use 3:24 or 204.`);
  return Math.round((Number(match[1] ?? 0) * 60 + Number(match[2])) * 1000);
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { title: { type: "string" }, duration: { type: "string" }, plain: { type: "string", multiple: true }, json: { type: "boolean" } },
  });
  if (!positionals.length || !values.title || !values.duration) throw new Error(USAGE);
  const read = (path: string) => readFileSync(path, "utf8");
  const part = findHighlight({ lrc: positionals.map(read), title: values.title, durationMs: toMs(values.duration), plainLyrics: values.plain?.map(read) });
  if (values.json) console.log(JSON.stringify(part, null, 2));
  else if (!part) console.log("No clear best part: nothing repeats and the title is not sung.");
  else {
    console.log(`Highlight: ${clock(part.startMs)} to ${clock(part.endMs)}`);
    if (part.alternatives.length) console.log(`Also good: ${part.alternatives.map(({ window }) => `${clock(window.startMs)} to ${clock(window.endMs)}`).join(", ")}`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
