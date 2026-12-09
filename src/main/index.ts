import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SONG_REPO } from '../shared/config.ts'
import type { SyncStatus } from '../shared/types.ts'
import { hasSongs, loadSongs } from './catalog.ts'
import { ensureFonts } from './fonts.ts'
import { loadLibrary, saveLibrary } from './library.ts'
import { buildLyrics, getLyrics, lyricsStatus } from './lyrics.ts'
import { openSong, wipeTemp } from './opener.ts'
import { getStartup, setStartup } from './startup.ts'
import { syncSongs } from './sync.ts'
import { checkForUpdate, downloadUpdate, installUpdate, isReleaseUrl, startUpdater, updateStatus } from './updater.ts'

// Lets tests keep data in a separate folder.
if (process.env.SHIRAH_USER_DATA) app.setPath('userData', process.env.SHIRAH_USER_DATA)

type Theme = 'dark' | 'light'
const THEME_COLORS: Record<Theme, { bg: string; fg: string }> = {
  dark: { bg: '#0d0c16', fg: '#e8e9ef' },
  light: { bg: '#f7f6fb', fg: '#1b1c22' }
}

/** The app icon for the window and (in development) the macOS dock; packaged builds use build/icon.*. */
const appIcon = () => nativeImage.createFromPath(
  app.isPackaged ? join(process.resourcesPath, 'brand', 'icon.png') : join(__dirname, '../../resources/brand/icon.png')
)

const showAbout = (tab: 'about' | 'shortcuts') => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
  win.webContents.send('ui:about', tab)
}

let win: BrowserWindow | null = null
let status: SyncStatus = { state: 'checking', message: 'Checking for song updates…', finished: false, at: Date.now() }

// ---------- preferences ----------

const prefsFile = () => join(app.getPath('userData'), 'prefs.json')
function loadTheme(): Theme {
  try {
    return (JSON.parse(readFileSync(prefsFile(), 'utf8')) as { theme?: Theme }).theme === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}
function saveTheme(theme: Theme): void {
  try { writeFileSync(prefsFile(), JSON.stringify({ theme })) } catch { /* ignore */ }
}

function applyTheme(theme: Theme): void {
  nativeTheme.themeSource = theme
  if (!win) return
  const c = THEME_COLORS[theme]
  win.setBackgroundColor(c.bg)
  if (process.platform === 'win32') win.setTitleBarOverlay({ color: c.bg, symbolColor: c.fg, height: 56 })
}

// ---------- sync ----------

function setStatus(s: SyncStatus): void {
  status = s
  win?.webContents.send('sync:status', s)
}

let syncing = false
async function runSync(): Promise<void> {
  if (syncing) return
  syncing = true
  try {
    const final = await syncSongs((s) => {
      // After "Continue" the operator is already working; keep updating quietly.
      if (status.state === 'skipped') return
      setStatus({ ...s, finished: false, canSkip: hasSongs(), at: Date.now() })
    })
    loadSongs()
    setStatus(final)
  } catch (e) {
    loadSongs()
    setStatus({ state: 'error', message: `Song update failed: ${(e as Error).message}`, finished: true, at: Date.now() })
  } finally {
    syncing = false
    win?.webContents.send('songs:changed')
    refreshLyrics()
  }
}

// ---------- lyrics ----------

const refreshLyrics = () => void buildLyrics((s) => win?.webContents.send('lyrics:status', s))

// ---------- window ----------

function createWindow(): void {
  const theme = loadTheme()
  const c = THEME_COLORS[theme]
  nativeTheme.themeSource = theme
  win = new BrowserWindow({
    title: 'Shirah',
    width: 1120,
    height: 780,
    minWidth: 560,
    minHeight: 480,
    show: false,
    backgroundColor: c.bg,
    autoHideMenuBar: true,
    ...(process.platform === 'darwin' ? {} : { icon: appIcon() }),
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 20 } }
      : process.platform === 'win32'
        ? { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: c.bg, symbolColor: c.fg, height: 56 } }
        : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false,
      additionalArguments: [`--shirah-theme=${theme}`]
    }
  })
  // Open maximized (fills the screen's work area, not macOS/OS fullscreen mode).
  win.once('ready-to-show', () => {
    win?.maximize()
    win?.show()
  })
  win.on('closed', () => { win = null })
  // Never navigate away or open other windows from the UI.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function buildMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  // macOS needs an Edit menu for copy/paste shortcuts in the search box.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Shirah', submenu: [{ label: 'About Shirah', click: () => showAbout('about') }, { label: 'Check for Updates…', click: () => void checkForUpdate() }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as const])] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'Keyboard Shortcuts', accelerator: 'CmdOrCtrl+/', click: () => showAbout('shortcuts') },
      { label: 'Song Library on GitHub', click: () => void shell.openExternal('https://github.com/etzm-media/shirah-songs') }
    ] }
  ]))
}

// ---------- IPC ----------

ipcMain.handle('songs:list', () => loadSongs())
ipcMain.handle('songs:open', (_e, number: string, slide?: number) => openSong(String(number), typeof slide === 'number' ? slide : undefined))
ipcMain.handle('sync:status', () => status)
ipcMain.on('sync:retry', () => void runSync())
ipcMain.on('sync:skip', () => {
  if (status.finished || !hasSongs()) return
  setStatus({ state: 'skipped', message: 'Updating songs in the background…', finished: true, at: Date.now() })
})
ipcMain.on('theme:set', (_e, theme: Theme) => {
  const t: Theme = theme === 'light' ? 'light' : 'dark'
  saveTheme(t)
  applyTheme(t)
})
ipcMain.handle('app:version', () => app.getVersion())
ipcMain.handle('lyrics:get', () => getLyrics())
ipcMain.handle('lyrics:status', () => lyricsStatus())
ipcMain.handle('library:get', () => loadLibrary())
ipcMain.on('library:save', (_e, lib: unknown) => saveLibrary(lib))
ipcMain.on('report:open', (_e, url: unknown) => {
  // Only the song library's own issue form.
  if (typeof url === 'string' && url.startsWith(`https://github.com/${SONG_REPO.owner}/${SONG_REPO.repo}/issues/new?`)) void shell.openExternal(url)
})
ipcMain.handle('startup:get', () => getStartup())
ipcMain.handle('startup:set', (_e, enabled: boolean) => setStartup(enabled === true))
ipcMain.handle('update:status', () => updateStatus())
ipcMain.on('update:check', () => void checkForUpdate())
ipcMain.on('update:download', () => downloadUpdate())
ipcMain.on('update:install', () => installUpdate())
ipcMain.on('update:open', (_e, url: unknown) => {
  if (isReleaseUrl(url)) void shell.openExternal(url)
})

// ---------- lifecycle ----------

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  void app.whenReady().then(() => {
    wipeTemp()
    app.setAboutPanelOptions({
      applicationName: 'Shirah',
      applicationVersion: app.getVersion(),
      copyright: `Made with ❤️ by ETZM Media Team\n© ${new Date().getFullYear()} End Time Zion Ministries`
    })
    if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(appIcon())
    buildMenu()
    loadSongs()
    createWindow()
    refreshLyrics() // songs already on this computer: searchable while the update check runs
    void ensureFonts()
    void runSync()
    startUpdater(() => win)
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
  })

  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', wipeTemp)
}
