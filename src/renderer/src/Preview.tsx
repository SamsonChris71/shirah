import { useEffect, useRef } from 'react'
import { SONG_REPO } from '../../shared/config.ts'
import { highlightLine } from '../../shared/search/lyrics.ts'
import type { LyricsStatus, Song, SongLyrics } from '../../shared/types.ts'
import { api } from './api.ts'
import { ago, fullDate } from './format.ts'
import type { SongHit } from './hits.ts'
import { categoryStyle } from './category.ts'
import { Icon } from './Icon.tsx'

const MOD = api.platform === 'darwin' ? '⌘' : 'Ctrl'

/**
 * The highlighted song, before it goes on the screen: its details, when it was
 * last sung, and its lyrics, scrolled to the slide that matched the search.
 */
export function Preview({ hit, lyrics, lyricsStatus, favourite, lastPlayed, yearCount, inSetlist, version, onPresent, onAdd, onFavourite }: {
  hit: SongHit | null
  lyrics: SongLyrics | undefined
  lyricsStatus: LyricsStatus | null
  favourite: boolean
  lastPlayed: number | undefined
  yearCount: number
  inSetlist: boolean
  version: string
  onPresent(s: Song): void
  onAdd(s: Song): void
  onFavourite(s: Song): void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const matched = hit?.lyric?.slideIndex ?? -1

  // Show the slide that matched; otherwise start at the top.
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const el = matched >= 0 ? box.querySelector<HTMLElement>(`[data-slide-index="${matched}"]`) : null
    if (el) box.scrollTop = el.offsetTop - box.offsetTop - 12
    else box.scrollTop = 0
  }, [hit?.item.number, matched])

  if (!hit) {
    return (
      <aside className="panel preview">
        <div className="panel-empty">
          <Icon name="music" className="panel-empty-icon" />
          <div>Choose a song to see its lyrics.</div>
        </div>
      </aside>
    )
  }

  const s = hit.item
  const slides = lyrics?.slides ?? []
  const reportUrl = `https://github.com/${SONG_REPO.owner}/${SONG_REPO.repo}/issues/new?` + new URLSearchParams({
    title: `Song ${s.number} (${s.name}): problem in the slides`,
    body: [
      `**Song:** ${s.number} · ${s.name}${s.tamilName ? ` · ${s.tamilName}` : ''}`,
      `**Slide number(s):** ${hit.lyric ? hit.lyric.slide : ''}`,
      '**What is wrong:** (spelling, missing verse, wrong order, wrong song…)',
      '',
      '',
      `_Reported from Shirah ${version ? `v${version}` : ''}_`
    ].join('\n')
  }).toString()

  return (
    <aside className="panel preview" aria-label="Song preview">
      <div className="preview-head">
        <div className="preview-top">
          <span className="preview-num">{s.number}</span>
          <div className="preview-actions">
            <button
              className={`tool-btn ${favourite ? 'fav-on' : ''}`}
              onClick={() => onFavourite(s)}
              data-tip={favourite ? `Remove from favourites (${MOD}+D)` : `Add to favourites (${MOD}+D)`}
              aria-pressed={favourite}
              aria-label="Favourite"
            >
              <Icon name="star" />
            </button>
            <button className="tool-btn" onClick={() => api.openReport(reportUrl)} data-tip="Report a problem in these slides" aria-label="Report a problem">
              <Icon name="flag" />
            </button>
          </div>
        </div>
        <h2 className="preview-name">{s.name}</h2>
        {s.tamilName && <div className="preview-tamil">{s.tamilName}</div>}
        {s.alias && <div className="preview-alias">Also known as {s.alias}</div>}
        <div className="preview-pills">
          {s.chord && <span className="pill chord" title="Key">{s.chord}</span>}
          <span className="pill cat" style={categoryStyle(s.category)} title="Category">{s.category}</span>
          {s.language && s.language !== s.category && <span className="pill" title="Language">Sung in {s.language}</span>}
          {slides.length > 0 && <span className="pill">{slides.length} slide{slides.length === 1 ? '' : 's'}</span>}
        </div>
        <div className="preview-stats">
          <Icon name="clock" />
          {lastPlayed
            ? <span>Last sung <strong title={fullDate(lastPlayed)}>{ago(lastPlayed)}</strong>{yearCount > 1 ? ` · ${yearCount} times this year` : ''}</span>
            : <span>Not sung from this computer yet</span>}
        </div>
        <div className="preview-buttons">
          <button className="primary-btn" onClick={() => onPresent(s)} disabled={!s.hasSlides}>
            <Icon name="play" /> Present <kbd>Enter</kbd>
          </button>
          <button className="ghost-btn" onClick={() => onAdd(s)} disabled={!s.hasSlides}>
            <Icon name={inSetlist ? 'check' : 'plus'} /> {inSetlist ? 'Add again' : 'Add to service'} <kbd>{MOD}</kbd><kbd>Enter</kbd>
          </button>
        </div>
      </div>

      {hit.lyric && (
        <div className="preview-jump">
          {api.platform === 'win32' && hit.lyric.slide > 1 ? (
            <>Found on <strong>slide {hit.lyric.slide}</strong>. PowerPoint opens on that slide; press <kbd>Shift</kbd> <kbd>F5</kbd> to present from there.</>
          ) : (
            <>Found on <strong>slide {hit.lyric.slide}</strong>. In the slideshow, type <kbd>{hit.lyric.slide}</kbd> <kbd>Enter</kbd> to go straight there.</>
          )}
        </div>
      )}

      <div className="preview-lyrics" ref={scroller}>
        {!s.hasSlides ? (
          <div className="panel-empty small">This song has no slides yet.</div>
        ) : !lyrics ? (
          <div className="panel-empty small">
            {lyricsStatus && !lyricsStatus.ready && lyricsStatus.total
              ? `Reading lyrics… ${lyricsStatus.done} of ${lyricsStatus.total}`
              : lyricsStatus?.ready ? 'No lyrics could be read from these slides.' : 'Reading lyrics…'}
          </div>
        ) : !slides.length ? (
          <div className="panel-empty small">No text could be read from these slides.</div>
        ) : (
          slides.map((sl, i) => (
            <div key={sl.n} className={`slide ${i === matched ? 'matched' : ''}`} data-slide-index={i}>
              <div className="slide-n">{sl.n}</div>
              <div className="slide-lines">
                {sl.lines.map((line, li) => (
                  <div key={li} className="slide-line">
                    {i === matched && li === hit.lyric!.line
                      ? highlightLine(line, hit.lyric!.words).map((p, k) => (p.hit ? <mark key={k}>{p.text}</mark> : <span key={k}>{p.text}</span>))
                      : line}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
