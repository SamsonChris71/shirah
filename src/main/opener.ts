import { screen, shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SONG_REPO } from '../shared/config.ts'
import type { OpenResult } from '../shared/types.ts'
import { findSong, loadState, readVerified, resolve, saveState, storeFile } from './catalog.ts'
import { fetchFile } from './sync.ts'

/**
 * Opening a song never touches the original. The verified original is copied to
 * the app's own temp folder as a read-only .pptx. The temp folder is wiped at
 * every start and quit, since Windows does not reliably clear temp on reboot.
 *
 * The show only ever starts in Presenter View: on Windows with a second screen
 * (projector) attached, PowerPoint is driven over COM so the control view is on
 * the laptop and the slides on the projector. When that is not possible (one
 * screen, no automation, an error), the presentation itself is opened in
 * PowerPoint's normal window instead, never a plain output-only slideshow.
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
 * PowerShell prints OK once the show is running, then stays (hidden) until the
 * show ends to close the presentation, so no editing window is left behind and
 * the temp copy is unlocked. On any failure it closes what it opened and prints
 * ERR, so the caller can open the presentation plainly instead.
 */
const PRESENTER_PS = `
$ErrorActionPreference = 'Stop'
$p = $null
try {
  $pp = New-Object -ComObject PowerPoint.Application
  $pp.Visible = -1
  $p = $pp.Presentations.Open($env:SHIRAH_SLIDES, -1, 0, -1)
  $s = $p.SlideShowSettings
  $s.ShowType = 1
  $s.ShowPresenterView = -1
  $s.RangeType = 1
  $w = $s.Run()
  Start-Sleep -Milliseconds 300
  if ($pp.SlideShowWindows.Count -lt 1) { throw 'the slide show did not start' }
  try { $w.Activate() } catch {}
  [Console]::Out.WriteLine('OK'); [Console]::Out.Flush()
} catch {
  $msg = $_.Exception.Message
  try { if ($p) { $p.Close() } } catch {}
  try { if ($pp -and $pp.Presentations.Count -eq 0) { $pp.Quit() } } catch {}
  [Console]::Out.WriteLine('ERR ' + $msg); [Console]::Out.Flush()
  exit 1
}
while ($true) {
  Start-Sleep -Milliseconds 800
  try { $null = $p.SlideShowWindow } catch { break }
}
try { $p.Close() } catch {}
try { if ($pp.Presentations.Count -eq 0) { $pp.Quit() } } catch {}
`

/** Resolves '' once the show runs in Presenter View, else why it did not. */
function launchPresenterWin(file: string): Promise<string> {
  return new Promise((res) => {
    const encoded = Buffer.from(PRESENTER_PS, 'utf16le').toString('base64')
    // Not detached: a console-less (DETACHED_PROCESS) PowerShell can stall
    // without output. windowsHide gives it a hidden console instead.
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      env: { ...process.env, SHIRAH_SLIDES: file },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    let errOut = ''
    let done = false
    const finish = (err: string) => {
      if (done) return
      done = true
      clearTimeout(timer)
      ps.stdout?.removeAllListeners('data')
      ps.stderr?.removeAllListeners('data')
      ps.stdout?.destroy()
      ps.stderr?.destroy()
      ps.unref()
      res(err)
    }
    // Only an explicit OK counts as success. PowerPoint can take a while to
    // cold-start, but past this give up so the presentation still opens.
    const timer = setTimeout(() => {
      try { ps.kill() } catch { /* already gone */ }
      finish('PowerPoint did not start the slide show in time')
    }, 60_000)
    ps.stdout?.on('data', (d: Buffer) => {
      out += d.toString()
      if (/^OK\b/m.test(out)) finish('')
      else if (/^ERR /m.test(out)) finish(out.trim().replace(/^[\s\S]*?ERR /, '') || 'PowerPoint automation failed')
    })
    ps.stderr?.on('data', (d: Buffer) => { errOut += d.toString() })
    ps.on('error', (e) => finish(e.message))
    ps.on('exit', (code) => finish(errOut.trim().split('\n')[0] || `PowerPoint automation ended without starting the show (code ${code})`))
  })
}

/** Opens the presentation in PowerPoint's normal window. Resolves '' or the error. */
function openPlain(file: string): Promise<string> {
  if (process.platform === 'darwin' && existsSync('/Applications/Microsoft PowerPoint.app')) {
    return new Promise<string>((res) => execFile('open', ['-a', 'Microsoft PowerPoint', file], (err) => res(err ? err.message : '')))
  }
  if (process.platform === 'linux') {
    for (const bin of ['/usr/bin/soffice', '/usr/bin/libreoffice', '/snap/bin/libreoffice']) {
      if (existsSync(bin)) {
        spawn(bin, ['--impress', file], { detached: true, stdio: 'ignore' }).unref()
        return Promise.resolve('')
      }
    }
  }
  return shell.openPath(file)
}

interface Launched {
  error: string
  /** Set when Presenter View could not be used and the presentation was opened instead. */
  notice?: string
}

async function launch(file: string): Promise<Launched> {
  if (process.env.SHIRAH_TEST_NO_LAUNCH) return { error: '' } // automated tests only
  let why = 'Presenter View needs a second screen (projector)'
  if (process.platform === 'win32' && screen.getAllDisplays().length > 1) {
    const err = await launchPresenterWin(file)
    if (!err) return { error: '' }
    console.warn('[opener] Presenter View failed:', err)
    why = `Presenter View could not start (${err})`
  } else if (process.platform !== 'win32') {
    why = 'Presenter View is started automatically only on Windows'
  }
  const error = await openPlain(file)
  return { error, notice: `${why}, so the presentation was opened instead. Press ${process.platform === 'darwin' ? 'Option+Return' : 'Alt+F5'} for Presenter View.` }
}

export async function openSong(number: string): Promise<OpenResult> {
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
    chmodSync(dest, 0o444)
  } catch (e) {
    return { ok: false, message: `Could not prepare the slides: ${(e as Error).message}` }
  }
  const { error, notice } = await launch(dest)
  if (error) return { ok: false, message: `Could not open PowerPoint. Is Microsoft PowerPoint installed? (${error})` }
  return { ok: true, message: notice }
}
