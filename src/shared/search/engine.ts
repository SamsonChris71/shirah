import { boundedLevenshtein, canonicalWord, tokenize } from './phonetic.ts'

/**
 * Instant song search: by number, and by Tanglish name / alias with phonetic matching.
 *
 * Index time (once per song list): every title word becomes a sound code; codes
 * are interned into a vocabulary (a few thousand unique codes), and each song
 * keeps the vocabulary ids of its name and alias words.
 *
 * Query time: each query word is compared ONCE against the vocabulary (not once
 * per song), giving a similarity table. Every song is then scored with plain
 * array lookups, so a full scan of thousands of songs takes well under a
 * millisecond, and nothing a candidate index could miss is ever missed.
 * Similarity tables are cached, so while typing only the word being typed is
 * recomputed.
 */

export interface SearchItem {
  number: string
  name: string
  alias: string
  language: string
}

export interface SearchHit<T> {
  item: T
  score: number
  /** Indices into nameTokens(item.name) that matched, for highlighting. */
  nameMatches: number[]
}

export interface SearchOptions {
  /** Only songs of this language ('' or undefined = all). */
  language?: string
}

interface Field {
  ids: Int32Array
  concat: string
  /** Offsets in concat where each word starts. */
  starts: number[]
  rawLower: string
}

interface Entry<T> {
  item: T
  numberKey: string
  numberDigits: string
  numberPrefix: string
  name: Field
  alias: Field | null
  order: number
}

const MIN_SCORE = 0.45
const SIM_FLOOR = 0.7
const CACHE_SIZE = 64

/** Raw tokens of a name exactly as used for highlighting. */
export function nameTokens(name: string): string[] {
  return tokenize(name).raw
}

function splitNumber(n: string): { prefix: string; digits: string } {
  const m = n.toLowerCase().replace(/\s+/g, '').match(/^([a-z]*)[-_]?(\d*)(.*)$/)
  return { prefix: m?.[1] ?? '', digits: (m?.[2] ?? '').replace(/^0+(?=\d)/, '') }
}

/** Natural order: plain numbers first (1, 2, 10), then prefixed series (MAL1, MAL2…). */
export function compareNumbers(a: string, b: string): number {
  const x = splitNumber(a)
  const y = splitNumber(b)
  if (x.prefix !== y.prefix) return x.prefix === '' ? -1 : y.prefix === '' ? 1 : x.prefix < y.prefix ? -1 : 1
  const dx = x.digits === '' ? Infinity : Number(x.digits)
  const dy = y.digits === '' ? Infinity : Number(y.digits)
  if (dx !== dy) return dx - dy
  return a.localeCompare(b)
}

export class SongSearch<T extends SearchItem> {
  private readonly vocab: string[] = []
  private readonly vocabIds = new Map<string, number>()
  private readonly entries: Entry<T>[]
  private readonly simCache = new Map<string, Float32Array>()

  constructor(items: readonly T[]) {
    const sorted = [...items].sort((a, b) => compareNumbers(a.number, b.number))
    this.entries = sorted.map((item, order) => {
      const { prefix, digits } = splitNumber(item.number)
      return {
        item,
        numberKey: item.number.toLowerCase().replace(/[\s\-_]+/g, ''),
        numberDigits: digits,
        numberPrefix: prefix,
        name: this.field(item.name),
        alias: item.alias.trim() ? this.field(item.alias) : null,
        order
      }
    })
  }

  get size(): number {
    return this.entries.length
  }

  private field(text: string): Field {
    const { codes } = tokenize(text)
    const ids = new Int32Array(codes.length)
    codes.forEach((c, i) => {
      if (!c) { ids[i] = -1; return }
      let id = this.vocabIds.get(c)
      if (id === undefined) { id = this.vocab.length; this.vocab.push(c); this.vocabIds.set(c, id) }
      ids[i] = id
    })
    const starts: number[] = []
    let off = 0
    for (const c of codes) { if (c) { starts.push(off); off += c.length } }
    return { ids, concat: codes.join(''), starts, rawLower: text.toLowerCase().replace(/\s+/g, ' ') }
  }

  /** Similarity of one query code against every vocabulary code (0 = no match). */
  private simTable(q: string, prefix: boolean): Float32Array {
    const key = (prefix ? 'p:' : 'w:') + q
    const hit = this.simCache.get(key)
    if (hit) {
      this.simCache.delete(key)
      this.simCache.set(key, hit) // LRU refresh
      return hit
    }
    const table = new Float32Array(this.vocab.length)
    const ql = q.length
    for (let i = 0; i < this.vocab.length; i++) {
      const v = this.vocab[i]
      let s = 0
      if (v === q) s = 1
      else if (prefix && v.startsWith(q)) s = ql === 1 ? 0.8 : 0.97
      else if (ql >= 3) {
        const max = Math.floor(ql * (1 - SIM_FLOOR))
        if (prefix) {
          // Still typing: compare against the start of the word, allowing one extra char.
          let best = max + 1
          for (let len = Math.max(1, ql - 1); len <= ql + 1 && len <= v.length; len++) {
            best = Math.min(best, boundedLevenshtein(q, v.slice(0, len), max))
          }
          if (best <= max) s = 0.9 * (1 - best / ql)
        } else {
          const ml = Math.max(ql, v.length)
          const d = boundedLevenshtein(q, v, Math.floor(ml * (1 - SIM_FLOOR)))
          s = 1 - d / ml
          if (v.startsWith(q)) s = Math.max(s, 0.9) // "tutiram" vs "tutiramE"
        }
        if (s < SIM_FLOOR) s = 0
      }
      table[i] = s
    }
    this.simCache.set(key, table)
    if (this.simCache.size > CACHE_SIZE) this.simCache.delete(this.simCache.keys().next().value!)
    return table
  }

  search(query: string, opts: SearchOptions = {}): SearchHit<T>[] {
    const lang = opts.language || ''
    const pool = lang ? this.entries.filter((e) => e.item.language === lang) : this.entries
    const q = query.trim()
    if (!q) return pool.map((e) => ({ item: e.item, score: 0, nameMatches: [] }))

    const scores = new Map<Entry<T>, { score: number; nameMatches: number[] }>()
    const put = (e: Entry<T>, score: number, nameMatches: number[] = []) => {
      const prev = scores.get(e)
      if (!prev || prev.score < score) scores.set(e, { score, nameMatches })
    }

    // ---- by number: "45", "mal5", "MAL 5", "mal-5"
    const num = q.toLowerCase().match(/^([a-z]{0,6})[\s\-_]*(\d+)$/)
    if (num) {
      const prefix = num[1]
      const digits = num[2].replace(/^0+(?=\d)/, '')
      for (const e of pool) {
        const samePrefix = e.numberPrefix === prefix
        if (e.numberDigits === digits) {
          // "5" → song 5 first, then MAL5 / TEL5; "mal5" → only MAL5.
          if (samePrefix) put(e, 3)
          else if (!prefix) put(e, 2.5)
        } else if (samePrefix && e.numberDigits.startsWith(digits)) {
          put(e, 2 - (e.numberDigits.length - digits.length) * 0.01) // "4" → 40…49, 400…
        }
      }
    }

    // ---- by name / alias (phonetic)
    const { raw, codes } = tokenize(q)
    const partialLast = !/\s$/.test(query)
    const qc: { code: string; prefix: boolean }[] = []
    codes.forEach((code, i) => {
      if (!code || /^\d+$/.test(raw[i])) return
      qc.push({ code, prefix: partialLast && i === codes.length - 1 })
    })
    if (qc.length && !num) {
      const tables = qc.map((c) => this.simTable(c.code, c.prefix))
      const qJoin = qc.map((c) => c.code).join('')
      const qRaw = q.toLowerCase().replace(/\s+/g, ' ')
      const used: number[] = []

      const scoreField = (f: Field, wantMatches: boolean): { score: number; matches: number[] } => {
        let matched = 0
        let simSum = 0
        let inOrder = true
        let last = -1
        let firstAtStart = false
        used.length = 0
        for (let qi = 0; qi < tables.length; qi++) {
          const t = tables[qi]
          let best = 0
          let bestPos = -1
          for (let j = 0; j < f.ids.length; j++) {
            const id = f.ids[j]
            if (id < 0) continue
            let s = t[id]
            if (s > 0 && used.includes(j)) s -= 0.05 // prefer a word not used yet ("koda kodi")
            if (s > best) { best = s; bestPos = j }
          }
          if (best > 0) {
            matched++
            simSum += best * best // exact matches count far more than near-misses
            used.push(bestPos)
            if (bestPos <= last) inOrder = false
            last = bestPos
            if (qi === 0 && bestPos === 0) firstAtStart = true
          }
        }
        let score = 0
        if (matched) {
          score = (matched / tables.length) * (simSum / matched)
          if (inOrder && matched > 1) score += 0.05
          if (firstAtStart) score += 0.05
          score -= Math.min(0.05, 0.005 * (f.ids.length - matched)) // shorter titles first on ties
        }
        // Spacing differences: "kodakodi" vs "Koda Kodi", "yaesuvodu" vs "Yaesu Odu".
        if (qJoin.length >= 4) {
          for (const st of f.starts) {
            if (f.concat.startsWith(qJoin, st)) { score = Math.max(score, st === 0 ? 0.96 : 0.9); break }
          }
        }
        // Typed exactly as written in the title: float it up.
        if (qRaw.length >= 3) {
          const at = f.rawLower.indexOf(qRaw)
          if (at === 0) score += 0.1
          else if (at > 0) score += 0.04
        }
        return { score, matches: wantMatches ? [...used] : [] }
      }

      for (const e of pool) {
        const n = scoreField(e.name, true)
        let best = n.score
        let matches = n.matches
        if (e.alias) {
          const a = scoreField(e.alias, false)
          if (a.score * 0.98 > best) { best = a.score * 0.98; matches = [] }
        }
        if (best >= MIN_SCORE) put(e, best, matches)
      }
    }

    return [...scores.entries()]
      .sort((a, b) => b[1].score - a[1].score || a[0].order - b[0].order)
      .map(([e, s]) => ({ item: e.item, score: s.score, nameMatches: s.nameMatches }))
  }
}

export { canonicalWord }
