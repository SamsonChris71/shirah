import { hasTamil, romanize } from '../tamil/romanize.ts'

/**
 * Tanglish phonetic canonicalisation.
 *
 * Different people romanise the same Tamil word differently (Tamil / Thamizh /
 * Thamil, Yesu / Yaesu / Iyesu). Matching on letters fails in both directions,
 * so every word is reduced to a canonical "sound code" and words are matched on
 * those codes instead. Corpus and query go through the identical pipeline, so the
 * exact representative characters do not matter, only that they are consistent.
 *
 * The rules run as an ORDERED pipeline: digraphs must be handled before
 * single-letter rules, or e.g. the stray-"h" rule would eat the "h" of "zh".
 *
 * Code alphabet after canonicalisation:
 *   consonants  k s t p m n l r v
 *   vowels      a (a, aa)  i (i, e, ee, ae)  u (u, o, oo)  E (ai)  O (au)
 */

/**
 * High-precision overrides for frequent words whose variants the rules alone
 * cannot join (different first consonant, borrowed spellings). Keys are lower-case
 * raw words, values a representative spelling that then goes through the pipeline.
 */
export const WORD_ALIASES: Readonly<Record<string, string>> = {
  jesus: 'yesu', jesu: 'yesu', jeshu: 'yesu', jesuve: 'yesuve', jesuvae: 'yesuve',
  hallelujah: 'allaeluya', halleluyah: 'allaeluya', halleluya: 'allaeluya', hallelujha: 'allaeluya',
  alleluia: 'allaeluya', alleluya: 'allaeluya', allelujah: 'allaeluya', alleluja: 'allaeluya',
  christ: 'kristu', christu: 'kristu', kiristhu: 'kristu', kiristu: 'kristu', kirusthu: 'kristu', kristhu: 'kristu',
  hosanna: 'osanna', hosana: 'osanna',
  zion: 'siyon', sion: 'siyon', seeyon: 'siyon', shiyon: 'siyon',
  jehovah: 'yegova', jehova: 'yegova', yehova: 'yegova', yegovah: 'yegova', yehovah: 'yegova'
}

const VOWEL = /[aeiou]/

/** Folds one run of raw vowels into the a / i / u / E / O classes. */
function foldVowels(run: string): string {
  // "ae" / "ea" is how ஏ is usually written ("Yaesu", "Kaekum"): an i-class vowel.
  const r = run.replace(/ae|ea/g, 'e')
  let s = ''
  for (const ch of r) {
    const c = ch === 'a' ? 'a' : ch === 'e' || ch === 'i' ? 'i' : 'u'
    if (s[s.length - 1] !== c) s += c // length: aa → a, ee → i, oo → u
  }
  // Diphthongs ஐ (ai, aai, ayi) and ஔ (au) stay distinct.
  return s.replace(/ai/g, 'E').replace(/au/g, 'O')
}

/** Canonical sound code of one word. Returns '' for a word with no letters. */
export function canonicalWord(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return ''
  w = WORD_ALIASES[w] ?? w

  // 1. Word-initial rules (before digraphs, while the raw spelling is intact).
  w = w
    .replace(/^z/, 's') //            Tamil never starts with ழ: Zion = Siyon
    .replace(/^sth?(?=[aeiour])/, 't') // Sthothiram = Thothiram (borrowed st- cluster)
    .replace(/^w/, 'v')
    .replace(/^v(?=[uo])/, '') //      Vummai = Ummai, Vuyir = Uyir (glide before u/o)

  // ன்ற: "nandri" = "nanri", "endrum" = "enrum".
  w = w.replace(/ndr/g, 'nr')

  // 2. Digraphs first: ழ, aspiration, sibilants. Then the stray "h" and glide "y".
  w = w
    .replace(/zh|z/g, 'L') //          ழ (also the l-family below)
    .replace(/sh|ch/g, 's')
    .replace(/th|dh/g, 't')
    .replace(/kh|gh/g, 'k')
    .replace(/ph|bh|f/g, 'p')
    .replace(/x/g, 'ks')
    .replace(/q|c/g, 'k')
    .replace(/w/g, 'v')
    .replace(/h/g, '') //              stray / inconsistent aspiration
    .replace(/y/g, '') //              glide: Paadiyae = Paadiae, Ayiram = Airam

  // 3. Voicing pairs: k=g, s=j(=ch), t=d, p=b.
  w = w.replace(/g/g, 'k').replace(/j/g, 's').replace(/d/g, 't').replace(/b/g, 'p')

  // 4. Vowel reduction: length and quality (e=i, o=u), diphthongs kept.
  w = w.replace(/[aeiou]+/g, foldVowels)

  // 5. Retroflex / dental families: ல ள ழ → l (n and t families are already single letters).
  w = w.replace(/L/g, 'l')

  // 6. Double consonants → single: Vanakkam = Vanakam, Sollu = Solu.
  w = w.replace(/([kstpmnlrv])\1+/g, '$1')

  // 7. Tail: the inherent final "u" is optional (veedu = veed, naalu = naal).
  if (w.length > 2 && w.endsWith('u') && !VOWEL.test(w[w.length - 2])) w = w.slice(0, -1)
  return w
}

export const WORD_SEP = /[\s\-_/,.;:!?()'"‘’“”]+/

/**
 * Splits text into raw tokens (kept for highlighting) and their codes. Tamil
 * script is romanised first, so Tamil and Tanglish meet in the same codes.
 */
export function tokenize(text: string): { raw: string[]; codes: string[] } {
  const raw = text.split(WORD_SEP).filter(Boolean)
  return { raw, codes: raw.map((w) => canonicalWord(hasTamil(w) ? romanize(w) : w)) }
}

/**
 * Levenshtein distance with an upper bound: returns max + 1 as soon as the
 * distance is known to exceed max. Reuses buffers; no allocation per call.
 */
let rowA = new Int32Array(64)
let rowB = new Int32Array(64)
export function boundedLevenshtein(a: string, b: string, max: number): number {
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > max) return max + 1
  if (la === 0) return lb
  if (lb === 0) return la
  if (lb + 1 > rowA.length) { rowA = new Int32Array(lb + 1); rowB = new Int32Array(lb + 1) }
  let prev = rowA
  let cur = rowB
  for (let j = 0; j <= lb; j++) prev[j] = j
  for (let i = 1; i <= la; i++) {
    cur[0] = i
    let rowMin = i
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      cur[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
    const t = prev; prev = cur; cur = t
  }
  return prev[lb]
}
