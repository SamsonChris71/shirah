#!/usr/bin/env node
/**
 * One-time migration: builds the contents of the new song repository
 * (github.com/etzm-media/shirah-songs) from the old SongIndexApplication.
 *
 *   node scripts/build-song-repo.mjs [oldAppDir] [outDir]
 *
 * Defaults: ../../SongIndexApplication  →  ../shirah-songs
 * Writes songs.json (one song per line, for readable git diffs), copies PPTs/,
 * and adds README.md + .gitattributes. Never modifies the old app.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const src = resolve(process.argv[2] ?? join(root, '../../SongIndexApplication'))
const out = resolve(process.argv[3] ?? join(root, '../shirah-songs'))

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const data = JSON.parse(readFileSync(join(src, 'data.json'), 'utf8'))

const songs = data.flatMap((d) => {
  const number = clean(d.songNumber)
  const chord = clean(d.chord)
  if (!clean(d.songName)) {
    console.warn(`Skipping song ${number || '(no number)'}: it has no name.`)
    return []
  }
  return [{
    number,
    name: clean(d.songName),
    alias: clean(d.aliasName),
    tamilName: clean(d.tamilName),
    chord: /^n\/?a$/i.test(chord) ? '' : chord,
    language: /^MAL/i.test(number) ? 'malayalam' : 'tamil',
    category: /^MAL/i.test(number) ? 'Malayalam' : 'Tamil'
  }]
})

const seen = new Set()
for (const s of songs) {
  if (!s.number || !s.name) throw new Error(`Song without number or name: ${JSON.stringify(s)}`)
  if (seen.has(s.number.toLowerCase())) throw new Error(`Duplicate song number ${s.number}`)
  seen.add(s.number.toLowerCase())
}

mkdirSync(join(out, 'PPTs'), { recursive: true })
writeFileSync(join(out, 'songs.json'), '[\n' + songs.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n')

let copied = 0
for (const f of readdirSync(join(src, 'PPTs'))) {
  if (!/\.pptx$/i.test(f)) continue
  copyFileSync(join(src, 'PPTs', f), join(out, 'PPTs', f))
  copied++
}

writeFileSync(join(out, '.gitattributes'), [
  '# Keep files byte-identical so Shirah can verify them against git hashes.',
  '*.pptx binary',
  '*.json text eol=lf',
  '*.md text eol=lf',
  ''
].join('\n'))

if (!existsSync(join(out, 'README.md'))) writeFileSync(join(out, 'README.md'), `# Shirah songs

Song list and slides for the **Shirah** song presenter. Every Shirah install
pulls this repository when it starts, so a push here updates every church PC.

## Layout

- \`songs.json\`: the song list, one song per line.
- \`PPTs/<number>.pptx\`: the slides for each song. The file name must equal the song's \`number\`.

## Song fields

| field | example | notes |
|---|---|---|
| \`number\` | \`"45"\`, \`"MAL5"\`, \`"NEW1"\` | Unique. Searchable. Names the PPT file. |
| \`name\` | \`"Aanantha Thuthi Oli Kaekum"\` | Tanglish title (phonetic search). |
| \`alias\` | \`"Anantha Thuthi"\` | Optional alternate title (also searched). |
| \`tamilName\` | \`"ஆனந்த துதி ஒலி கேட்கும்"\` | Optional, shown under the name. |
| \`chord\` | \`"C# Major"\` | Optional, \`""\` when unknown. |
| \`category\` | \`"Tamil"\` | Any name: \`Tamil\`, \`Malayalam\`, \`New\`, \`Tamil Chorus\`, … Each category becomes a filter chip in the app (capitalisation doesn't matter). If missing, the song's \`language\` is used. |
| \`language\` | \`"tamil"\` | What the song is sung in: \`tamil\`, \`malayalam\`, \`telugu\`, \`hindi\`, \`english\`, … Keep it on every song, whatever its category. |

## Adding / changing / removing a song

1. Add, replace or delete \`PPTs/<number>.pptx\`.
2. Add, edit or delete the matching line in \`songs.json\` (keep it valid JSON).
3. Commit and push to \`main\`. Every Shirah install picks it up at its next start.

A song listed without a PPT shows as **No slides** in the app.
Do **not** use Git LFS: the app downloads files directly and checks them against their git hashes.
`)

const withPpt = songs.filter((s) => existsSync(join(out, 'PPTs', `${s.number}.pptx`))).length
console.log(`Wrote ${songs.length} songs (${withPpt} with slides, ${copied} PPT files) to ${out}`)
