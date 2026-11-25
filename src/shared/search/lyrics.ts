import { tokenize, WORD_SEP } from './phonetic.ts'
import { queryCodes, Vocab } from './vocab.ts'

/**
 * Search inside the lyrics: find a song from ANY line of it, typed in Tanglish
 * (or Tamil), with the same phonetic matching as titles.
 *
 * The unit searched is one slide (its lines together), so a phrase that wraps
 * onto the next line still matches. An inverted index (sound code → slides)
 * finds the slides containing the query words, and only those are scored:
 * query words matched, how closely, and whether they come in order and side by
 * side as in the song.
 */

export interface LyricSlide {
  /** Slide number as PowerPoint counts it. */
  n: number
  lines: string[]
}

export interface LyricSong {
  number: string
  slides: LyricSlide[]
}

export interface LyricMatch {
  score: number
  /** Index into the song's slides, and the slide's own number. */
  slideIndex: number
  slide: number
  /** The line that matched best, and its matched word indices (split by WORD_SEP). */
  line: number
  words: number[]
}

interface Unit {
  song: number
  slideIndex: number
  ids: Int32Array
  /** Line of each word, and its index within that line. */
  lineOf: Uint16Array
  wordOf: Uint16Array
  concat: string
  starts: number[]
}

/** Lyrics are only searched for queries that say enough to be meaningful. */
const MIN_SINGLE_CODE = 4
const MIN_SCORE_SINGLE = 0.9
const MIN_SCORE = 0.6

export class LyricsIndex {
  private readonly vocab = new Vocab()
  private readonly units: Unit[] = []
  private postings: Int32Array[] = []
  readonly songs: readonly LyricSong[]

  constructor(songs: readonly LyricSong[]) {
    this.songs = songs
    const lists: number[][] = []
    songs.forEach((song, si) => {
      song.slides.forEach((slide, slideIndex) => {
        const ids: number[] = []
        const lineOf: number[] = []
        const wordOf: number[] = []
        const codes: string[] = []
        slide.lines.forEach((line, li) => {
          const t = tokenize(line)
          t.codes.forEach((c, wi) => {
            if (!c) return
            ids.push(this.vocab.intern(c))
            lineOf.push(li)
            wordOf.push(wi)
            codes.push(c)
          })
        })
        if (!ids.length) return
        const u = this.units.length
        const starts: number[] = []
        let off = 0
        for (const c of codes) { starts.push(off); off += c.length }
        this.units.push({
          song: si, slideIndex,
          ids: Int32Array.from(ids), lineOf: Uint16Array.from(lineOf), wordOf: Uint16Array.from(wordOf),
          concat: codes.join(''), starts
        })
        for (const id of new Set(ids)) (lists[id] ??= []).push(u)
      })
    })
    this.postings = Array.from({ length: this.vocab.size }, (_, i) => Int32Array.from(lists[i] ?? []))
  }

  get size(): number {
    return this.units.length
  }

  /** Best matching slide per song, keyed by song number. Empty for number queries and too-short queries. */
  search(query: string): Map<string, LyricMatch> {
    const out = new Map<string, LyricMatch>()
    const q = query.trim()
    if (!q || /^[a-z]{0,6}[\s\-_]*\d+$/i.test(q)) return out
    const { raw, codes } = tokenize(q)
    const qc = queryCodes(raw, codes, query).slice(0, 12)
    const m = qc.length
    if (!m || (m === 1 && qc[0].code.length < MIN_SINGLE_CODE)) return out

    const tables = qc.map((c) => this.vocab.simTable(c.code, c.prefix))

    // Candidates: slides containing at least `need` different query words.
    const n = this.units.length
    const count = new Uint8Array(n)
    const seen = new Int8Array(n).fill(-1)
    for (let qi = 0; qi < m; qi++) {
      const t = tables[qi]
      for (let id = 0; id < t.length; id++) {
        if (t[id] === 0) continue
        const p = this.postings[id]
        for (let k = 0; k < p.length; k++) {
          const u = p[k]
          if (seen[u] !== qi) { seen[u] = qi; count[u]++ }
        }
      }
    }
    const need = m <= 2 ? m : Math.ceil(m * 0.6)
    const qJoin = qc.map((c) => c.code).join('')
    const minScore = m === 1 ? MIN_SCORE_SINGLE : MIN_SCORE

    const best = new Map<number, { score: number; unit: Unit; pos: number[] }>()
    for (let u = 0; u < n; u++) {
      const unit = this.units[u]
      if (count[u] < need && !(qJoin.length >= 6 && unit.concat.includes(qJoin))) continue
      const r = this.score(unit, tables, qJoin)
      if (r.score < minScore) continue
      const prev = best.get(unit.song)
      if (!prev || r.score > prev.score + 1e-6) best.set(unit.song, { score: r.score, unit, pos: r.pos })
    }

    for (const [si, b] of best) {
      // The line holding most of the matched words is the one to show.
      const perLine = new Map<number, number[]>()
      for (const p of b.pos) {
        const li = b.unit.lineOf[p]
        const list = perLine.get(li) ?? []
        list.push(b.unit.wordOf[p])
        perLine.set(li, list)
      }
      let line = b.pos.length ? b.unit.lineOf[b.pos[0]] : 0
      for (const [li, ws] of perLine) if (ws.length > (perLine.get(line)?.length ?? 0)) line = li
      const song = this.songs[si]
      out.set(song.number, {
        score: b.score,
        slideIndex: b.unit.slideIndex,
        slide: song.slides[b.unit.slideIndex].n,
        line,
        words: (perLine.get(line) ?? []).sort((x, y) => x - y)
      })
    }
    return out
  }

  private score(unit: Unit, tables: Float32Array[], qJoin: string): { score: number; pos: number[] } {
    const m = tables.length
    const ids = unit.ids
    const pos: number[] = []
    let last = -1
    let matched = 0
    let simSum = 0
    let adjacent = 0
    for (let qi = 0; qi < m; qi++) {
      const t = tables[qi]
      let bestS = 0
      let bestRank = 0
      let bestPos = -1
      for (let j = 0; j < ids.length; j++) {
        const s = t[ids[j]]
        if (s === 0 || pos.includes(j)) continue
        // Prefer the next word, then any later word: the phrase as sung.
        const rank = s + (j === last + 1 ? 0.06 : j > last ? 0.03 : 0)
        if (rank > bestRank) { bestRank = rank; bestS = s; bestPos = j }
      }
      if (bestPos < 0) continue
      matched++
      simSum += bestS * bestS
      if (qi > 0 && bestPos === last + 1) adjacent++
      pos.push(bestPos)
      last = bestPos
    }
    let score = matched ? (matched / m) * (simSum / matched) : 0
    if (m > 1) score += 0.08 * (adjacent / (m - 1))

    // Spacing differences: "ummaipol" for "ummai pol", "en kirubai" for "enkirubai".
    if (qJoin.length >= 6 && score < 0.95) {
      for (let w = 0; w < unit.starts.length; w++) {
        if (!unit.concat.startsWith(qJoin, unit.starts[w])) continue
        const end = unit.starts[w] + qJoin.length
        const covered: number[] = []
        for (let k = w; k < unit.starts.length && unit.starts[k] < end; k++) covered.push(k)
        return { score: 0.95, pos: covered }
      }
    }
    return { score, pos }
  }
}

/** Raw words of a lyric line, in the same order as the indices in LyricMatch.words. */
export function lineWords(line: string): string[] {
  return line.split(WORD_SEP).filter(Boolean)
}

/** Splits a line into its words and separators, flagging the matched words (for highlighting). */
export function highlightLine(line: string, words: number[]): { text: string; hit: boolean }[] {
  const set = new Set(words)
  const parts: { text: string; hit: boolean }[] = []
  let wi = -1
  // With a capturing group, split() alternates word, separator, word…
  line.split(new RegExp(`(${WORD_SEP.source})`)).forEach((text, i) => {
    if (i % 2) { parts.push({ text, hit: false }); return }
    if (!text) return
    wi++
    parts.push({ text, hit: set.has(wi) })
  })
  return parts
}
