/** Simulates an operator typing queries letter by letter and reports per-keystroke latency. */
import { readFileSync } from 'node:fs'
import { SongSearch } from '../src/shared/search/engine.ts'
const file = process.argv[2] ?? '../shirah-songs/songs.json'
const songs = JSON.parse(readFileSync(file, 'utf8')).map((s: any) => ({ ...s, alias: s.alias ?? '' }))
const t0 = performance.now()
const ss = new SongSearch(songs)
console.log(`${songs.length} songs indexed in ${(performance.now() - t0).toFixed(1)} ms`)
const queries = ['aanantha thuthi oli', 'yesu nallavar', 'kodakodi sthothiram', 'nandri solli paaduven', 'thuthi geethamae padiyae', '452', 'mal12', 'allaeluya kartharai', 'appa naan ummai parkiren']
const times: number[] = []
for (const q of queries) for (let i = 1; i <= q.length; i++) {
  const t = performance.now(); ss.search(q.slice(0, i)); times.push(performance.now() - t)
}
times.sort((a, b) => a - b)
const pct = (p: number) => times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(2)
console.log(`${times.length} keystrokes: median ${pct(0.5)} ms, p95 ${pct(0.95)} ms, max ${pct(1)} ms`)
