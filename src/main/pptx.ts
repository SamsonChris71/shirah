import { deflateRawSync, inflateRawSync } from 'node:zlib'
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

// ---------- .pptx → .ppsx ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(b: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const CONTENT_TYPES = '[Content_Types].xml'

/**
 * Turns a .pptx into a .ppsx. The two differ only in the content type the
 * package declares for ppt/presentation.xml; PowerPoint for Windows refuses a
 * file whose extension does not match it ("PowerPoint can't read ..."), so a
 * plain rename is not enough. Every other part is copied as is, compressed.
 */
export function toSlideshow(pptx: Buffer): Buffer {
  let eocd = -1
  for (let i = pptx.length - 22; i >= Math.max(0, pptx.length - 65_557); i--) {
    if (pptx.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip file')
  const count = pptx.readUInt16LE(eocd + 10)
  let p = pptx.readUInt32LE(eocd + 16)

  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  let converted = false
  for (let k = 0; k < count && pptx.readUInt32LE(p) === 0x02014b50; k++) {
    const flags = pptx.readUInt16LE(p + 8)
    let method = pptx.readUInt16LE(p + 10)
    const time = pptx.readUInt16LE(p + 12)
    const date = pptx.readUInt16LE(p + 14)
    let crc = pptx.readUInt32LE(p + 16)
    let csize = pptx.readUInt32LE(p + 20)
    let usize = pptx.readUInt32LE(p + 24)
    const nameLen = pptx.readUInt16LE(p + 28)
    const extraLen = pptx.readUInt16LE(p + 30)
    const commentLen = pptx.readUInt16LE(p + 32)
    const extAttr = pptx.readUInt32LE(p + 38)
    const local = pptx.readUInt32LE(p + 42)
    const nameBuf = pptx.subarray(p + 46, p + 46 + nameLen)
    p += 46 + nameLen + extraLen + commentLen

    const start = local + 30 + pptx.readUInt16LE(local + 26) + pptx.readUInt16LE(local + 28)
    let data = pptx.subarray(start, start + csize)

    if (nameBuf.toString('utf8') === CONTENT_TYPES) {
      const raw = method === 8 ? inflateRawSync(data) : data
      const xml = raw.toString('utf8')
      const fixed = xml.replace(/presentationml\.presentation\.main\+xml/g, 'presentationml.slideshow.main+xml')
        .replace(/application\/vnd\.ms-powerpoint\.presentation\.macroEnabled\.main\+xml/g, 'application/vnd.ms-powerpoint.slideshow.macroEnabled.main+xml')
      converted = fixed !== xml || /slideshow\.(macroEnabled\.)?main\+xml/.test(xml)
      const body = Buffer.from(fixed, 'utf8')
      data = deflateRawSync(body)
      method = 8
      crc = crc32(body)
      csize = data.length
      usize = body.length
    }

    const flagsOut = flags & ~0x0008 // sizes now sit in the local header: no data descriptor
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(flagsOut, 6)
    lh.writeUInt16LE(method, 8)
    lh.writeUInt16LE(time, 10)
    lh.writeUInt16LE(date, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(csize, 18)
    lh.writeUInt32LE(usize, 22)
    lh.writeUInt16LE(nameLen, 26)
    lh.writeUInt16LE(0, 28)

    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(flagsOut, 8)
    ch.writeUInt16LE(method, 10)
    ch.writeUInt16LE(time, 12)
    ch.writeUInt16LE(date, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(csize, 20)
    ch.writeUInt32LE(usize, 24)
    ch.writeUInt16LE(nameLen, 28)
    ch.writeUInt32LE(extAttr, 38)
    ch.writeUInt32LE(offset, 42)

    locals.push(lh, nameBuf, data)
    centrals.push(ch, nameBuf)
    offset += 30 + nameLen + data.length
  }
  if (!converted) throw new Error('not a PowerPoint presentation')

  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}
