import { screen, shell } from 'electron'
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
 *
 * With a second screen (projector) attached, Windows PowerPoint is driven over
 * COM so the show starts in Presenter View: the control view on the laptop and
 * the slides on the projector. Opening a .ppsx by double-click cannot do that,
 * as PowerPoint's show-only mode skips Presenter View.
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

/**
 * Opens the file read-only in PowerPoint and runs the show with Presenter View.
 * PowerShell prints OK once the show runs, then stays (hidden) until the show
 * ends to close the presentation, so no editing window is left behind and the
 * temp copy is unlocked. Resolves '' on success, else the error.
 */
const PRESENTER_PS = `
$ErrorActionPreference = 'Stop'
try {
  $pp = New-Object -ComObject PowerPoint.Application
  $p = $pp.Presentations.Open($env:SHIRAH_SLIDES, -1, 0, -1)
  $s = $p.SlideShowSettings
  $s.ShowType = 1
  $s.ShowPresenterView = -1
  $null = $s.Run()
  [Console]::Out.WriteLine('OK'); [Console]::Out.Flush()
} catch {
  [Console]::Out.WriteLine('ERR ' + $_.Exception.Message); [Console]::Out.Flush()
  exit 1
}
while ($true) {
  Start-Sleep -Milliseconds 800
  try { $null = $p.SlideShowWindow } catch { break }
}
try { $p.Close() } catch {}
try { if ($pp.Presentations.Count -eq 0) { $pp.Quit() } } catch {}
`

function launchPresenterWin(file: string): Promise<string> {
  return new Promise((res) => {
    const encoded = Buffer.from(PRESENTER_PS, 'utf16le').toString('base64')
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      env: { ...process.env, SHIRAH_SLIDES: file },
      windowsHide: true,
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    let out = ''
    let done = false
    const finish = (err: string) => {
      if (done) return
      done = true
      clearTimeout(timer)
      ps.stdout?.removeAllListeners('data')
      ps.stdout?.destroy()
      ps.unref()
      res(err)
    }
    // PowerPoint can take a while to cold-start; past this, assume it is coming.
    const timer = setTimeout(() => finish(''), 45_000)
    ps.stdout?.on('data', (d: Buffer) => {
      out += d.toString()
      if (/^OK\b/m.test(out)) finish('')
      else if (/^ERR /m.test(out)) finish(out.trim().slice(4) || 'PowerPoint automation failed')
    })
    ps.on('error', (e) => finish(e.message))
    ps.on('exit', (code) => finish(code ? 'PowerPoint automation failed' : ''))
  })
}

async function launch(file: string): Promise<string> {
  if (process.env.SHIRAH_TEST_NO_LAUNCH) return '' // automated tests only
  if (process.platform === 'win32' && screen.getAllDisplays().length > 1) {
    // Presenter View needs a second screen; if automation fails, open it plainly.
    if (!(await launchPresenterWin(file))) return ''
  }
  if (process.platform === 'darwin' && existsSync('/Applications/Microsoft PowerPoint.app')) {
    return new Promise<string>((res) => execFile('open', ['-a', 'Microsoft PowerPoint', file], (err) => res(err ? err.message : '')))
  }
  if (process.platform === 'linux') {
    // No PowerPoint on Linux: LibreOffice's --show starts the slideshow directly.
    for (const bin of ['/usr/bin/soffice', '/usr/bin/libreoffice', '/snap/bin/libreoffice']) {
      if (existsSync(bin)) {
        spawn(bin, ['--show', file], { detached: true, stdio: 'ignore' }).unref()
        return ''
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
