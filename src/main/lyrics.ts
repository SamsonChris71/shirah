import { app } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LyricsStatus, SongLyrics } from '../shared/types.ts'
import { localFile, slideFiles } from './catalog.ts'
import { extractSlides, type SlideText } from './pptx.ts'

/**
 * The lyrics of every song, read out of its slides for searching and preview.
 * Cached per file hash in userData/lyrics.json, so only new or changed songs
 * are read again; a full first read takes about a second, in the background.
 */

/** Bump when extraction changes, to re-read every song. */
const VERSION = 1

interface Cache {
  version: number
  files: Record<string, { sha: string; slides: SlideText[] }>
}

const cacheFile = () => join(app.getPath('userData'), 'lyrics.json')

function loadCache(): Cache {
  try {
    const c = JSON.parse(readFileSync(cacheFile(), 'utf8')) as Cache
    if (c.version === VERSION && c.files) return c
  } catch { /* first run */ }
  return { version: VERSION, files: {} }
}

function saveCache(c: Cache): void {
  try {
    const tmp = cacheFile() + '.tmp'
    writeFileSync(tmp, JSON.stringify(c))
    renameSync(tmp, cacheFile())
  } catch { /* rebuilt next time */ }
}

let lyrics: SongLyrics[] = []
let status: LyricsStatus = { ready: false, done: 0, total: 0 }
let running: Promise<void> | null = null
let again = false

export const lyricsStatus = (): LyricsStatus => status
export const getLyrics = (): SongLyrics[] | null => (status.ready ? lyrics : null)

const tick = () => new Promise<void>((r) => setImmediate(r))

/** Brings the lyrics in step with the songs on disk. Calls onChange when new lyrics are ready. */
export function buildLyrics(onChange: (s: LyricsStatus) => void): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    do {
      again = false
      const cache = loadCache()
      const files = slideFiles()
      const next: Cache = { version: VERSION, files: {} }
      const out: SongLyrics[] = []
      let changed = Object.keys(cache.files).length !== files.length
      status = { ready: status.ready, done: 0, total: files.length }
      let i = 0
      for (const f of files) {
        let entry = cache.files[f.path]
        if (!entry || entry.sha !== f.sha) {
          changed = true
          let slides: SlideText[] = []
          try { slides = extractSlides(readFileSync(localFile(f.path))) } catch { /* unreadable deck: no lyrics */ }
          entry = { sha: f.sha, slides }
          // Keep the app responsive while reading many decks (first run).
          if (++i % 15 === 0) {
            status = { ...status, done: out.length }
            onChange(status)
            await tick()
          }
        }
        next.files[f.path] = entry
        out.push({ number: f.number, slides: entry.slides })
      }
      if (changed) saveCache(next)
      lyrics = out
      status = { ready: true, done: out.length, total: out.length }
      onChange(status)
    } while (again)
  })().finally(() => { running = null })
  return running
}
