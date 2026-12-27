// Scores the finder against human section labels it was not trained on.
// Usage: git clone https://github.com/urinieto/harmonixset ../harmonixset && npm run benchmark -- ../harmonixset
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findBestPart } from "../dist/index.js";

const root = process.argv[2];
if (!root) { console.error("Pass the path to a copy of https://github.com/urinieto/harmonixset"); process.exit(1); }
const here = (path) => new URL(path, import.meta.url);
const ids = JSON.parse(readFileSync(here("heldout.json"), "utf8"));
const cache = here("../.cache/lyrics/");
mkdirSync(cache, { recursive: true });

function csv(text) {
  const rows = text.trim().split(/\r?\n/).map((row) => [...row.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((cell) => cell[1].replace(/^"|"$/g, "").replace(/""/g, '"')));
  return rows.slice(1).map((row) => Object.fromEntries(rows[0].map((name, index) => [name, row[index]])));
}
const songs = new Map(csv(readFileSync(join(root, "dataset/metadata.csv"), "utf8")).map((song) => [song.File, song]));

async function lyricsFor(song) {
  const file = new URL(`${song.File}.json`, cache);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const query = new URLSearchParams({ track_name: song.Title, artist_name: song.Artist });
  const response = await fetch(`https://lrclib.net/api/search?${query}`, { headers: { "User-Agent": "best-part-finder benchmark" }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Lyrics lookup failed (${response.status}) for ${song.Title}`);
  const found = await response.json();
  writeFileSync(file, JSON.stringify(found));
  return found;
}

function labelsFor(id) {
  const rows = readFileSync(join(root, `dataset/segments/${id}.txt`), "utf8").trim().split("\n").map((row) => row.trim().split(" "));
  return rows.flatMap(([start, label], index) => rows[index + 1] && /chorus|hook|refrain/i.test(label) && !/pre/i.test(label)
    ? [{ startMs: Number(start) * 1000, endMs: Number(rows[index + 1][0]) * 1000 }] : []);
}

const near = (value, others) => Math.min(...others.map((other) => Math.abs(other - value))) <= 3_000;
function score(part, choruses) {
  if (!part) return [0, 0, 0, 0];
  const inside = choruses.reduce((sum, chorus) => sum + Math.max(0, Math.min(part.endMs, chorus.endMs) - Math.max(part.startMs, chorus.startMs)), 0);
  const start = near(part.startMs, choruses.map((chorus) => chorus.startMs));
  const end = near(part.endMs, choruses.map((chorus) => chorus.endMs));
  return [inside / (part.endMs - part.startMs) >= 0.5, start, end, start && end].map(Number);
}

const results = { "best-part-finder": [], "fixed guess (30s from 35%)": [] };
let skipped = 0;
for (const id of ids) {
  const song = songs.get(id);
  const seconds = Number(song.Duration);
  const records = await lyricsFor(song);
  // Lyrics timed to the same recording, closest length first.
  const drift = (record) => Math.abs((record.duration ?? 0) - seconds);
  const timed = records.filter((record) => record.syncedLyrics && drift(record) <= 2).sort((a, b) => drift(a) - drift(b))[0];
  const choruses = labelsFor(id);
  if (!timed || !choruses.length) { skipped += 1; continue; }
  const durationMs = seconds * 1000;
  const part = findBestPart({ lrc: timed.syncedLyrics, title: song.Title, durationMs, plainLyrics: records.map((record) => record.plainLyrics ?? "") });
  results["best-part-finder"].push(score(part, choruses));
  results["fixed guess (30s from 35%)"].push(score({ startMs: durationMs * 0.35, endMs: durationMs * 0.35 + 30_000 }, choruses));
}

const names = ["mostly chorus", "start within 3s", "end within 3s", "both within 3s"];
console.log(`${results["best-part-finder"].length} songs${skipped ? `, ${skipped} skipped (no matching lyrics)` : ""}`);
console.table(Object.fromEntries(Object.entries(results).map(([name, rows]) =>
  [name, Object.fromEntries(names.map((label, index) => [label, `${(100 * rows.reduce((sum, row) => sum + row[index], 0) / rows.length).toFixed(1)}%`]))])));
