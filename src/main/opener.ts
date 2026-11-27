import { shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SONG_REPO } from '../shared/config.ts'
import type { OpenResult } from '../shared/types.ts'
import { findSong, loadState, readVerified, resolve, saveState, storeFile } from './catalog.ts'
import { toSlideshow } from './pptx.ts'
import { fetchFile } from './sync.ts'

/**
 * Opening a song never touches the original. The verified original is copied to
 * the app's own temp folder as a read-only .ppsx (its declared content type
 * switched from presentation to slideshow, or PowerPoint refuses it), which PowerPoint opens straight
 * into a full-screen slideshow (no editing window). The temp folder is wiped at
 * every start and quit, since Windows does not reliably clear temp on reboot.
 */

export const slidesTempDir = (): string => join(tmpdir(), 'shirah-slides')

export function wipeTemp(): void {
  const dir = slidesTempDir()
  if (!existsSync(dir)) return
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    try {
      chmodSync(p, 0o666) // our copies are read-only
      rmSync(p, { force: true, recursive: true })
    } catch {
      // Still open in PowerPoint (locked on Windows): removed next time.
    }
  }
}

const safeName = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)

/** Reads the song's original, verifying it; repairs a damaged or tampered copy if possible. */
async function verifiedOriginal(path: string): Promise<Buffer | null> {
  const r = resolve(path)
  if (!r) return null
  const buf = readVerified(r)
  if (buf) return buf
  // The file on disk does not match its hash: fetch the correct one now.
  const st = loadState()
  const sha = st.tree?.[path] ?? r.sha
  try {
    const fresh = await fetchFile(st.commit ?? SONG_REPO.branch, path, sha)
    storeFile(st, path, sha, fresh)
    saveState(st)
    return fresh
  } catch {
    return null
  }
}

function launch(file: string): Promise<string> {
  if (process.env.SHIRAH_TEST_NO_LAUNCH) return Promise.resolve('') // automated tests only
  if (process.platform === 'darwin' && existsSync('/Applications/Microsoft PowerPoint.app')) {
    return new Promise((res) => execFile('open', ['-a', 'Microsoft PowerPoint', file], (err) => res(err ? err.message : '')))
  }
  if (process.platform === 'linux') {
    // No PowerPoint on Linux: LibreOffice's --show starts the slideshow directly.
    for (const bin of ['/usr/bin/soffice', '/usr/bin/libreoffice', '/snap/bin/libreoffice']) {
      if (existsSync(bin)) {
        spawn(bin, ['--show', file], { detached: true, stdio: 'ignore' }).unref()
        return Promise.resolve('')
      }
    }
  }
  return shell.openPath(file)
}

export async function openSong(number: string): Promise<OpenResult> {
  const found = findSong(number)
  if (!found) return { ok: false, message: `Song ${number} has no slides.` }
  const buf = await verifiedOriginal(found.path)
  if (!buf) return { ok: false, message: `The slides for song ${number} are damaged. They will be repaired at the next start when online.` }

  const dir = slidesTempDir()
  mkdirSync(dir, { recursive: true })
  const base = safeName(`${found.song.number} - ${found.song.name}`) || found.song.number
  let dest = join(dir, `${base}.ppsx`)
  for (let i = 2; existsSync(dest); i++) dest = join(dir, `${base} (${i}).ppsx`)
  try {
    writeFileSync(dest, toSlideshow(buf))
    chmodSync(dest, 0o444)
  } catch (e) {
    return { ok: false, message: `Could not prepare the slides: ${(e as Error).message}` }
  }
  const err = await launch(dest)
  if (err) return { ok: false, message: `Could not open PowerPoint. Is Microsoft PowerPoint installed? (${err})` }
  return { ok: true }
}
