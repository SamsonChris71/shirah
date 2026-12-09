import { app, net, type BrowserWindow } from 'electron'
import updaterPkg from 'electron-updater'
import { RELEASE_REPO, RELEASES_URL } from '../shared/config.ts'
import type { UpdateStatus } from '../shared/types.ts'
import { newer } from '../shared/version.ts'

/**
 * Checks GitHub Releases of RELEASE_REPO for a newer Shirah.
 *
 * Windows: electron-updater reads latest.yml from the release, asks before
 * downloading (the operator clicks Download), verifies the installer's sha512
 * and installs on "Restart now" or when Shirah is closed.
 * macOS / Linux: the builds are unsigned and cannot replace themselves, so the
 * latest release is only compared with this version and the operator is sent to
 * the release page.
 *
 * Never in development, and a failed check is silent: it must not get in the
 * way of the songs.
 */

const { autoUpdater } = updaterPkg
const API = process.env.SHIRAH_GITHUB_API ?? 'https://api.github.com'
const FIRST_CHECK = 10_000
const EVERY = 6 * 60 * 60 * 1000
const canInstall = process.platform === 'win32'

let status: UpdateStatus = { state: 'idle', canInstall }
let getWin: () => BrowserWindow | null = () => null
let started = false

function set(s: Partial<UpdateStatus>): void {
  status = { ...status, ...s, canInstall }
  getWin()?.webContents.send('update:status', status)
}

export const updateStatus = (): UpdateStatus => status

export function startUpdater(win: () => BrowserWindow | null): void {
  getWin = win
  if (!app.isPackaged || started) return
  started = true
  if (canInstall) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (i) => set({ state: 'available', version: i.version, percent: undefined, message: undefined }))
    autoUpdater.on('update-not-available', () => set({ state: 'current', message: undefined }))
    autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent) }))
    autoUpdater.on('update-downloaded', (i) => set({ state: 'ready', version: i.version, percent: 100 }))
    autoUpdater.on('error', (e) => {
      console.warn('[update]', e?.message ?? e)
      // A failed download goes back to "available" so the operator may try again.
      set(status.state === 'downloading' ? { state: 'available', message: 'The download failed. Try again.' } : { state: 'error', message: 'Could not check for updates.' })
    })
  }
  setTimeout(() => void checkForUpdate(), FIRST_CHECK)
  setInterval(() => void checkForUpdate(), EVERY)
}

export async function checkForUpdate(): Promise<void> {
  if (!app.isPackaged) {
    set({ state: 'current', message: 'Updates are not checked in development.' })
    return
  }
  // Don't interrupt a download, and don't ask again for what is already downloaded.
  if (status.state === 'downloading' || status.state === 'ready' || status.state === 'checking') return
  const previous = status
  set({ state: 'checking' })
  try {
    if (canInstall) {
      await autoUpdater.checkForUpdates()
      return
    }
    const latest = await latestRelease()
    if (latest && newer(latest.version, app.getVersion())) set({ state: 'available', version: latest.version, url: latest.url })
    else set({ state: 'current' })
  } catch (e) {
    console.warn('[update]', (e as Error)?.message ?? e)
    // An update already found stays on screen even if a later check fails.
    set(previous.state === 'available' ? previous : { state: 'error', message: 'Could not check for updates.' })
  }
}

export function downloadUpdate(): void {
  if (!canInstall || status.state !== 'available') return
  set({ state: 'downloading', percent: 0, message: undefined })
  autoUpdater.downloadUpdate().catch(() => { /* reported through the 'error' event */ })
}

export function installUpdate(): void {
  if (canInstall && status.state === 'ready') autoUpdater.quitAndInstall()
}

/** Only this app's release pages. */
export const isReleaseUrl = (url: unknown): url is string => typeof url === 'string' && url.startsWith(RELEASES_URL)

async function latestRelease(): Promise<{ version: string; url: string } | null> {
  const res = await net.fetch(`${API}/repos/${RELEASE_REPO.owner}/${RELEASE_REPO.repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Shirah', 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store'
  })
  if (res.status === 404) return null // no published release yet
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const r = await res.json() as { tag_name?: string; html_url?: string }
  if (!r.tag_name) return null
  const url = isReleaseUrl(r.html_url) ? r.html_url : RELEASES_URL + 'latest'
  return { version: r.tag_name.replace(/^v/i, ''), url }
}
