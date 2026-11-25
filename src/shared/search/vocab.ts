import { boundedLevenshtein } from './phonetic.ts'

/**
 * Interned sound codes, and how similar one query code is to each of them.
 *
 * A query word is compared ONCE against the vocabulary (a few thousand unique
 * codes for titles, tens of thousands for lyrics), never once per song, so
 * everything after that is plain array lookups. Tables are cached, so while
 * typing only the word being typed is recomputed.
 */

export const SIM_FLOOR = 0.7
const CACHE_SIZE = 64

export class Vocab {
  readonly codes: string[] = []
  private readonly ids = new Map<string, number>()
  private readonly cache = new Map<string, Float32Array>()

  get size(): number {
    return this.codes.length
  }

  intern(code: string): number {
    let id = this.ids.get(code)
    if (id === undefined) {
      id = this.codes.length
      this.codes.push(code)
      this.ids.set(code, id)
      this.cache.clear() // tables are sized to the vocabulary
    }
    return id
  }

  /** Similarity of one query code against every vocabulary code (0 = no match). */
  simTable(q: string, prefix: boolean): Float32Array {
    const key = (prefix ? 'p:' : 'w:') + q
    const hit = this.cache.get(key)
    if (hit) {
      this.cache.delete(key)
      this.cache.set(key, hit) // LRU refresh
      return hit
    }
    const vocab = this.codes
    const table = new Float32Array(vocab.length)
    const ql = q.length
    for (let i = 0; i < vocab.length; i++) {
      const v = vocab[i]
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
    this.cache.set(key, table)
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!)
    return table
  }
}

/** Query words as sound codes; the last one is a prefix while it is still being typed. */
export function queryCodes(raw: string[], codes: string[], query: string): { code: string; prefix: boolean }[] {
  const partialLast = !/\s$/.test(query)
  const out: { code: string; prefix: boolean }[] = []
  codes.forEach((code, i) => {
    if (!code || /^\d+$/.test(raw[i])) return
    out.push({ code, prefix: partialLast && i === codes.length - 1 })
  })
  return out
}
