import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { highlightLine } from '../../shared/search/lyrics.ts'
import type { Song } from '../../shared/types.ts'
import type { SongHit } from './hits.ts'
import { categoryStyle } from './category.ts'
import { Icon } from './Icon.tsx'

/**
 * Virtualised result list: only the rows in view are rendered, so showing all
 * songs or updating on every keystroke stays instant.
 */

const ROW = 72
const OVERSCAN = 6
const SEP = /([\s\-_/,.;:!?()'"]+)/

export interface SongListHandle {
  ensureVisible(index: number): void
  scrollToTop(): void
  visibleRows(): number
}

interface Props {
  hits: SongHit[]
  selected: number
  favourites: Set<string>
  primaryCategory: string
  onSelect(i: number): void
  onOpen(s: Song): void
}

export const SongList = forwardRef<SongListHandle, Props>(function SongList({ hits, selected, favourites, primaryCategory, onSelect, onOpen }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState(0)
  const [height, setHeight] = useState(600)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    setHeight(el.clientHeight)
    return () => ro.disconnect()
  }, [])

  useImperativeHandle(ref, () => ({
    ensureVisible(i) {
      const el = box.current
      if (!el) return
      const top = i * ROW
      if (top < el.scrollTop) el.scrollTop = top
      else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight
    },
    scrollToTop() { if (box.current) box.current.scrollTop = 0 },
    visibleRows() { return Math.floor((box.current?.clientHeight ?? 600) / ROW) }
  }), [])

  const first = Math.max(0, Math.floor(scroll / ROW) - OVERSCAN)
  const last = Math.min(hits.length, Math.ceil((scroll + height) / ROW) + OVERSCAN)
  const rows = []
  for (let i = first; i < last; i++) {
    const h = hits[i]
    rows.push(
      <Row
        key={h.item.number}
        hit={h}
        top={i * ROW}
        index={i}
        active={i === selected}
        fav={favourites.has(h.item.number)}
        badge={h.item.category !== primaryCategory}
        onSelect={onSelect}
        onOpen={onOpen}
      />
    )
  }

  return (
    <div className="list" ref={box} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} role="listbox" aria-label="Songs">
      <div className="list-inner" style={{ height: hits.length * ROW }}>{rows}</div>
    </div>
  )
})

const Row = memo(function Row({ hit, top, index, active, fav, badge, onSelect, onOpen }: {
  hit: SongHit
  top: number
  index: number
  active: boolean
  fav: boolean
  badge: boolean
  onSelect(i: number): void
  onOpen(s: Song): void
}) {
  const s = hit.item
  return (
    <div
      className={`row ${active ? 'active' : ''} ${s.hasSlides ? '' : 'no-slides'}`}
      style={{ transform: `translateY(${top}px)` }}
      role="option"
      aria-selected={active}
      onMouseMove={() => { if (!active) onSelect(index) }}
      onClick={() => { onSelect(index); onOpen(s) }}
    >
      <div className="row-num">{s.number}</div>
      <div className="row-main">
        <div className="row-name">
          {fav && <Icon name="star" className="row-fav" />}
          {highlight(s.name, hit.nameMatches)}
        </div>
        {hit.lyric ? (
          <div className="row-lyric" title={`From the lyrics, slide ${hit.lyric.slide}`}>
            <Icon name="quote" />
            <span className="row-lyric-text">
              {highlightLine(hit.lyric.text, hit.lyric.words).map((p, k) => (p.hit ? <mark key={k}>{p.text}</mark> : <span key={k}>{p.text}</span>))}
            </span>
          </div>
        ) : s.tamilName ? <div className="row-tamil">{s.tamilName}</div>
          : s.alias ? <div className="row-alias">{s.alias}</div> : null}
      </div>
      <div className="row-meta">
        {hit.lyric && <span className="pill lyric-pill" title="Found in the lyrics">Slide {hit.lyric.slide}</span>}
        {s.chord && <span className="pill chord">{s.chord}</span>}
        {badge && <span className="pill cat" style={categoryStyle(s.category)}>{s.category}</span>}
        {s.hasSlides
          ? <span className="row-go"><Icon name="play" /></span>
          : <span className="pill muted"><Icon name="slash" /> No slides</span>}
      </div>
    </div>
  )
})

function highlight(name: string, matches: number[]) {
  if (!matches.length) return name
  const set = new Set(matches)
  let tokenIndex = -1
  return name.split(SEP).map((part, i) => {
    if (!part || SEP.test(part)) return <span key={i}>{part}</span>
    tokenIndex++
    return set.has(tokenIndex) ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>
  })
}
