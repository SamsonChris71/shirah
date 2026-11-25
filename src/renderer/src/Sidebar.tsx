import { useMemo, useState } from 'react'
import type { Song } from '../../shared/types.ts'
import { api } from './api.ts'
import { dayHeading, dayKey, time } from './format.ts'
import { Icon } from './Icon.tsx'
import type { LibraryApi } from './useLibrary.ts'

export type SideTab = 'service' | 'favourites' | 'history'

const MOD = api.platform === 'darwin' ? '⌘' : 'Ctrl'
const HISTORY_LIMIT = 150

/**
 * The service plan beside the search: the setlist for today's worship, the
 * favourites and most-sung songs, and what was presented recently.
 */
export function Sidebar({ tab, onTab, library, songs, onPresent }: {
  tab: SideTab
  onTab(t: SideTab): void
  library: LibraryApi
  songs: Map<string, Song>
  onPresent(s: Song): void
}) {
  const nextId = library.lib.setlist.find((i) => !i.played)?.id
  return (
    <aside className="panel sidebar" aria-label="Service plan">
      <div className="side-tabs" role="tablist">
        <TabButton tab="service" cur={tab} onTab={onTab} icon="list" label="Service" count={library.lib.setlist.length} />
        <TabButton tab="favourites" cur={tab} onTab={onTab} icon="star" label="Favourites" />
        <TabButton tab="history" cur={tab} onTab={onTab} icon="clock" label="History" />
      </div>
      {tab === 'service'
        ? <Setlist library={library} songs={songs} nextId={nextId} onPresent={onPresent} />
        : tab === 'favourites'
          ? <Favourites library={library} songs={songs} onPresent={onPresent} />
          : <History library={library} songs={songs} onPresent={onPresent} />}
    </aside>
  )
}

function TabButton({ tab, cur, onTab, icon, label, count }: { tab: SideTab; cur: SideTab; onTab(t: SideTab): void; icon: string; label: string; count?: number }) {
  return (
    <button role="tab" aria-selected={tab === cur} className={tab === cur ? 'on' : ''} onClick={() => onTab(tab)}>
      <Icon name={icon} /> {label}
      {!!count && <span className="side-tab-count">{count}</span>}
    </button>
  )
}

function SongLine({ song, number }: { song: Song | undefined; number: string }) {
  return (
    <span className="side-song">
      <span className="side-num">{number}</span>
      <span className="side-text">
        <span className="side-name">{song?.name ?? 'Song no longer in the library'}</span>
        {song?.tamilName && <span className="side-tamil">{song.tamilName}</span>}
      </span>
    </span>
  )
}

// ---------- setlist ----------

function Setlist({ library, songs, nextId, onPresent }: { library: LibraryApi; songs: Map<string, Song>; nextId: string | undefined; onPresent(s: Song): void }) {
  const list = library.lib.setlist
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const next = list.find((i) => i.id === nextId)
  const nextSong = next ? songs.get(next.number) : undefined

  if (!list.length) {
    return (
      <div className="side-body">
        <div className="side-empty">
          <Icon name="list" className="side-empty-icon" />
          <div className="side-empty-title">Plan today's service</div>
          <p>Highlight a song and press <kbd>{MOD}</kbd><kbd>Enter</kbd> (or <strong>Add to service</strong>) to queue it here.</p>
          <p>During worship, <kbd>F5</kbd> presents the next song in the list.</p>
        </div>
      </div>
    )
  }

  const drop = (to: number) => {
    if (drag) library.moveSetlistItem(drag, to > list.findIndex((i) => i.id === drag) ? to - 1 : to)
    setDrag(null)
    setOver(null)
  }

  return (
    <div className="side-body">
      <button className="next-btn" disabled={!nextSong} onClick={() => nextSong && onPresent(nextSong)}>
        <Icon name="next" />
        <span className="next-text">
          <span className="next-label">{nextSong ? 'Present next' : 'All songs presented'}</span>
          {nextSong && <span className="next-song">{next!.number} · {nextSong.name}</span>}
        </span>
        <kbd>F5</kbd>
      </button>
      <ol className="side-list setlist" onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(null) }}>
        {list.map((item, i) => {
          const song = songs.get(item.number)
          return (
            <li
              key={item.id}
              className={`side-item ${item.played ? 'played' : ''} ${item.id === nextId ? 'next' : ''} ${drag === item.id ? 'dragging' : ''} ${over === i ? 'drop-before' : ''}`}
              draggable
              onDragStart={(e) => { setDrag(item.id); e.dataTransfer.effectAllowed = 'move' }}
              onDragEnd={() => { setDrag(null); setOver(null) }}
              onDragOver={(e) => {
                if (!drag) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                setOver(e.clientY < r.top + r.height / 2 ? i : i + 1)
              }}
              onDrop={(e) => { e.preventDefault(); if (over !== null) drop(over) }}
            >
              <span className="grip" aria-hidden="true"><Icon name="grip" /></span>
              <button
                className={`played-box ${item.played ? 'on' : ''}`}
                onClick={() => library.togglePlayed(item.id)}
                aria-label={item.played ? 'Mark as not presented' : 'Mark as presented'}
                title={item.played ? 'Presented. Click to mark as not presented.' : 'Mark as presented'}
              >
                {item.played ? <Icon name="check" /> : <span className="pos">{i + 1}</span>}
              </button>
              <button className="side-main" onClick={() => song && onPresent(song)} disabled={!song?.hasSlides} title="Present this song">
                <SongLine song={song} number={item.number} />
              </button>
              <span className="side-tools">
                <button onClick={() => library.moveSetlistItem(item.id, i - 1)} disabled={i === 0} aria-label="Move up"><Icon name="up" /></button>
                <button onClick={() => library.moveSetlistItem(item.id, i + 1)} disabled={i === list.length - 1} aria-label="Move down"><Icon name="down" /></button>
                <button onClick={() => library.removeFromSetlist(item.id)} aria-label="Remove from service"><Icon name="x" /></button>
              </span>
            </li>
          )
        })}
        {over === list.length && <li className="drop-end" aria-hidden="true" />}
      </ol>
      <div className="side-foot">
        <span>{list.filter((i) => i.played).length} of {list.length} presented</span>
        <button
          className={`link-btn ${confirmClear ? 'danger' : ''}`}
          onClick={() => { if (confirmClear) { library.clearSetlist(); setConfirmClear(false) } else setConfirmClear(true) }}
          onBlur={() => setConfirmClear(false)}
        >
          <Icon name="trash" /> {confirmClear ? 'Click again to clear' : 'Clear list'}
        </button>
      </div>
    </div>
  )
}

// ---------- favourites + most sung ----------

function Favourites({ library, songs, onPresent }: { library: LibraryApi; songs: Map<string, Song>; onPresent(s: Song): void }) {
  const favs = library.lib.favourites
  const most = library.mostSung.filter((m) => songs.has(m.number))
  return (
    <div className="side-body">
      <div className="side-section">Favourites</div>
      {favs.length ? (
        <ul className="side-list">
          {favs.map((n) => {
            const song = songs.get(n)
            return (
              <li key={n} className="side-item">
                <button className="side-main" onClick={() => song && onPresent(song)} disabled={!song?.hasSlides} title="Present this song">
                  <SongLine song={song} number={n} />
                </button>
                <span className="side-tools">
                  <button onClick={() => library.addToSetlist(n)} aria-label="Add to service" title="Add to service"><Icon name="plus" /></button>
                  <button className="fav-on" onClick={() => library.toggleFavourite(n)} aria-label="Remove from favourites" title="Remove from favourites"><Icon name="star" /></button>
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="side-hint">Star a song (<kbd>{MOD}</kbd><kbd>D</kbd>) to keep it one click away.</p>
      )}

      <div className="side-section">Most sung · last 6 months</div>
      {most.length ? (
        <ul className="side-list">
          {most.map((m) => {
            const song = songs.get(m.number)
            return (
              <li key={m.number} className="side-item">
                <button className="side-main" onClick={() => song && onPresent(song)} disabled={!song?.hasSlides} title="Present this song">
                  <SongLine song={song} number={m.number} />
                </button>
                <span className="side-count" title={`Presented ${m.count} times`}>{m.count}×</span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="side-hint">Songs you present most will appear here.</p>
      )}
    </div>
  )
}

// ---------- history ----------

function History({ library, songs, onPresent }: { library: LibraryApi; songs: Map<string, Song>; onPresent(s: Song): void }) {
  const groups = useMemo(() => {
    const plays = library.lib.plays.slice(-HISTORY_LIMIT).reverse()
    const out: { key: number; heading: string; plays: typeof plays }[] = []
    for (const p of plays) {
      const key = dayKey(p.at)
      if (out[out.length - 1]?.key !== key) out.push({ key, heading: dayHeading(p.at), plays: [] })
      out[out.length - 1].plays.push(p)
    }
    return out
  }, [library.lib.plays])

  if (!groups.length) {
    return (
      <div className="side-body">
        <div className="side-empty">
          <Icon name="clock" className="side-empty-icon" />
          <div className="side-empty-title">Nothing presented yet</div>
          <p>Every song you present is listed here, so you can bring one back quickly when it is sung again.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="side-body">
      {groups.map((g) => (
        <div key={g.key}>
          <div className="side-section">{g.heading}</div>
          <ul className="side-list">
            {g.plays.map((p) => {
              const song = songs.get(p.number)
              return (
                <li key={`${p.number}-${p.at}`} className="side-item">
                  <span className="side-time">{time(p.at)}</span>
                  <button className="side-main" onClick={() => song && onPresent(song)} disabled={!song?.hasSlides} title="Present again">
                    <SongLine song={song} number={p.number} />
                  </button>
                  <span className="side-tools">
                    <button onClick={() => library.addToSetlist(p.number)} aria-label="Add to service" title="Add to service"><Icon name="plus" /></button>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}
