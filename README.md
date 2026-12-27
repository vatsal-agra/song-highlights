# song-highlights

Finds the highlight of a song: the part people skip to. Give it the song's time-stamped lyrics and it returns the best section, usually the first full chorus, cut cleanly at the start and end. It never needs the audio.

```text
$ song-highlights examples/paper-lanterns.lrc --title "Paper Lanterns" --duration 2:05
Highlight: 0:29 to 0:48
Also good: 1:11 to 1:30, 1:37 to 1:57
```

I built it for a personal music player that plays only the best part of each song, so a party never has to sit through a 40-second intro.

## How well it works

Measured on 162 Western pop songs that were not used in training, against section labels made by people:

| | Mostly chorus | Starts within 3s | Ends within 3s | Both within 3s |
|---|---|---|---|---|
| **song-highlights** | **91%** | **74%** | **64%** | **55%** |
| Always play 30s from 35% in | 32% | 7% | 12% | 1% |

"Within 3s" means within 3 seconds of where a labelled chorus starts or ends. It lands in a chorus about nine times in ten. Finding the exact edges is the harder half, especially the end.

To run it yourself:

```bash
git clone https://github.com/urinieto/harmonixset ../harmonixset
npm run benchmark -- ../harmonixset
```

The first run looks up lyrics on [LRCLIB](https://lrclib.net) and keeps them in `.cache/`. Results can shift slightly as people edit the lyrics there.

## Use it

Needs Node 20.10 or later.

```bash
npm install github:vatsal-agra/song-highlights
```

```ts
import { findHighlight } from "song-highlights";

const part = findHighlight({
  lrc,                  // time-stamped lyrics, or several versions of them
  title: "Paper Lanterns",
  durationMs: 125_000,
  plainLyrics,          // optional: the same lyrics with blank lines between sections
});

// { startMs: 29800, endMs: 48500, score: ..., alternatives: [...] }
```

- **Several versions vote.** Timed lyrics are often made by volunteers. Pass every version you have for the same recording, and one badly timed copy gets outvoted.
- **`plainLyrics` helps with clean edges**, because the blank lines show where sections begin and end.
- **`null` means it doesn't know.** If nothing repeats and the title is never sung, it won't guess.

## How it works

1. **Read the lines.** Each line gets a start and an end time.
2. **List every candidate.** Any run of whole lines lasting 12 to 45 seconds could be the best part.
3. **Describe each one** with 44 numbers: how often its lines come back, where the title is sung, gaps before and after, pace, and whether a section break falls at its edges.
4. **Score them** with a small model made of 220 decision trees. It is an 88 KB file and runs in plain TypeScript with no dependencies.
5. **Pick the winner.** Close calls go to the earlier section, because final choruses are often full of ad-libs.

### Hindi and Punjabi

The same line can be written as "घुँघरू टूट गए" or "ghungroo toot gaye". Words are compared by roughly how they sound, so a title in Latin letters still matches lyrics in Devanagari or Gurmukhi.

## Limits

- **Lyrics only.** Instrumentals won't work, and it can't hear a drop. If a song is mostly instrumental, it keeps up to 16 seconds after the vocal hook in case the drop is there.
- **It finds the chorus, which isn't always the favourite part.** A famous bridge or guitar solo will be missed.
- **Bollywood and Punjabi results are less proven.** I found no human-labelled set for them. The 74 Indian songs used in training were marked by a language model reading the lyrics, so I'm not publishing an accuracy figure.
- **The benchmark is Western pop**, and only songs that had timed lyrics matching the labelled recording.

## Training data

The model learned from 327 songs in the [Harmonix Set](https://github.com/urinieto/harmonixset), which has section labels made by people, plus the 74 Indian songs above. Songs that also appeared in training under another ID were removed from the benchmark.

This repo contains no lyrics from real songs. The example song was written for this project.

## Development

```bash
npm install
npm run check
```

## Licence

[MIT](LICENSE). The Harmonix Set's licence is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
