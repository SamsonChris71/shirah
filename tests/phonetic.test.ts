import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boundedLevenshtein, canonicalWord } from '../src/shared/search/phonetic.ts'
import { SongSearch, compareNumbers } from '../src/shared/search/engine.ts'

const same = (...words: string[]) => {
  const codes = words.map(canonicalWord)
  assert.ok(codes.every((c) => c === codes[0]), `${words.join(' / ')} → ${codes.join(' / ')}`)
}
const differ = (a: string, b: string) => assert.notEqual(canonicalWord(a), canonicalWord(b), `${a} vs ${b}`)

test('ழ, aspiration and retroflex collapse: Tamil = Thamizh = Thamil = Tamizh', () => same('Tamil', 'Thamizh', 'Thamil', 'Tamizh'))
test('a genuinely different word stays distinct', () => differ('Tamil', 'Tamal'))
test('double consonants', () => {
  same('Vanakkam', 'Vanakam', 'Wanakkam')
  same('Enna', 'Ena')
  same('Eppadi', 'Epadi')
  same('Sollu', 'Solu')
})
test('voicing pairs', () => {
  same('padi', 'pati', 'paadi')
  same('Sappadu', 'Chappadu')
  same('Raja', 'Rasa')
})
test('vowel length and quality', () => {
  same('Eruku', 'Iruku')
  same('Naan', 'Nan')
  same('Poo', 'Pu')
  same('Kaekum', 'Kekum', 'Keekum')
  same('Paadiyae', 'Padiye', 'Paadiae')
})
test('diphthong ai kept apart from a and i', () => {
  same('Ayiram', 'Aayiram', 'Airam')
  differ('Kai', 'Ka')
  differ('Kai', 'Ki')
})
test('optional trailing u', () => {
  same('veedu', 'veed')
  same('naalu', 'naal')
})
test('glides and borrowed clusters', () => {
  same('Vummai', 'Ummai')
  same('Sthothiram', 'Thothiram', 'Stothiram')
  same('Yesu', 'Yaesu', 'Iyesu', 'Esu', 'Jesus')
  same('Siyon', 'Zion', 'Seeyon')
  same('Allaeluya', 'Hallelujah', 'Alleluia')
})
test('bounded Levenshtein', () => {
  assert.equal(boundedLevenshtein('kitten', 'sitting', 5), 3)
  assert.equal(boundedLevenshtein('abc', 'abc', 0), 0)
  assert.ok(boundedLevenshtein('abcdef', 'uvwxyz', 2) > 2)
})

const songs = [
  { number: '1', name: 'Aanantha Thuthi Oli Kaekum', alias: '', language: 'tamil' },
  { number: '3', name: 'Koda Kodi Sthothiram Paadi', alias: '', language: 'tamil' },
  { number: '4', name: 'Appa Naan Vummai Parkirane', alias: '', language: 'tamil' },
  { number: '5', name: 'Thuthipom Allaeluya Paadi', alias: '', language: 'tamil' },
  { number: '45', name: 'Allaeluya Kartharaiyae Yaegamai Thuthiyungal', alias: '', language: 'tamil' },
  { number: '50', name: 'Nandriyal Paadiduvom', alias: '', language: 'tamil' },
  { number: '152', name: 'Yaesuvodu Sernthiruppathenna Baakiyam', alias: 'Yaesu Odu Sernthiruppathenna Baakiyam', language: 'tamil' },
  { number: '631', name: 'Yaesu Nallavar', alias: '', language: 'tamil' },
  { number: 'MAL5', name: 'Athuma Santhosham Kondaananippan', alias: '', language: 'malayalam' }
]
const ss = new SongSearch(songs)
const top = (q: string, lang?: string) => ss.search(q, { language: lang })[0]?.item.number

test('number search: exact first, then other series, then prefixes', () => {
  assert.deepEqual(ss.search('5').map((h) => h.item.number), ['5', 'MAL5', '50'])
  assert.equal(top('45'), '45')
  assert.equal(top('mal5'), 'MAL5')
  assert.equal(top('MAL 5'), 'MAL5')
  assert.equal(ss.search('mal5').length, 1)
})
test('phonetic name search', () => {
  assert.equal(top('anantha thuthi'), '1')
  assert.equal(top('aanandha thudhi oli kekum'), '1')
  assert.equal(top('appa nan ummai'), '4')
  assert.equal(top('jesus nallavar'), '631')
  assert.equal(top('hallelujah kartharai'), '45')
})
test('partial last word matches while typing', () => {
  assert.equal(top('aanan'), '1')
  assert.equal(top('koda ko'), '3')
})
test('spacing differences', () => {
  assert.equal(top('kodakodi'), '3')
  assert.equal(top('yaesu odu sernth'), '152')
})
test('alias field is searched', () => assert.equal(top('yesu odu'), '152'))
test('language filter', () => {
  assert.equal(top('5', 'malayalam'), 'MAL5')
  assert.equal(ss.search('', { language: 'malayalam' }).length, 1)
})
test('empty query lists everything in natural number order', () => {
  assert.deepEqual(ss.search('').map((h) => h.item.number), ['1', '3', '4', '5', '45', '50', '152', '631', 'MAL5'])
})
test('compareNumbers', () => {
  assert.ok(compareNumbers('2', '10') < 0)
  assert.ok(compareNumbers('999', 'MAL1') < 0)
  assert.ok(compareNumbers('MAL2', 'MAL10') < 0)
})
test('highlight indices point at matched name words', () => {
  assert.deepEqual(ss.search('thuthi oli')[0].nameMatches.sort(), [1, 2])
})
