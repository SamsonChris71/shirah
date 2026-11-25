import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Library, SetlistItem } from '../../shared/types.ts'
import { api } from './api.ts'

/**
 * Favourites, play history and the service setlist. Kept in the main process
 * (userData/library.json); every change is saved shortly after it is made.
 */

const EMPTY: Library = { favourites: [], plays: [], setlist: [] }
const DAY = 86_400_000
const MOST_SUNG_DAYS = 180

export interface LibraryApi {
  lib: Library
  favourites: Set<string>
  /** Latest play per song number. */
  lastPlayed: Map<string, number>
  /** Plays per song in the last 12 months. */
  yearCounts: Map<string, number>
  /** Most sung songs over the last six months, most first. */
  mostSung: { number: string; count: number }[]
  toggleFavourite(number: string): boolean
  recordPlay(number: string): void
  addToSetlist(number: string): void
  removeFromSetlist(id: string): void
  moveSetlistItem(id: string, to: number): void
  togglePlayed(id: string): void
  clearSetlist(): void
}

const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`)

export function useLibrary(): LibraryApi {
  const [lib, setLib] = useState<Library>(EMPTY)
  const loaded = useRef(false)
  const latest = useRef(lib)
  const timer = useRef(0)

  useEffect(() => {
    void api.getLibrary().then((l) => { loaded.current = true; latest.current = l; setLib(l) })
    const flush = () => { if (timer.current) { window.clearTimeout(timer.current); api.saveLibrary(latest.current) } }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  const update = useCallback((fn: (l: Library) => Library) => {
    if (!loaded.current) return // never overwrite the saved library with the empty placeholder
    const next = fn(latest.current)
    latest.current = next
    setLib(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { timer.current = 0; api.saveLibrary(latest.current) }, 300)
  }, [])

  const favourites = useMemo(() => new Set(lib.favourites), [lib.favourites])

  const { lastPlayed, yearCounts, mostSung } = useMemo(() => {
    const now = Date.now()
    const last = new Map<string, number>()
    const year = new Map<string, number>()
    const recent = new Map<string, number>()
    for (const p of lib.plays) {
      if ((last.get(p.number) ?? 0) < p.at) last.set(p.number, p.at)
      if (now - p.at < 365 * DAY) year.set(p.number, (year.get(p.number) ?? 0) + 1)
      if (now - p.at < MOST_SUNG_DAYS * DAY) recent.set(p.number, (recent.get(p.number) ?? 0) + 1)
    }
    const most = [...recent].map(([number, count]) => ({ number, count }))
      .sort((a, b) => b.count - a.count || (last.get(b.number) ?? 0) - (last.get(a.number) ?? 0))
      .slice(0, 15)
    return { lastPlayed: last, yearCounts: year, mostSung: most }
  }, [lib.plays])

  const toggleFavourite = useCallback((number: string) => {
    const on = !latest.current.favourites.includes(number)
    update((l) => ({ ...l, favourites: on ? [...l.favourites, number] : l.favourites.filter((n) => n !== number) }))
    return on
  }, [update])

  const recordPlay = useCallback((number: string) => update((l) => {
    // Presenting a song ticks it off the setlist (its first unplayed entry).
    let ticked = false
    const setlist = l.setlist.map((i): SetlistItem => {
      if (ticked || i.played || i.number !== number) return i
      ticked = true
      return { ...i, played: true }
    })
    return { ...l, plays: [...l.plays, { number, at: Date.now() }], setlist }
  }), [update])

  const addToSetlist = useCallback((number: string) =>
    update((l) => ({ ...l, setlist: [...l.setlist, { id: newId(), number, played: false }] })), [update])
  const removeFromSetlist = useCallback((id: string) =>
    update((l) => ({ ...l, setlist: l.setlist.filter((i) => i.id !== id) })), [update])
  const moveSetlistItem = useCallback((id: string, to: number) => update((l) => {
    const from = l.setlist.findIndex((i) => i.id === id)
    if (from < 0) return l
    const list = [...l.setlist]
    const [item] = list.splice(from, 1)
    list.splice(Math.max(0, Math.min(list.length, to)), 0, item)
    return { ...l, setlist: list }
  }), [update])
  const togglePlayed = useCallback((id: string) =>
    update((l) => ({ ...l, setlist: l.setlist.map((i) => (i.id === id ? { ...i, played: !i.played } : i)) })), [update])
  const clearSetlist = useCallback(() => update((l) => ({ ...l, setlist: [] })), [update])

  return { lib, favourites, lastPlayed, yearCounts, mostSung, toggleFavourite, recordPlay, addToSetlist, removeFromSetlist, moveSetlistItem, togglePlayed, clearSetlist }
}
