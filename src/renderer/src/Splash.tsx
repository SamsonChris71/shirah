import { useEffect, useState } from 'react'
import type { SyncStatus } from '../../shared/types.ts'
import { api } from './api.ts'
import { Logo } from './Logo.tsx'

/**
 * Shown while the startup song sync runs (first boot: the full download), and
 * when there are no songs on this computer yet (first boot while offline).
 */
export function Splash({ status, empty = false }: { status: SyncStatus | null; empty?: boolean }) {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), 10_000)
    return () => window.clearTimeout(t)
  }, [])
  const running = !status?.finished
  const pct = status?.state === 'downloading' && status.total ? Math.round(((status.done ?? 0) / status.total) * 100) : null
  const canSkip = running && waited && !!status?.canSkip
  const canRetry = empty && !running

  return (
    <div className="splash">
      <div className="titlebar splash-drag" />
      <div className="splash-card">
        <span className="splash-mark"><Logo size={96} /></span>
        <h1>Shirah</h1>
        <p className="splash-tag">Every song of Zion, one keystroke away.</p>
        <p className="splash-msg">{status?.message ?? 'Starting…'}</p>
        {running ? (
          <div className={`progress ${pct === null ? 'indeterminate' : ''}`}>
            <div className="progress-bar" style={pct === null ? undefined : { width: `${pct}%` }} />
          </div>
        ) : (
          <div className="progress-spacer" />
        )}
        {canRetry ? (
          <button className="primary-btn" onClick={() => api.retrySync()}>Try again</button>
        ) : (
          <button className={`ghost-btn ${canSkip ? '' : 'hidden'}`} onClick={() => api.skipSync()} tabIndex={canSkip ? 0 : -1}>
            Continue without waiting
          </button>
        )}
      </div>
      <div className="splash-foot">Made with <span className="heart" aria-label="love">❤️</span> by <strong>ETZM Media Team</strong></div>
    </div>
  )
}
