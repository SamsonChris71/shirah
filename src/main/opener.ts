import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SONG_REPO } from '../shared/config.ts'
import type { OpenResult } from '../shared/types.ts'
import { findSong, loadState, readVerified, resolve, saveState, storeFile } from './catalog.ts'
import { fetchFile } from './sync.ts'

/**
 * Opening a song never touches the original. The verified original is copied
 * as-is to the app's own temp folder and that copy is opened, nothing more.
 * The temp folder is wiped at every start and quit, since Windows does not
 * reliably clear temp on reboot.
 */

export const slidesTempDir = (): string => join(tmpdir(), 'shirah-slides')

export function wipeTemp(): void {
  const dir = slidesTempDir()
  if (!existsSync(dir)) return
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    try {
      chmodSync(p, 0o666) // copies from older versions were read-only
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

/** Opens the copied file with the system's default app for .pptx. Resolves '' or the error. */
function launch(file: string): Promise<string> {
  if (process.env.SHIRAH_TEST_NO_LAUNCH) return Promise.resolve('') // automated tests only
  return shell.openPath(file)
}

/**
 * Windows only: once PowerPoint has the copy open, moves its editing view to
 * `slide` so the operator can press Shift+F5 to present from there. Runs in
 * the background and never fails the open: if PowerPoint can't be reached
 * (not installed, another app opened the file, too slow) the deck simply
 * stays on slide 1. The copy's file name is unique, so it identifies the deck.
 */
const GOTO_SLIDE_PS = `
$name = [IO.Path]::GetFileName($env:SHIRAH_PPTX)
$bare = [IO.Path]::GetFileNameWithoutExtension($env:SHIRAH_PPTX)
$slide = [int]$env:SHIRAH_SLIDE
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
  try {
    $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
    foreach ($p in $app.Presentations) {
      if (($p.Name -ieq $name -or $p.Name -ieq $bare) -and $p.Windows.Count -gt 0) {
        if ($slide -gt $p.Slides.Count) { exit 2 }
        $w = $p.Windows.Item(1)
        $w.ViewType = 9
        $w.View.GotoSlide($slide)
        exit 0
      }
    }
  } catch {}
  Start-Sleep -Milliseconds 300
}
exit 1
`

function goToSlide(file: string, slide: number): void {
  if (process.platform !== 'win32' || process.env.SHIRAH_TEST_NO_LAUNCH) return
  try {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(GOTO_SLIDE_PS, 'utf16le').toString('base64')],
      { env: { ...process.env, SHIRAH_PPTX: file, SHIRAH_SLIDE: String(slide) }, windowsHide: true, stdio: 'ignore' }
    )
    child.on('error', () => {}) // no PowerShell: stay on slide 1
    child.unref()
  } catch {
    // stay on slide 1
  }
}

/** Opens the song's slides. `slide` (from a lyric match) is where the editing view starts, on Windows. */
export async function openSong(number: string, slide?: number): Promise<OpenResult> {
  const found = findSong(number)
  if (!found) return { ok: false, message: `Song ${number} has no slides.` }
  const buf = await verifiedOriginal(found.path)
  if (!buf) return { ok: false, message: `The slides for song ${number} are damaged. They will be repaired at the next start when online.` }

  const dir = slidesTempDir()
  mkdirSync(dir, { recursive: true })
  const base = safeName(`${found.song.number} - ${found.song.name}`) || found.song.number
  let dest = join(dir, `${base}.pptx`)
  for (let i = 2; existsSync(dest); i++) dest = join(dir, `${base} (${i}).pptx`)
  try {
    writeFileSync(dest, buf)
  } catch (e) {
    return { ok: false, message: `Could not prepare the slides: ${(e as Error).message}` }
  }
  const error = await launch(dest)
  if (error) return { ok: false, message: `Could not open PowerPoint. Is Microsoft PowerPoint installed? (${error})` }
  if (slide && Number.isInteger(slide) && slide > 1) goToSlide(dest, slide)
  return { ok: true }
}
