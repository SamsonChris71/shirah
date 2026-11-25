import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SongSearch, type SearchHit } from '../../shared/search/engine.ts'
import type { Song, SyncStatus } from '../../shared/types.ts'
import { api } from './api.ts'
import { AboutDialog, type AboutTab } from './AboutDialog.tsx'
import { Icon } from './Icon.tsx'
import { Logo } from './Logo.tsx'
import { Splash } from './Splash.tsx'
import { SongList, type SongListHandle } from './SongList.tsx'

type Theme = 'dark' | 'light'
interface Toast { id: number; kind: 'info' | 'error'; text: string }

const PRIMARY_LANGUAGE = 'tamil'
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function App() {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('')
  const [selected, setSelected] = useState(0)
  const [theme, setTheme] = useState<Theme>(api.initialTheme)
  const [toast, setToast] = useState<Toast | null>(null)
  const [about, setAbout] = useState<AboutTab | null>(null)
  const [version, setVersion] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<SongListHandle>(null)
  const lastOpen = useRef<{ number: string; at: number }>({ number: '', at: 0 })

  // ---- sync status + song list
  useEffect(() => {
    void api.syncStatus().then(setStatus)
    const offStatus = api.onSyncStatus(setStatus)
    const offChanged = api.onSongsChanged(() => void api.listSongs().then(setSongs))
    const offAbout = api.onShowAbout((tab) => setAbout(tab))
    void api.version().then(setVersion)
    return () => { offStatus(); offChanged(); offAbout() }
  }, [])
  const ready = !!status?.finished
  useEffect(() => {
    if (ready && !songs) void api.listSongs().then(setSongs)
  }, [ready, songs])

  // ---- search (synchronous, every keystroke)
  const engine = useMemo(() => (songs ? new SongSearch(songs) : null), [songs])
  const allHits = useMemo<SearchHit<Song>[]>(() => (engine ? engine.search(query) : []), [engine, query])
  const languages = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of songs ?? []) counts.set(s.language, 0)
    for (const h of allHits) counts.set(h.item.language, (counts.get(h.item.language) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) =>
      a[0] === PRIMARY_LANGUAGE ? -1 : b[0] === PRIMARY_LANGUAGE ? 1 : a[0].localeCompare(b[0]))
  }, [songs, allHits])
  const hits = useMemo(() => (language ? allHits.filter((h) => h.item.language === language) : allHits), [allHits, language])

  useEffect(() => { setSelected(0); listRef.current?.scrollToTop() }, [query, language])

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

  const open = useCallback(async (song: Song) => {
    if (!song.hasSlides) {
      showToast('error', `Song ${song.number} has no slides yet.`)
      return
    }
    const now = Date.now()
    if (lastOpen.current.number === song.number && now - lastOpen.current.at < 1500) return // double click
    lastOpen.current = { number: song.number, at: now }
    showToast('info', `Opening ${song.number} · ${song.name}`)
    const r = await api.openSong(song.number)
    if (!r.ok) showToast('error', r.message ?? 'Could not open the slides.', 6000)
  }, [showToast])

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
      const page = Math.max(1, (listRef.current?.visibleRows() ?? 10) - 1)
      const move = (by: number) => {
        e.preventDefault()
        setSelected((cur) => {
          const n = Math.max(0, Math.min(hits.length - 1, cur + by))
          listRef.current?.ensureVisible(n)
          return n
        })
      }
      switch (e.key) {
        case 'ArrowDown': return move(1)
        case 'ArrowUp': return move(-1)
        case 'PageDown': return move(page)
        case 'PageUp': return move(-page)
        case 'Enter': {
          const h = hits[selected]
          if (h) { e.preventDefault(); void open(h.item) }
          return
        }
        case 'Escape':
          e.preventDefault()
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
  }, [songs, hits, selected, open, about])

  const closeAbout = useCallback(() => { setAbout(null); inputRef.current?.focus() }, [])

  if (!songs) return <Splash status={status} />
  // First boot without internet (or the download failed): nothing to search yet.
  if (!songs.length) return <Splash status={status} empty />

  const searching = query.trim().length > 0
  const total = languages.reduce((n, [, c]) => n + c, 0)
  const syncing = !status!.finished || status!.state === 'skipped'

  return (
    <div className="app">
      <header className="titlebar">
        <button className="brand" onClick={() => setAbout('about')} title="About Shirah">
          <Logo size={34} className="brand-logo" />
          <span className="brand-text">
            <span className="brand-name">Shirah</span>
            <span className="brand-tag">Songs of Zion</span>
          </span>
        </button>
        <div className="titlebar-actions">
          <SyncChip status={status!} />
          <div className="toolbar-group" role="toolbar" aria-label="App actions">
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
            placeholder="Search by song name or number…"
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
            <button role="tab" aria-selected={!language} className={`chip ${!language ? 'on' : ''}`} onClick={() => setLanguage('')}>
              All <span className="chip-count">{total}</span>
            </button>
            {languages.map(([lang, count]) => (
              <button
                key={lang}
                role="tab"
                aria-selected={language === lang}
                className={`chip ${language === lang ? 'on' : ''}`}
                onClick={() => setLanguage(language === lang ? '' : lang)}
              >
                {cap(lang)} <span className="chip-count">{count}</span>
              </button>
            ))}
          </div>
          <div className="result-count">
            {searching ? `${hits.length} match${hits.length === 1 ? '' : 'es'}` : `${hits.length} songs`}
          </div>
        </div>

        {hits.length ? (
          <SongList
            ref={listRef}
            hits={hits}
            selected={selected}
            primaryLanguage={PRIMARY_LANGUAGE}
            onSelect={setSelected}
            onOpen={(s) => void open(s)}
          />
        ) : (
          <div className="empty">
            <Icon name="search" className="empty-icon" />
            <div className="empty-title">No songs match “{query.trim()}”</div>
            <div className="empty-sub">Try fewer words, or the song number.</div>
          </div>
        )}
      </main>

      <footer className="statusbar">
        <span className="status-left">
          <Icon name="music" />
          {songs.length.toLocaleString()} songs in the library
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

      {toast && (
        <div key={toast.id} className={`toast ${toast.kind}`} role="status">
          <Icon name={toast.kind === 'error' ? 'alert' : 'play'} />
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  )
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
