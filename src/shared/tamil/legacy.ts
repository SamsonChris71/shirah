/**
 * Legacy (pre-Unicode) Tamil font encodings → Unicode Tamil.
 *
 * Almost every song deck is typed in the "Tamil-049" font, where Latin-1 code
 * points are drawn as Tamil glyphs (so the file holds "Õ§jÕl Tô¥P" for
 * "துதித்துப் பாட"). A few letters are patched in with the "Tamil Bible" font,
 * which uses a different, ASCII-only layout. Both tables were transcribed from
 * the glyphs of the fonts in resources/fonts.
 *
 * In both, the vowel signs ெ ே ை are typed BEFORE their consonant (as they are
 * drawn), so decoding moves them after it, and joins ெ/ே + ா into ொ/ோ and
 * ெ + ௗ into ௌ.
 */

export type LegacyFont = 'tamil-049' | 'tamil-bible'

const PRE_E = 'ெ' // ெ
const PRE_EE = 'ே' // ே
const PRE_AI = 'ை' // ை
const AA = 'ா' // ா
const AU_LEN = 'ௗ' // ௗ

function table(entries: Record<string, string>): Map<number, string> {
  const m = new Map<number, string>()
  for (const [k, v] of Object.entries(entries)) {
    for (const part of k.split(' ')) m.set(parseInt(part, 16), v)
  }
  return m
}

/** Tamil-049 (TAM-049.TTF). Unlisted ASCII stays as is. */
const TAM049 = table({
  '22': '‘', '27': '‘', '40': '’', '2A F6': 'ஃ', '2C': '.', '2E': ',', 'F5': '!', 'AD': '', // soft hyphen: never visible
  '41': 'அ', '42': 'ஆ', '43': 'இ', '44': 'ஈ', '45': 'உ', '46': 'ஊ', '47': 'எ', '48': 'ஏ', '49': 'ஐ', '4A': 'ஒ', '4B': 'ஓ',
  '4C': 'க', '4D': 'ங', '4E': 'ச', '4F': 'ஞ', '50': 'ட', '51': 'ண', '52': 'த', '53': 'ந', '54': 'ப', '55': 'ம',
  '56': 'ய', '57': 'ர', '58': 'ல', '59': 'வ', '5A': 'ழ', '5B': 'ள', '5C': 'ற', '5D': 'ன', '5E': 'ஸ', '5F': 'ஜ',
  '60': 'ஷ', '61': 'ஹ', '62': 'க்ஷ', '63': 'ஸ்ரீ',
  '64': 'க்', '65': 'ங்', '66': 'ச்', '67': 'ஞ்', '68': 'ட்', '69': 'ண்', '6A': 'த்', '6B': 'ந்', '6C': 'ப்', '6D': 'ம்',
  '6E': 'ய்', '6F': 'ர்', '70': 'ல்', '71': 'வ்', '72': 'ழ்', '73': 'ள்', '74': 'ற்', '75': 'ன்', '76': 'ஸ்', '77': 'ஜ்',
  '78': 'ஷ்', '79': 'ஹ்', '7A': 'க்ஷ்', '7B 7C 7D 7E': '',
  'A1': 'கி', 'A2': 'ஙி', 'A3': 'சி', 'A4': 'ஞி', 'A5': 'டி', 'A6': 'ணி', 'A7': 'தி', 'A8': 'நி', 'A9': 'பி', 'AA': 'மி',
  'AB': 'யி', 'AC': 'ரி', 'AE': 'வி', 'AF': 'ழி', 'B0': 'ளி', 'B1': 'றி', 'B2': 'னி', 'B3': 'ஸி', 'B4': 'ஜி', 'B5': 'ஷி',
  'B6': 'ஹி', 'B7': 'க்ஷி',
  'B8': 'கீ', 'B9': 'ஙீ', 'BA': 'சீ', 'BB': 'ஞீ', 'BC': 'டீ', 'BD': 'ணீ', 'BE': 'தீ', 'BF': 'நீ', 'C0': 'பீ', 'C1': 'மீ',
  'C2': 'யீ', 'C3': 'ரீ', 'C4': 'லீ', 'C5': 'வீ', 'C6': 'ழீ', 'C7': 'ளீ', 'C8': 'றீ', 'C9': 'னீ', 'CA': 'ஸீ', 'CB': 'ஜீ',
  'CC': 'ஷீ', 'CD': 'ஹீ', 'CE': 'க்ஷீ',
  'CF': 'கு', 'D0': 'ஙு', 'D1': 'சு', 'D2': 'ஞு', 'D3': 'டு', 'D4': 'ணு', 'D5': 'து', 'D6': 'நு', 'D7': 'பு', 'D8': 'மு',
  'D9': 'யு', 'DA': 'ரு', 'DB': 'லு', 'DC': 'வு', 'DD': 'ழு', 'DE': 'ளு', 'DF': 'று', 'E0': 'னு',
  'E1': 'கூ', 'E2': 'ஙூ', 'E3': 'சூ', 'E4': 'ஞூ', 'E5': 'டூ', 'E6': 'ணூ', 'E7': 'தூ', 'E8': 'நூ', 'E9': 'பூ', 'EA': 'மூ',
  'EB': 'யூ', 'EC': 'ரூ', 'ED': 'லூ', 'EE': 'வூ', 'EF': 'ழூ', 'F0': 'ளூ', 'F1': 'றூ', 'F2': 'னூ',
  'F3': '்', 'F4': AA, 'F9': PRE_E, 'FA': PRE_EE, 'FB': PRE_AI, 'FC': AU_LEN, 'FD': 'ு', 'FE': 'ூ', 'F7 F8 FF': ''
})

/** Tamil Bible (Tamil Bible.ttf): a Bamini-like ASCII layout. */
const TAMIL_BIBLE = table({
  '22': '”', '27': '“', '7C': '’', '7E': '‘', '2F': '∴', '3B': '்', '3E': ',', '40': ';',
  '23': 'சூ', '24': 'கூ', '25': 'மூ', '26': 'ரூ', '2A': 'ழூ', '2B': 'ு', '2C': 'இ', '3C': 'ஈ', '3D': 'ஸ்ரீ',
  '41': 'யு', '42': 'டீ', '43': 'ஊ', '44': 'னு', '45': 'நு', '46': 'கு', '47': 'பு', '48': 'ரி', '49': 'ஐ', '4A': 'து',
  '4B': 'மு', '4C': 'டு', '4D': 'ஆ', '4E': PRE_EE, '4F': 'ழு', '50': 'ீ', '51': 'ஞு', '52': 'சு', '53': 'ளு', '54': 'வு',
  '55': 'ரு', '56': 'ஏ', '57': 'று', '58': 'ஓ', '59': 'லு', '5A': 'ணு', '5B': 'ஜ', '5C': 'ஷ', '5D': 'ஸ', '5E': 'டூ',
  '5F': 'ு', '60': 'ஹ', '61': 'ய', '62': 'டி', '63': 'உ', '64': 'ன', '65': 'ந', '66': 'க', '67': 'ப', '68': AA,
  '69': PRE_AI, '6A': 'த', '6B': 'ம', '6C': 'ட', '6D': 'அ', '6E': PRE_E, '6F': 'ழ', '70': 'ி', '71': 'ங', '72': 'ச',
  '73': 'ள', '74': 'வ', '75': 'ர', '76': 'எ', '77': 'ற', '78': 'ஒ', '79': 'ல', '7A': 'ண', '7B': 'ூ', '7D': AA
})

/** Font name (as written in the slide XML) → legacy encoding, or null for a Unicode font. */
export function legacyFont(typeface: string): LegacyFont | null {
  const f = typeface.toLowerCase().replace(/[\s_]+/g, '-')
  if (/^tam(il)?-?0?49/.test(f)) return 'tamil-049'
  if (f === 'tamil-bible') return 'tamil-bible'
  return null
}

/** Characters that only appear in Tamil-049 text (its Tamil glyphs above 0xA0). */
export function looksLikeTamil049(text: string): boolean {
  let n = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c >= 0xa1 && c <= 0xff && c !== 0xd7 && c !== 0xf7) n++
    else if (c > 0xff) return false
  }
  return n >= 2 || (n === 1 && text.trim().length <= 3)
}

const isConsonantStart = (s: string) => {
  const c = s.charCodeAt(0)
  return c >= 0x0b95 && c <= 0x0bb9
}

/**
 * Decodes legacy-encoded text. Runs of a word can be split across fonts (a
 * letter patched from another font), so callers decode run by run and then
 * call fixOrder() on the joined text.
 */
export function decodeLegacy(text: string, font: LegacyFont): string {
  const map = font === 'tamil-049' ? TAM049 : TAMIL_BIBLE
  let out = ''
  for (const ch of text) {
    const v = map.get(ch.codePointAt(0)!)
    out += v ?? ch
  }
  return out
}

/**
 * Moves the prefix vowel signs (typed before their consonant) after the
 * consonant, and composes the two-part vowels. Only for decoded legacy text:
 * in Unicode text the signs already follow their consonant.
 */
export function fixOrder(s: string): string {
  if (!/[ெ-ை]/.test(s)) return s
  const chars = [...s]
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if ((ch === PRE_E || ch === PRE_EE || ch === PRE_AI) && i + 1 < chars.length && isConsonantStart(chars[i + 1])) {
      let j = i + 1
      let cons = chars[j++]
      if (cons === 'க' && chars[j] === '்' && chars[j + 1] === 'ஷ') { cons += '்ஷ'; j += 2 } // க்ஷ
      let sign = ch
      if (chars[j] === AA && ch !== PRE_AI) { sign = ch === PRE_E ? 'ொ' : 'ோ'; j++ } // ொ ோ
      else if (chars[j] === AU_LEN && ch === PRE_E) { sign = 'ௌ'; j++ } // ௌ
      out += cons + sign
      i = j - 1
      continue
    }
    out += ch
  }
  return out
}

/**
 * Some "Unicode" decks were made with a faulty converter that put ெ ே ை one
 * letter too late ("தனெ்று" for "தென்று"). A prefix sign followed by a pulli or
 * another vowel sign is never valid, so only those are moved back.
 */
export function repairUnicode(s: string): string {
  return s.replace(/([க-ஹ])([க-ஹ])([ெ-ை])([்ி-ூ])/g, '$1$3$2$4')
}
