import { compareNumbers, type SearchHit } from '../../shared/search/engine.ts'
import type { LyricMatch } from '../../shared/search/lyrics.ts'
import { tokenize } from '../../shared/search/phonetic.ts'
import type { Song, SongLyrics } from '../../shared/types.ts'

/** A search result: found by its title, or by a line of its lyrics. */
export interface SongHit extends SearchHit<Song> {
  lyric?: LyricMatch & { text: string }
}

/**
 * Title and lyric results in one list. A song found both ways keeps whichever
 * scored higher; the lyric line is shown only when the lyrics are why it is
 * there. One-word queries lean on titles (a single word is in many songs).
 */
export function mergeHits(
  query: string,
  titleHits: SearchHit<Song>[],
  lyricHits: Map<string, LyricMatch>,
  songs: Map<string, Song>,
  lyrics: Map<string, SongLyrics>
): SongHit[] {
  if (!lyricHits.size) return titleHits
  const words = tokenize(query).codes.filter(Boolean).length
  const weight = words >= 2 ? 1 : 0.8
  const out = new Map<string, SongHit>()
  for (const h of titleHits) out.set(h.item.number, h)
  for (const [number, m] of lyricHits) {
    const song = songs.get(number)
    const text = lyrics.get(number)?.slides[m.slideIndex]?.lines[m.line]
    if (!song || text === undefined) continue
    const score = m.score * weight
    const cur = out.get(number)
    if (!cur) out.set(number, { item: song, score, nameMatches: [], lyric: { ...m, text } })
    else if (score > cur.score + 0.02) out.set(number, { ...cur, score, lyric: { ...m, text } })
  }
  return [...out.values()].sort((a, b) => b.score - a.score || compareNumbers(a.item.number, b.item.number))
}
