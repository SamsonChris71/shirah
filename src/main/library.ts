import { app } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Library } from '../shared/types.ts'

/** Favourites, play history and the service setlist: this operator's, on this computer. */

const MAX_PLAYS = 20_000
const file = () => join(app.getPath('userData'), 'library.json')

const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

export function loadLibrary(): Library {
  try {
    const d = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Library>
    return sanitize(d)
  } catch {
    return { favourites: [], plays: [], setlist: [] }
  }
}

export function saveLibrary(lib: unknown): void {
  const clean = sanitize(lib as Partial<Library>)
  try {
    const tmp = file() + '.tmp'
    writeFileSync(tmp, JSON.stringify(clean))
    renameSync(tmp, file())
  } catch { /* keep going; the next change saves again */ }
}

function sanitize(d: Partial<Library> | null | undefined): Library {
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  return {
    favourites: [...new Set(arr<unknown>(d?.favourites).map(str).filter(Boolean))],
    plays: arr<{ number?: unknown; at?: unknown }>(d?.plays)
      .map((p) => ({ number: str(p?.number), at: Number(p?.at) }))
      .filter((p) => p.number && Number.isFinite(p.at))
      .slice(-MAX_PLAYS),
    setlist: arr<{ id?: unknown; number?: unknown; played?: unknown }>(d?.setlist)
      .map((s) => ({ id: str(s?.id), number: str(s?.number), played: s?.played === true }))
      .filter((s) => s.id && s.number)
  }
}
