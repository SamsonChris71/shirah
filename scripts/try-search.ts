/** Dev tool: npm run search -- "anantha thuthi" "yesu" … shows top hits, scores and sound codes. */
import { readFileSync } from 'node:fs'
import { SongSearch, canonicalWord } from '../src/shared/search/engine.ts'
const songs = JSON.parse(readFileSync('../shirah-songs/songs.json', 'utf8')).map((s: any) => ({ ...s, alias: s.alias ?? '' }))
const t0 = performance.now(); const ss = new SongSearch(songs); console.log('index ms', (performance.now() - t0).toFixed(1))
const words = process.argv.slice(2)
for (const q of words) {
  const t = performance.now(); const r = ss.search(q); const ms = performance.now() - t
  console.log(`\n"${q}" ${r.length} hits ${ms.toFixed(2)}ms  codes=${q.split(/\s+/).map(canonicalWord).join(' ')}`)
  for (const h of r.slice(0, 6)) console.log('  ', h.score.toFixed(2), h.item.number, h.item.name, h.item.alias ? `(${h.item.alias})` : '')
}
