import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SongSearch, type SearchHit } from '../../shared/search/engine.ts'
import { LyricsIndex } from '../../shared/search/lyrics.ts'
import type { LyricsStatus, Song, SongLyrics, SyncStatus } from '../../shared/types.ts'
import { api } from './api.ts'
import { AboutDialog, type AboutTab } from './AboutDialog.tsx'
import { Nativity, SantaHat, Snowfall } from './Christmas.tsx'
import { mergeHits, type SongHit } from './hits.ts'
import { Icon } from './Icon.tsx'
import { Logo } from './Logo.tsx'
import { Preview } from './Preview.tsx'
import { Sidebar, type SideTab } from './Sidebar.tsx'
import { Splash } from './Splash.tsx'
import { UpdateBanner, useUpdateStatus } from './UpdateBanner.tsx'
import { SongList, type SongListHandle } from './SongList.tsx'
import { useLibrary } from './useLibrary.ts'
import { currentSeason } from './season.ts'

type Theme = 'dark' | 'light'
type Drawer = 'left' | 'right' | null
interface Toast { id: number; kind: 'info' | 'error'; text: string }

const PRIMARY_CATEGORY = 'Tamil'
const MOD = api.platform === 'darwin' ? '⌘' : 'Ctrl'
const SEASON = currentSeason()

export function App() {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [lyrics, setLyrics] = useState<SongLyrics[] | null>(null)
  const [lyricsStatus, setLyricsStatus] = useState<LyricsStatus | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState(0)
  const [theme, setTheme] = useState<Theme>(api.initialTheme)
  const [toast, setToast] = useState<Toast | null>(null)
  const update = useUpdateStatus()
  const [about, setAbout] = useState<AboutTab | null>(null)
  const [version, setVersion] = useState('')
  const [sideTab, setSideTab] = useState<SideTab>('service')
  const [drawer, setDrawer] = useState<Drawer>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<SongListHandle>(null)
  const lastOpen = useRef<{ number: string; at: number }>({ number: '', at: 0 })
  const library = useLibrary()

  // ---- sync status + song list + lyrics
  useEffect(() => {
    void api.syncStatus().then(setStatus)
    const offStatus = api.onSyncStatus(setStatus)
    const offChanged = api.onSongsChanged(() => void api.listSongs().then(setSongs))
    const offAbout = api.onShowAbout((tab) => setAbout(tab))
    const loadLyrics = (s: LyricsStatus) => {
      setLyricsStatus(s)
      if (s.ready) void api.getLyrics().then((l) => { if (l) setLyrics(l) })
    }
    void api.lyricsStatus().then(loadLyrics)
    const offLyrics = api.onLyricsStatus(loadLyrics)
    void api.version().then(setVersion)
    return () => { offStatus(); offChanged(); offAbout(); offLyrics() }
  }, [])
  const ready = !!status?.finished
  useEffect(() => {
    if (ready && !songs) void api.listSongs().then(setSongs)
  }, [ready, songs])

  const byNumber = useMemo(() => new Map((songs ?? []).map((s) => [s.number, s])), [songs])
  const lyricsByNumber = useMemo(() => new Map((lyrics ?? []).map((l) => [l.number, l])), [lyrics])

  // ---- search (synchronous, every keystroke): titles, then any line of the lyrics
  const engine = useMemo(() => (songs ? new SongSearch(songs) : null), [songs])
  const lyricIndex = useMemo(() => (lyrics?.length ? new LyricsIndex(lyrics) : null), [lyrics])
  const titleHits = useMemo<SearchHit<Song>[]>(() => (engine ? engine.search(query) : []), [engine, query])
  const lyricHits = useMemo(() => (lyricIndex ? lyricIndex.search(query) : new Map()), [lyricIndex, query])
  const allHits = useMemo<SongHit[]>(
    () => mergeHits(query, titleHits, lyricHits, byNumber, lyricsByNumber),
    [query, titleHits, lyricHits, byNumber, lyricsByNumber]
  )
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of songs ?? []) counts.set(s.category, 0)
    for (const h of allHits) counts.set(h.item.category, (counts.get(h.item.category) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) =>
      a[0] === PRIMARY_CATEGORY ? -1 : b[0] === PRIMARY_CATEGORY ? 1 : a[0].localeCompare(b[0]))
  }, [songs, allHits])
  // A category that disappeared from the song list (renamed in songs.json) stops filtering.
  const activeCategory = categories.some(([c]) => c === category) ? category : ''
  const hits = useMemo(() => (activeCategory ? allHits.filter((h) => h.item.category === activeCategory) : allHits), [allHits, activeCategory])

  useEffect(() => { setSelected(0); listRef.current?.scrollToTop() }, [query, activeCategory])

  // ---- theme
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    api.setTheme(theme)
  }, [theme])

  // ---- toast
  const showToast = useCallback((kind: Toast['kind'], text: string, ms = 2600) => {
    const id = Date.now()
    setToast({ id, kind, text })
    window.setTimeout(() => setToast((t) => (t?.id === id ? null : t)), ms)
  }, [])

  const { recordPlay, addToSetlist, toggleFavourite } = library
  const open = useCallback(async (song: Song, slide?: number) => {
    if (!song.hasSlides) {
      showToast('error', `Song ${song.number} has no slides yet.`)
      return
    }
    const now = Date.now()
    if (lastOpen.current.number === song.number && now - lastOpen.current.at < 1500) return // double click
    lastOpen.current = { number: song.number, at: now }
    showToast('info', `Opening ${song.number} · ${song.name}`)
    const r = await api.openSong(song.number, slide)
    if (!r.ok) showToast('error', r.message ?? 'Could not open the slides.', 6000)
    else {
      if (r.message) showToast('info', r.message, 7000)
      recordPlay(song.number)
    }
  }, [showToast, recordPlay])

  const addToService = useCallback((song: Song) => {
    if (!song.hasSlides) { showToast('error', `Song ${song.number} has no slides yet.`); return }
    addToSetlist(song.number)
    setSideTab('service')
    showToast('info', `Added to the service: ${song.number} · ${song.name}`)
  }, [addToSetlist, showToast])

  const favourite = useCallback((song: Song) => {
    const on = toggleFavourite(song.number)
    showToast('info', on ? `Added to favourites: ${song.number} · ${song.name}` : `Removed from favourites: ${song.number}`)
  }, [toggleFavourite, showToast])

  const nextInService = library.lib.setlist.find((i) => !i.played)
  const presentNext = useCallback(() => {
    const song = nextInService ? byNumber.get(nextInService.number) : undefined
    if (song) void open(song)
    else showToast('info', library.lib.setlist.length ? 'Every song in the service has been presented.' : `The service list is empty. Add songs with ${MOD}+Enter.`)
  }, [nextInService, byNumber, open, showToast, library.lib.setlist.length])

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (e.key === 'F1') { e.preventDefault(); setAbout((t) => (t === 'about' ? null : 'about')); return }
      if (mod && e.key === '/') { e.preventDefault(); setAbout((t) => (t === 'shortcuts' ? null : 'shortcuts')); return }
      if (about) {
        if (e.key === 'Escape') { e.preventDefault(); setAbout(null); inputRef.current?.focus() }
        return
      }
      const input = inputRef.current
      if (!input || !songs) return
      if (mod && (e.key === 'k' || e.key === 'f' || e.key === 'l')) {
        e.preventDefault(); input.focus(); input.select(); return
      }
      // Service plan: F5 (or Ctrl+Shift+Enter) presents the next song; Ctrl+Enter queues the highlighted one.
      if (e.key === 'F5' || (mod && e.shiftKey && e.key === 'Enter')) { e.preventDefault(); presentNext(); return }
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        const h = hits[selected]
        if (h) addToService(h.item)
        return
      }
      if (mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault()
        const h = hits[selected]
        if (h) favourite(h.item)
        return
      }
      if (mod && (e.key === '1' || e.key === '2' || e.key === '3')) {
        e.preventDefault()
        setSideTab((['service', 'favourites', 'history'] as const)[Number(e.key) - 1])
        return
      }
      const page = Math.max(1, (listRef.current?.visibleRows() ?? 10) - 1)
      const move = (by: number) => {
        e.preventDefault()
        setSelected((cur) => {
          const n = Math.max(0, Math.min(hits.length - 1, cur + by))
          listRef.current?.ensureVisible(n)
          return n
        })
      }
      // Lists in the side panels keep their own keys (Space, Tab) when focused.
      const inPanel = document.activeElement instanceof HTMLElement && !!document.activeElement.closest('.panel')
      switch (e.key) {
        case 'ArrowDown': return move(1)
        case 'ArrowUp': return move(-1)
        case 'PageDown': return move(page)
        case 'PageUp': return move(-page)
        case 'Enter': {
          if (inPanel) return
          const h = hits[selected]
          if (h) { e.preventDefault(); void open(h.item, h.lyric?.slide) }
          return
        }
        case 'Escape':
          e.preventDefault()
          if (drawer) { setDrawer(null); return }
          setQuery('')
          input.focus()
          return
      }
      // Typing anywhere goes into the search box.
      if (document.activeElement !== input && !mod && !e.altKey && (e.key.length === 1 || e.key === 'Backspace')) {
        input.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [songs, hits, selected, open, about, presentNext, addToService, favourite, drawer])

  const closeAbout = useCallback(() => { setAbout(null); inputRef.current?.focus() }, [])

  /** Opens a search result; one found by its lyrics starts on the matching slide. */
  const openHit = useCallback((s: Song) => {
    void open(s, hits.find((h) => h.item.number === s.number)?.lyric?.slide)
  }, [hits, open])

  if (!songs) return <Splash status={status} />
  // First boot without internet (or the download failed): nothing to search yet.
  if (!songs.length) return <Splash status={status} empty />

  const searching = query.trim().length > 0
  const total = categories.reduce((n, [, c]) => n + c, 0)
  const syncing = !status!.finished || status!.state === 'skipped'
  const current = hits[selected] ?? null
  const currentNumber = current?.item.number ?? ''
  const lyricCount = searching ? hits.filter((h) => h.lyric).length : 0

  return (
    <div className="app">
      {SEASON === 'christmas' && <Snowfall />}
      <header className="titlebar">
        <div className="titlebar-left">
          <button className="brand" onClick={() => setAbout('about')} title="About Shirah">
            <span className="brand-mark">
              <Logo size={34} className="brand-logo" />
              {SEASON === 'christmas' && <SantaHat className="brand-hat" />}
            </span>
            <span className="brand-text">
              <span className="brand-name">Shirah</span>
              <span className="brand-tag">{SEASON === 'christmas' ? 'Merry Christmas' : 'Songs of Zion'}</span>
            </span>
          </button>
          <button
            className={`tool-btn drawer-toggle left ${drawer === 'left' ? 'on' : ''}`}
            onClick={() => setDrawer((d) => (d === 'left' ? null : 'left'))}
            data-tip="Service, favourites, history"
            aria-label="Show service plan"
          >
            <Icon name="panelLeft" />
          </button>
        </div>
        <div className="titlebar-actions">
          <SyncChip status={status!} />
          <div className="toolbar-group" role="toolbar" aria-label="App actions">
            <button
              className={`tool-btn drawer-toggle right ${drawer === 'right' ? 'on' : ''}`}
              onClick={() => setDrawer((d) => (d === 'right' ? null : 'right'))}
              data-tip="Song preview"
              aria-label="Show song preview"
            >
              <Icon name="panelRight" />
            </button>
            <button
              className={`tool-btn ${syncing ? 'spinning' : ''}`}
              onClick={() => api.retrySync()}
              disabled={syncing}
              data-tip="Check for song updates"
              aria-label="Check for song updates"
            >
              <Icon name="refresh" />
            </button>
            <button
              className="tool-btn"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              data-tip={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              aria-label="Toggle theme"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <button className="tool-btn" onClick={() => setAbout('settings')} data-tip="Settings" aria-label="Settings">
              <Icon name="settings" />
            </button>
            <button className="tool-btn" onClick={() => setAbout('shortcuts')} data-tip="Keyboard shortcuts" aria-label="Keyboard shortcuts">
              <Icon name="keyboard" />
            </button>
            <button className="tool-btn" onClick={() => setAbout('about')} data-tip="About Shirah" aria-label="About Shirah">
              <Icon name="info" />
            </button>
          </div>
        </div>
      </header>

      <div className={`workspace ${drawer ? `drawer-${drawer}` : ''}`}>
        {drawer && <div className="drawer-backdrop" onMouseDown={() => setDrawer(null)} />}

        <div className="col-left">
          <Sidebar tab={sideTab} onTab={setSideTab} library={library} songs={byNumber} onPresent={(s) => void open(s)} />
        </div>

        <main className="content">
          <div className="search">
            <Icon name="search" className="search-icon" />
            <input
              ref={inputRef}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Song name, number, or any line of the lyrics…"
              aria-label="Search songs"
            />
            {query ? (
              <button className="search-clear" onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label="Clear search">
                <Icon name="x" />
              </button>
            ) : (
              <span className="search-hint"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> present</span>
            )}
          </div>

          <div className="toolbar">
            <div className="chips" role="tablist">
              <button role="tab" aria-selected={!activeCategory} className={`chip ${!activeCategory ? 'on' : ''}`} onClick={() => setCategory('')}>
                All <span className="chip-count">{total}</span>
              </button>
              {categories.map(([cat, count]) => (
                <button
                  key={cat}
                  role="tab"
                  aria-selected={activeCategory === cat}
                  className={`chip ${activeCategory === cat ? 'on' : ''}`}
                  onClick={() => setCategory(activeCategory === cat ? '' : cat)}
                >
                  {cat} <span className="chip-count">{count}</span>
                </button>
              ))}
            </div>
            <div className="result-count">
              {searching
                ? `${hits.length} match${hits.length === 1 ? '' : 'es'}${lyricCount ? ` · ${lyricCount} in lyrics` : ''}`
                : `${hits.length} songs`}
            </div>
          </div>

          {hits.length ? (
            <SongList
              ref={listRef}
              hits={hits}
              selected={selected}
              favourites={library.favourites}
              primaryCategory={PRIMARY_CATEGORY}
              onSelect={setSelected}
              onOpen={openHit}
            />
          ) : (
            <div className="empty">
              <Icon name="search" className="empty-icon" />
              <div className="empty-title">No songs match “{query.trim()}”</div>
              <div className="empty-sub">
                {lyricIndex ? 'Try fewer words, the song number, or another line you heard.' : 'Try fewer words, or the song number.'}
              </div>
            </div>
          )}
        </main>

        <div className="col-right">
          <Preview
            hit={current}
            lyrics={current ? lyricsByNumber.get(currentNumber) : undefined}
            lyricsStatus={lyricsStatus}
            favourite={library.favourites.has(currentNumber)}
            lastPlayed={library.lastPlayed.get(currentNumber)}
            yearCount={library.yearCounts.get(currentNumber) ?? 0}
            inSetlist={library.lib.setlist.some((i) => i.number === currentNumber)}
            version={version}
            onPresent={openHit}
            onAdd={addToService}
            onFavourite={favourite}
          />
        </div>
      </div>

      <footer className="statusbar">
        {SEASON === 'christmas' && <Nativity />}
        <span className="status-left">
          <Icon name="music" />
          {songs.length.toLocaleString()} songs in the library
          <span className="status-sep">·</span>
          <LyricsChip status={lyricsStatus} indexed={!!lyricIndex} />
          {version && <span className="status-sep">·</span>}
          {version && <span>v{version}</span>}
        </span>
        <button className="made-with-link" onClick={() => setAbout('about')}>
          Made with <span className="heart" aria-label="love">❤️</span> by <strong>ETZM Media Team</strong>
        </button>
      </footer>

      {about && (
        <AboutDialog tab={about} version={version} songCount={songs.length} onTab={setAbout} onClose={closeAbout} />
      )}

      <UpdateBanner status={update} />

      {toast && (
        <div key={toast.id} className={`toast ${toast.kind}`} role="status">
          <Icon name={toast.kind === 'error' ? 'alert' : 'play'} />
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  )
}

function LyricsChip({ status, indexed }: { status: LyricsStatus | null; indexed: boolean }) {
  if (indexed) return <span title="Type any line of a song to find it">Lyrics search on</span>
  if (status && status.total && !status.ready) return <span>Reading lyrics… {status.done} of {status.total}</span>
  return <span>Preparing lyrics search…</span>
}

function SyncChip({ status }: { status: SyncStatus }) {
  const busy = !status.finished || status.state === 'skipped'
  const kind = busy ? 'busy' : status.state === 'current' || status.state === 'updated' ? 'ok' : 'warn'
  const label = busy ? 'Updating…' : status.state === 'current' ? 'Up to date' : status.state === 'updated' ? 'Updated' : status.state === 'offline' ? 'Offline' : 'Not updated'
  if (kind !== 'warn') {
    return <span className={`sync-chip ${kind}`} title={status.message}><span className="dot" />{label}</span>
  }
  return (
    <button className={`sync-chip ${kind} retry`} title={`${status.message}\nClick to try again.`} onClick={() => api.retrySync()}>
      <span className="dot" />{label}
    </button>
  )
}
