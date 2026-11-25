import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { OpenResult, Song, StartupSetting, SyncStatus } from '../shared/types.ts'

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
  openSong: (number: string): Promise<OpenResult> => ipcRenderer.invoke('songs:open', number),
  onSongsChanged: (cb: () => void) => on<void>('songs:changed', cb),
  syncStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (cb: (s: SyncStatus) => void) => on('sync:status', cb),
  skipSync: (): void => ipcRenderer.send('sync:skip'),
  retrySync: (): void => ipcRenderer.send('sync:retry'),
  setTheme: (t: 'dark' | 'light'): void => ipcRenderer.send('theme:set', t),
  version: (): Promise<string> => ipcRenderer.invoke('app:version'),
  /** Start Shirah automatically when the current user signs in. */
  getStartup: (): Promise<StartupSetting> => ipcRenderer.invoke('startup:get'),
  setStartup: (enabled: boolean): Promise<StartupSetting> => ipcRenderer.invoke('startup:set', enabled),
  /** The app menu asks for the About or Shortcuts panel. */
  onShowAbout: (cb: (tab: 'about' | 'shortcuts') => void) => on('ui:about', cb)
}

export type ShirahApi = typeof api

contextBridge.exposeInMainWorld('shirah', api)
