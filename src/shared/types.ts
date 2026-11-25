/** One entry of songs.json in the song repository. */
export interface SongEntry {
  number: string
  name: string
  alias?: string
  tamilName?: string
  chord?: string
  language?: string
}

/** A song as the renderer sees it. */
export interface Song {
  number: string
  name: string
  alias: string
  tamilName: string
  chord: string
  language: string
  hasSlides: boolean
}

export type SyncState = 'checking' | 'downloading' | 'current' | 'updated' | 'offline' | 'error' | 'skipped'

export interface SyncStatus {
  state: SyncState
  message: string
  /** Download progress while state is 'downloading'. */
  done?: number
  total?: number
  /** Finished (successfully or not); the song list can be shown. */
  finished: boolean
  /** The operator may stop waiting (only when songs are already on this computer). */
  canSkip?: boolean
  at: number
}

export interface OpenResult {
  ok: boolean
  message?: string
}

/** "Start Shirah when I sign in" for the current OS user. */
export interface StartupSetting {
  /** False in development builds and on platforms without a login-item mechanism. */
  supported: boolean
  enabled: boolean
}
