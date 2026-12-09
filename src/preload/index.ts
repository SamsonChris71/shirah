import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Library, LyricsStatus, OpenResult, Song, SongLyrics, StartupSetting, SyncStatus, UpdateStatus } from '../shared/types.ts'

function on<T>(channel: string, cb: (v: T) => void): () => void {
  const h = (_e: IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(channel, h)
  return () => ipcRenderer.removeListener(channel, h)
}

const themeArg = process.argv.find((a) => a.startsWith('--shirah-theme='))

const api = {
  platform: process.platform,
  initialTheme: (themeArg?.split('=')[1] === 'light' ? 'light' : 'dark') as 'dark' | 'light',
  listSongs: (): Promise<Song[]> => ipcRenderer.invoke('songs:list'),
  /** `slide`: start PowerPoint's editing view on this slide (Windows only). */
  openSong: (number: string, slide?: number): Promise<OpenResult> => ipcRenderer.invoke('songs:open', number, slide),
  onSongsChanged: (cb: () => void) => on<void>('songs:changed', cb),
  syncStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (cb: (s: SyncStatus) => void) => on('sync:status', cb),
  skipSync: (): void => ipcRenderer.send('sync:skip'),
  retrySync: (): void => ipcRenderer.send('sync:retry'),
  setTheme: (t: 'dark' | 'light'): void => ipcRenderer.send('theme:set', t),
  version: (): Promise<string> => ipcRenderer.invoke('app:version'),
  /** Every song's slide text (null while still being read). */
  getLyrics: (): Promise<SongLyrics[] | null> => ipcRenderer.invoke('lyrics:get'),
  lyricsStatus: (): Promise<LyricsStatus> => ipcRenderer.invoke('lyrics:status'),
  onLyricsStatus: (cb: (s: LyricsStatus) => void) => on('lyrics:status', cb),
  getLibrary: (): Promise<Library> => ipcRenderer.invoke('library:get'),
  saveLibrary: (lib: Library): void => ipcRenderer.send('library:save', lib),
  /** Opens the song library's "report a problem" form in the browser. */
  openReport: (url: string): void => ipcRenderer.send('report:open', url),
  /** Start Shirah automatically when the current user signs in. */
  getStartup: (): Promise<StartupSetting> => ipcRenderer.invoke('startup:get'),
  setStartup: (enabled: boolean): Promise<StartupSetting> => ipcRenderer.invoke('startup:set', enabled),
  /** The app menu asks for the About or Shortcuts panel. */
  onShowAbout: (cb: (tab: 'about' | 'shortcuts') => void) => on('ui:about', cb),
  /** A newer version of Shirah itself. */
  updateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:status'),
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => on('update:status', cb),
  checkForUpdate: (): void => ipcRenderer.send('update:check'),
  downloadUpdate: (): void => ipcRenderer.send('update:download'),
  /** Quits and runs the downloaded installer (Windows). */
  installUpdate: (): void => ipcRenderer.send('update:install'),
  /** Opens the release page (macOS / Linux). */
  openUpdatePage: (url: string): void => ipcRenderer.send('update:open', url)
}

export type ShirahApi = typeof api

contextBridge.exposeInMainWorld('shirah', api)
