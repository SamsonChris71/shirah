/**
 * Unicode Tamil → Tanglish, spelled the way people usually type it
 * ("துதித்துப் பாடப் பாத்திரமே" → "thuthiththup paadap paaththirame").
 *
 * Only needs to land close enough for the phonetic sound codes (phonetic.ts):
 * those already fold vowel length, voicing and doubled consonants, so the
 * choices here only matter where Tanglish spelling is consistent and the
 * sound codes do not fold it (ற்ற → "tr", ன்ற → "ndr", final sandhi stops dropped).
 */

const VOWELS: Record<string, string> = {
  'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ee', 'உ': 'u', 'ஊ': 'oo',
  'எ': 'e', 'ஏ': 'ae', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'o', 'ஔ': 'au'
}

const SIGNS: Record<string, string> = {
  'ா': 'aa', 'ி': 'i', 'ீ': 'ee', 'ு': 'u', 'ூ': 'oo',
  'ெ': 'e', 'ே': 'ae', 'ை': 'ai', 'ொ': 'o', 'ோ': 'o', 'ௌ': 'au'
}

const CONSONANTS: Record<string, string> = {
  'க': 'k', 'ங': 'ng', 'ச': 's', 'ஞ': 'nj', 'ட': 't', 'ண': 'n', 'த': 'th', 'ந': 'n', 'ப': 'p', 'ம': 'm',
  'ய': 'y', 'ர': 'r', 'ல': 'l', 'வ': 'v', 'ழ': 'zh', 'ள': 'l', 'ற': 'r', 'ன': 'n',
  'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h'
}

const PULLI = '்'
const TAMIL = /[஀-௿]/

export const hasTamil = (s: string): boolean => TAMIL.test(s)

export function romanize(text: string): string {
  if (!TAMIL.test(text)) return text
  const s = text.normalize('NFC').replace(/ஸ்ரீ/g, 'sri')
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    const v = VOWELS[ch]
    if (v) {
      // இராஜா, இரட்சகர், இரத்தம்: the இ only carries a borrowed initial ர ("raja", "ratchagar", "ratham").
      // Native words keep it (இரு, இரவு).
      if (ch === 'இ' && !/[\u0B80-\u0BFF]/.test(s[i - 1] ?? '') && s[i + 1] === 'ர' &&
        (s[i + 2] === '\u0BBE' || ('டத'.includes(s[i + 2] ?? '-') && s[i + 3] === PULLI))) continue
      out += v
      continue
    }
    const c = CONSONANTS[ch]
    if (!c) {
      if (ch === 'ஃ') out += 'h'
      else if (ch !== PULLI && !SIGNS[ch] && ch !== 'ௗ') out += ch
      continue
    }
    const next = s[i + 1]
    const prevDead = s[i - 1] === PULLI ? s[i - 2] : ''
    let cons = c
    // ற்ற (tr), ன்ற (ndr): the usual Tanglish spellings ("potri", "nandri").
    if (ch === 'ற' && prevDead === 'ற') cons = 'r' // the first ற் already wrote "t"
    if (ch === 'ற' && next === PULLI && s[i + 2] === 'ற') cons = 't'
    if (ch === 'ற' && prevDead === 'ன') cons = 'dr' // the sound codes treat "ndr" and "nr" alike
    // Initial/after-nasal voicing is folded by the sound codes, so no g/d/b choice is needed here.
    if (next === PULLI) {
      // A doubling stop at the end of a word is sandhi, never typed: உம்மைப் போல் → "ummai pol".
      const wordEnd = !/[\u0B80-\u0BFF]/.test(s[i + 2] ?? '')
      if (!(wordEnd && 'கசதப'.includes(ch) && s[i - 1] !== PULLI)) out += cons
      i++
      continue
    }
    const sign = SIGNS[next]
    if (sign) { out += cons + sign; i++; continue }
    out += cons + 'a'
  }
  return out
}
