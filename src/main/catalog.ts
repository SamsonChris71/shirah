import { app } from 'electron'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Song, SongEntry } from '../shared/types.ts'

/**
 * The local copy of the song repository.
 *
 * Nothing ships with the installer: the startup sync downloads songs.json and
 * every PPT into userData/songs/files on first boot, and afterwards only what
 * changed. Every file is verified against its git blob sha before it is stored,
 * and stored read-only.
 *
 *  tree:  the repository's file list (path → sha) at the last sync. It decides
 *         which songs exist, so songs deleted from the repo disappear.
 *  files: what is actually on disk (path → sha + size/mtime for a cheap check).
 */

export interface StoredFile { sha: string; size: number; mtime: number }

export interface CatalogState {
  /** Commit the tree was taken from; null until a sync has fully completed. */
  commit: string | null
  tree: Record<string, string> | null
  files: Record<string, StoredFile>
}

export const songsRoot = (): string => join(app.getPath('userData'), 'songs')
export const localFile = (path: string): string => join(songsRoot(), 'files', ...path.split('/'))
const stateFile = (): string => join(songsRoot(), 'state.json')

export function blobSha(buf: Buffer): string {
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex')
}

let stateCache: CatalogState | null = null
export function loadState(): CatalogState {
  if (!stateCache) {
    try {
      const s = JSON.parse(readFileSync(stateFile(), 'utf8')) as CatalogState
      stateCache = { commit: s.commit ?? null, tree: s.tree ?? null, files: s.files ?? {} }
    } catch {
      stateCache = { commit: null, tree: null, files: {} }
    }
  }
  return stateCache
}

export function saveState(s: CatalogState): void {
  stateCache = s
  mkdirSync(songsRoot(), { recursive: true })
  const tmp = stateFile() + '.tmp'
  writeFileSync(tmp, JSON.stringify(s))
  renameSync(tmp, stateFile())
}

/** Stores a verified file read-only and records it in the state. */
export function storeFile(st: CatalogState, path: string, sha: string, buf: Buffer): void {
  const dest = localFile(path)
  mkdirSync(dirname(dest), { recursive: true })
  removeFile(st, path)
  const tmp = dest + '.part'
  writeFileSync(tmp, buf)
  chmodSync(tmp, 0o444)
  renameSync(tmp, dest)
  const s = statSync(dest)
  st.files[path] = { sha, size: s.size, mtime: s.mtimeMs }
}

export function removeFile(st: CatalogState, path: string): void {
  delete st.files[path]
  const f = localFile(path)
  if (!existsSync(f)) return
  try { chmodSync(f, 0o644) } catch { /* ignore */ }
  rmSync(f, { force: true })
}

/**
 * Drops entries whose file is missing or was altered. Size and modification
 * time catch any normal edit without hashing every file at each start; the
 * full hash is still checked whenever a song is opened.
 */
export function quickVerify(st: CatalogState): void {
  for (const [path, f] of Object.entries(st.files)) {
    let ok = false
    try {
      const s = statSync(localFile(path))
      ok = s.size === f.size && Math.abs(s.mtimeMs - f.mtime) < 2
        || (s.size === f.size && blobSha(readFileSync(localFile(path))) === f.sha)
    } catch { ok = false }
    if (!ok) removeFile(st, path)
  }
}

/** The local file for a repo path, or null if the song file does not exist (here or upstream). */
export function resolve(path: string): { file: string; sha: string } | null {
  const st = loadState()
  if (st.tree && !(path in st.tree)) return null // deleted from the repo
  const f = st.files[path]
  return f ? { file: localFile(path), sha: f.sha } : null
}

/** Reads a local file and checks it against its hash; null if missing or altered. */
export function readVerified(r: { file: string; sha: string }): Buffer | null {
  try {
    const buf = readFileSync(r.file)
    return blobSha(buf) === r.sha ? buf : null
  } catch {
    return null
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/** "NEW", "new", " tamil  chorus " → "New", "Tamil Chorus": one chip per category however it is typed. */
const label = (s: string): string =>
  s.toLowerCase().split(/\s+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

let songsCache: Song[] = []
let pptPaths = new Map<string, string>()

export function loadSongs(): Song[] {
  let entries: SongEntry[] = []
  const r = resolve('songs.json')
  if (r) {
    try {
      const data = JSON.parse(readFileSync(r.file, 'utf8')) as unknown
      if (Array.isArray(data)) entries = data as SongEntry[]
    } catch { /* keep empty; the next sync repairs it */ }
  }
  const st = loadState()
  pptPaths = new Map()
  for (const p of Object.keys(st.tree ?? st.files)) {
    const m = p.match(/^PPTs\/(.+)\.pptx$/i)
    if (m && resolve(p)) pptPaths.set(m[1].toLowerCase(), p)
  }
  const seen = new Set<string>()
  songsCache = []
  for (const e of entries) {
    const number = str(e.number)
    const name = str(e.name)
    if (!number || !name || seen.has(number.toLowerCase())) continue
    seen.add(number.toLowerCase())
    songsCache.push({
      number,
      name,
      alias: str(e.alias),
      tamilName: str(e.tamilName),
      chord: /^n\/?a$/i.test(str(e.chord)) ? '' : str(e.chord),
      category: label(str(e.category) || str(e.language)) || 'Tamil',
      language: label(str(e.language)),
      hasSlides: pptPaths.has(number.toLowerCase())
    })
  }
  return songsCache
}

export const hasSongs = (): boolean => songsCache.length > 0

/** Every song that has slides: its number, repo path and the file's git hash. */
export function slideFiles(): { number: string; path: string; sha: string }[] {
  const st = loadState()
  const out: { number: string; path: string; sha: string }[] = []
  for (const s of songsCache) {
    const path = pptPaths.get(s.number.toLowerCase())
    const f = path ? st.files[path] : undefined
    if (path && f) out.push({ number: s.number, path, sha: f.sha })
  }
  return out
}

export function findSong(number: string): { song: Song; path: string } | null {
  const song = songsCache.find((s) => s.number.toLowerCase() === number.toLowerCase())
  const path = pptPaths.get(number.toLowerCase())
  return song && path ? { song, path } : null
}
