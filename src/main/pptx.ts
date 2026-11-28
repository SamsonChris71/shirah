import { inflateRawSync } from 'node:zlib'
import { decodeLegacy, fixOrder, legacyFont, looksLikeTamil049, repairUnicode, type LegacyFont } from '../shared/tamil/legacy.ts'

/**
 * Reads the lyrics out of a .pptx: every slide (in presentation order) as its
 * lines of text, legacy Tamil fonts decoded to Unicode. No dependencies: a
 * .pptx is a zip of XML parts, and only the few parts needed are inflated.
 */

export interface SlideText {
  /** 1-based slide number as PowerPoint counts it (hidden slides included). */
  n: number
  lines: string[]
}

// ---------- zip ----------

function readZip(buf: Buffer): Map<string, () => Buffer> {
  // End of central directory: last 22+ bytes, signature 0x06054b50.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip file')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const entries = new Map<string, () => Buffer>()
  for (let k = 0; k < count && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    entries.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const data = buf.subarray(start, start + csize)
      if (method === 0) return data
      if (method === 8) return inflateRawSync(data)
      throw new Error(`unsupported zip compression ${method}`)
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

// ---------- xml ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e] ?? m)

const TAMIL_UNICODE = /[\u0B80-\u0BFF]/

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]

/** Typeface set by an <a:rPr>/<a:defRPr>/<a:endParaRPr> element (its <a:latin>), if any. */
const latinOf = (xml: string | undefined) => (xml ? attr(xml.match(/<a:latin\b[^>]*>/)?.[0] ?? '', 'typeface') : undefined)

/** The whole <a:name> element: self-closing, or up to its closing tag. */
const element = (xml: string, name: string) => xml.match(new RegExp(`<a:${name}\\b(?:[^>]*/>|[^>]*>[\\s\\S]*?</a:${name}>)`))?.[0]

/** Slide part paths in presentation order. */
function slideOrder(zip: Map<string, () => Buffer>): string[] {
  const pres = zip.get('ppt/presentation.xml')?.().toString('utf8') ?? ''
  const rels = zip.get('ppt/_rels/presentation.xml.rels')?.().toString('utf8') ?? ''
  const targets = new Map<string, string>()
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id')
    const t = attr(m[0], 'Target')
    if (id && t) targets.set(id, t.replace(/^\/?(ppt\/)?/, 'ppt/'))
  }
  const ordered: string[] = []
  for (const m of pres.matchAll(/<p:sldId\b[^>]*>/g)) {
    const t = targets.get(attr(m[0], 'r:id') ?? '')
    if (t && zip.has(t)) ordered.push(t)
  }
  if (ordered.length) return ordered
  // No usable presentation.xml: fall back to the slide file numbers.
  return [...zip.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]))
}

/** One text body (shape or table cell) → its paragraphs as lines. */
function bodyLines(body: string, out: string[]): void {
  const lst = body.match(/<a:lstStyle>([\s\S]*?)<\/a:lstStyle>/)?.[1]
  const boxFont = latinOf(lst)
  for (const pm of body.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)) {
    const p = pm[1]
    const paraFont = latinOf(element(p, 'pPr')) // defRPr inside pPr
    let line = ''
    let pending = '' // consecutive legacy runs: a prefix vowel sign may end one run and its consonant start the next
    const settle = () => { line += fixOrder(pending); pending = '' }
    const flush = () => {
      settle()
      const t = repairUnicode(line).replace(/\s+/g, ' ').trim()
      if (t) out.push(t)
      line = ''
    }
    for (const tok of p.matchAll(/<a:br\b[^>]*\/>|<a:(r|fld)\b[^>]*>([\s\S]*?)<\/a:\1>/g)) {
      if (!tok[1]) { flush(); continue }
      const inner = tok[2]
      const raw = unescape(inner.match(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/)?.[1] ?? '')
      if (!raw) continue
      const face = latinOf(element(inner, 'rPr')) ?? paraFont ?? boxFont
      let enc: LegacyFont | null = face && !face.startsWith('+') ? legacyFont(face) : null
      // Font inherited from the layout or master: recognise Tamil-049 by its characters.
      if (!enc && (!face || face.startsWith('+')) && looksLikeTamil049(raw)) enc = 'tamil-049'
      // Decks converted to Unicode often still name the old font: Unicode Tamil is never decoded.
      if (enc && TAMIL_UNICODE.test(raw)) enc = null
      if (enc) pending += decodeLegacy(raw, enc)
      else if (/^\s+$/.test(raw) && pending) pending += raw
      else { settle(); line += raw }
    }
    flush()
  }
}

export function extractSlides(pptx: Buffer): SlideText[] {
  const zip = readZip(pptx)
  const slides: SlideText[] = []
  slideOrder(zip).forEach((path, i) => {
    const xml = zip.get(path)!().toString('utf8')
    if (/<p:sld\b[^>]*\bshow="0"/.test(xml)) return // hidden: never shown in the slideshow
    const lines: string[] = []
    for (const b of xml.matchAll(/<(p|a):txBody>([\s\S]*?)<\/\1:txBody>/g)) bodyLines(b[2], lines)
    // Drop decorations: a lone slide/song number, bullets.
    const kept = lines.filter((l) => /[\p{L}]/u.test(l))
    if (kept.length) slides.push({ n: i + 1, lines: kept })
  })
  return slides
}
