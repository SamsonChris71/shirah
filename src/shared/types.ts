/** One entry of songs.json in the song repository. */
export interface SongEntry {
  number: string
  name: string
  alias?: string
  tamilName?: string
  chord?: string
  /** Free-form group shown as a filter chip: "Tamil", "New", "Tamil Chorus"… */
  category?: string
  /** What the song is sung in: "tamil", "malayalam"… Also the category when category is missing. */
  language?: string
}

/** A song as the renderer sees it. */
export interface Song {
  number: string
  name: string
  alias: string
  tamilName: string
  chord: string
  /** Display label, e.g. "Tamil Chorus" (each word capitalised). */
  category: string
  /** What the song is sung in, e.g. "Tamil"; '' when songs.json doesn't say. */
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

/** One slide's text, legacy Tamil fonts already decoded to Unicode. */
export interface LyricSlide {
  /** Slide number as PowerPoint counts it (type it + Enter in the slideshow to jump there). */
  n: number
  lines: string[]
}

export interface SongLyrics {
  number: string
  slides: LyricSlide[]
}

export interface LyricsStatus {
  ready: boolean
  done: number
  total: number
}

export interface Play {
  number: string
  /** Epoch milliseconds. */
  at: number
}

export interface SetlistItem {
  /** Unique within the list (the same song may be sung twice). */
  id: string
  number: string
  played: boolean
}

/** The operator's own data on this computer. */
export interface Library {
  favourites: string[]
  plays: Play[]
  setlist: SetlistItem[]
}

export type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'current' | 'error'

/** A newer version of Shirah itself (not the songs). */
export interface UpdateStatus {
  state: UpdateState
  /** The newer version, e.g. "0.1.7". */
  version?: string
  /** Download progress 0–100 while state is 'downloading'. */
  percent?: number
  /** Release page, for platforms that cannot install the update themselves. */
  url?: string
  /** True where the app downloads and installs the update itself (Windows). */
  canInstall: boolean
  message?: string
}
