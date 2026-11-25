import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeLegacy, fixOrder, legacyFont, repairUnicode } from '../src/shared/tamil/legacy.ts'
import { romanize } from '../src/shared/tamil/romanize.ts'
import { canonicalWord, tokenize } from '../src/shared/search/phonetic.ts'
import { highlightLine, LyricsIndex } from '../src/shared/search/lyrics.ts'
import { SongSearch } from '../src/shared/search/engine.ts'
import { extractSlides } from '../src/main/pptx.ts'

const t049 = (s: string) => fixOrder(decodeLegacy(s, 'tamil-049'))

// ---------- legacy fonts ----------

test('Tamil-049 decodes to Unicode, prefix vowel signs moved after their consonant', () => {
  assert.equal(t049('Õ§jÕl Tô¥P Tôj§WúU'), 'துதித்துப் பாடிட பாத்திரமே')
  assert.equal(t049('ÕeLYu CúVÑ®u SôUUúR'), 'துங்கவன் இயேசுவின் நாமமதே')
  assert.equal(t049('ùNnÙm'), 'செய்யும்') // ெ
  assert.equal(t049('ùRô²dÏm'), 'தொனிக்கும்') // ெ + ா = ொ
  assert.equal(t049('úLhÏm'), 'கேட்கும்') // ே
  assert.equal(t049('AûXfNpLs'), 'அலைச்சல்கள்') // ை
})

test('a prefix sign at the end of one run joins the consonant in the next', () => {
  assert.equal(fixOrder(decodeLegacy('Tôj§Wú', 'tamil-049') + decodeLegacy(']', 'tamil-049')), 'பாத்திரனே')
})

test('Tamil Bible (letters patched in from another font)', () => {
  assert.equal(fixOrder(decodeLegacy('Ngh', 'tamil-bible')), 'போ')
  assert.equal(decodeLegacy('yp', 'tamil-bible'), 'லி')
})

test('font names', () => {
  assert.equal(legacyFont('Tamil-049'), 'tamil-049')
  assert.equal(legacyFont('Tamil Bible'), 'tamil-bible')
  assert.equal(legacyFont('Calibri'), null)
  assert.equal(legacyFont('Latha'), null)
})

test('faulty Unicode conversions are repaired only where invalid', () => {
  assert.equal(repairUnicode('தனெ்று'), 'தென்று')
  assert.equal(repairUnicode('கண்டதாலமேுடிந்த'), 'கண்டதாலேமுடிந்த')
  assert.equal(repairUnicode('தென்று நேசரே'), 'தென்று நேசரே') // valid text untouched
})

// ---------- romanising ----------

const sameCode = (tamil: string, ...tanglish: string[]) => {
  const want = tokenize(tamil).codes.join(' ')
  for (const t of tanglish) assert.equal(tokenize(t).codes.join(' '), want, `${tamil} vs ${t}`)
}

test('romanised Tamil meets typed Tanglish in the same sound codes', () => {
  sameCode('துதித்துப் பாடப் பாத்திரமே', 'thuthithu paada paathirame', 'tuthithu pada pathirame')
  sameCode('உம்மைப் போல்', 'ummai pol', 'umai pool')
  sameCode('நன்றி', 'nandri', 'nanri')
  sameCode('போற்றுவோம்', 'potruvom', 'pottruvom')
  sameCode('இராஜா', 'raja', 'raaja')
  sameCode('இருக்கிறார்', 'irukirar', 'irukkiraar')
  sameCode('இயேசுவே', 'yesuve', 'yesuvae', 'jesuve')
})

test('romanize keeps spaces and punctuation, so words line up', () => {
  assert.equal(romanize('ஆனந்த துதி, ஒலி!'), 'aanantha thuthi, oli!')
  assert.equal(canonicalWord('ndr'), canonicalWord('nr'))
})

// ---------- extraction ----------

/** A minimal stored (uncompressed) zip. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8')
    const n = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(n.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(n.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, n, data)
    centrals.push(central, n)
    offset += 30 + n.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}

const slide = (body: string, hidden = false) =>
  `<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p"${hidden ? ' show="0"' : ''}><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`
const box = (lst: string, paras: string) => `<p:sp><p:txBody><a:bodyPr/><a:lstStyle>${lst}</a:lstStyle>${paras}</p:txBody></p:sp>`
const tam049 = '<a:lvl1pPr><a:defRPr sz="4400"><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:latin typeface="Tamil-049"/></a:defRPr></a:lvl1pPr>'

test('extracts slides in presentation order, decoding legacy fonts run by run', () => {
  const pptx = zip({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/><Relationship Id="rId4" Target="slides/slide3.xml"/></Relationships>',
    // Shown first: Tamil-049 from the box style, one letter patched from Tamil Bible, a line break, an &amp; entity.
    'ppt/slides/slide2.xml': slide(box(tam049,
      '<a:p><a:r><a:rPr lang="en-US"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>J</a:t></a:r>' +
      '<a:r><a:rPr lang="en-US"><a:latin typeface="Tamil Bible"/></a:rPr><a:t>yp</a:t></a:r><a:r><a:rPr lang="en-US"/><a:t>­ úLhÏm</a:t></a:r>' +
      '<a:br/><a:r><a:rPr/><a:t>Tôj§Wú</a:t></a:r><a:r><a:rPr/><a:t>]</a:t></a:r></a:p>')),
    // Second: plain Unicode in Calibri, plus a lone number (dropped).
    'ppt/slides/slide1.xml': slide(box('', '<a:p><a:r><a:rPr><a:latin typeface="Calibri"/></a:rPr><a:t>Praise &amp; worship</a:t></a:r></a:p><a:p><a:r><a:t>12</a:t></a:r></a:p>')),
    'ppt/slides/slide3.xml': slide(box(tam049, '<a:p><a:r><a:t>U¨</a:t></a:r></a:p>'), true)
  })
  const slides = extractSlides(pptx)
  assert.deepEqual(slides, [
    { n: 1, lines: ['ஒலி கேட்கும்', 'பாத்திரனே'] },
    { n: 2, lines: ['Praise & worship'] }
  ])
})

test('Unicode Tamil in a run still named Tamil-049 is not decoded again', () => {
  const pptx = zip({
    'ppt/slides/slide1.xml': slide(box(tam049, '<a:p><a:r><a:t>தனெ்று நேசரே</a:t></a:r></a:p>'))
  })
  assert.deepEqual(extractSlides(pptx), [{ n: 1, lines: ['தென்று நேசரே'] }])
})

// ---------- lyrics search ----------

const corpus = [
  { number: '10', slides: [
    { n: 1, lines: ['துதித்துப் பாடப் பாத்திரமே', 'துங்கவன் இயேசுவின் நாமமதே'] },
    { n: 2, lines: ['துதிகளின் மத்தியில் வாசம் செய்யும்', 'தூயனை நேயமாய் ஸ்தோத்தரிப்போமே'] },
    { n: 3, lines: ['ஆகா அற்புதமே அவர் நடத்துதலே', 'ஆனந்தமே பரமானந்தமே'] }
  ] },
  { number: '20', slides: [
    { n: 1, lines: ['தேவனே ஸ்தோத்திரம் இயேசுவே ஸ்தோத்திரம்'] },
    { n: 2, lines: ['உம்மைப் போல் ஒருவரும் இல்லையே', 'உமக்கு நிகர் யாருமில்லை'] }
  ] },
  { number: '30', slides: [
    { n: 1, lines: ['அற்புதம் செய்யும் தேவன்'] },
    { n: 4, lines: ['அவர் நடத்துதல் அதிசயம்'] }
  ] }
]

test('finds a song from a line in the middle of it, typed loosely', () => {
  const idx = new LyricsIndex(corpus)
  const r = idx.search('aaga arputhame avar nadathuthale')
  const best = [...r].sort((a, b) => b[1].score - a[1].score)[0]
  assert.equal(best[0], '10')
  assert.equal(best[1].slide, 3)
  assert.equal(best[1].line, 0)
  assert.deepEqual(best[1].words, [0, 1, 2, 3])
})

test('a phrase across two lines of a slide still matches', () => {
  const r = new LyricsIndex(corpus).search('vaasam seiyum thooyanai')
  assert.equal([...r].sort((a, b) => b[1].score - a[1].score)[0][0], '10')
})

test('Tamil script queries work too', () => {
  const r = new LyricsIndex(corpus).search('ஒருவரும் இல்லையே')
  assert.equal([...r].sort((a, b) => b[1].score - a[1].score)[0][0], '20')
})

test('spacing differences: words typed together', () => {
  const r = new LyricsIndex(corpus).search('ummaipol oruvarum')
  assert.equal([...r].sort((a, b) => b[1].score - a[1].score)[0][0], '20')
})

test('numbers and too-short queries do not search lyrics', () => {
  const idx = new LyricsIndex(corpus)
  assert.equal(idx.search('10').size, 0)
  assert.equal(idx.search('mal 5').size, 0)
  assert.equal(idx.search('av').size, 0)
})

test('highlightLine marks the matched words, keeping separators', () => {
  assert.deepEqual(highlightLine('ஆகா அற்புதமே, அவர்', [1]), [
    { text: 'ஆகா', hit: false }, { text: ' ', hit: false }, { text: 'அற்புதமே', hit: true },
    { text: ', ', hit: false }, { text: 'அவர்', hit: false }
  ])
})

test('title search also matches the Tamil name in another spelling', () => {
  const engine = new SongSearch([
    { number: '1', name: 'Aanantha Thuthi Oli Kaekum', alias: '', language: 'tamil', tamilName: 'ஆனந்த துதி ஒலி கேட்கும்' },
    { number: '2', name: 'Ummai Pol', alias: '', language: 'tamil', tamilName: 'உம்மைப் போல் யாருண்டு' }
  ])
  assert.equal(engine.search('yaarundu')[0]?.item.number, '2')
})
