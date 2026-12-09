import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/types.ts'
import { api } from './api.ts'
import { Icon } from './Icon.tsx'

/** Follows the main process's check for a newer Shirah. */
export function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    void api.updateStatus().then(setStatus)
    return api.onUpdateStatus(setStatus)
  }, [])
  return status
}

/** A small card in the corner when a newer Shirah is available, downloading or ready. */
export function UpdateBanner({ status }: { status: UpdateStatus | null }) {
  // Dismissed for this version until the next start.
  const [dismissed, setDismissed] = useState<string | null>(null)
  if (!status?.version) return null
  if (status.state !== 'available' && status.state !== 'downloading' && status.state !== 'ready') return null
  if (status.state !== 'downloading' && dismissed === status.version) return null

  const close = <button className="icon-btn update-close" onClick={() => setDismissed(status.version!)} aria-label="Hide"><Icon name="x" /></button>

  if (status.state === 'downloading') {
    return (
      <div className="update-banner" role="status">
        <span className="update-icon"><Icon name="cloud" /></span>
        <div className="update-text">
          <div className="update-title">Downloading Shirah {status.version}… {status.percent ?? 0}%</div>
          <div className="update-bar"><span style={{ width: `${status.percent ?? 0}%` }} /></div>
        </div>
      </div>
    )
  }

  if (status.state === 'ready') {
    return (
      <div className="update-banner" role="status">
        <span className="update-icon"><Icon name="check" /></span>
        <div className="update-text">
          <div className="update-title">Shirah {status.version} is ready</div>
          <div className="update-desc">Restart now, or it installs when you close Shirah.</div>
        </div>
        <button className="update-btn" onClick={() => api.installUpdate()}>Restart now</button>
        {close}
      </div>
    )
  }

  return (
    <div className="update-banner" role="status">
      <span className="update-icon"><Icon name="zap" /></span>
      <div className="update-text">
        <div className="update-title">Shirah {status.version} is available</div>
        <div className="update-desc">{status.message ?? (status.canInstall ? 'Download it now; it installs when you restart.' : 'Download the new version from the release page.')}</div>
      </div>
      {status.canInstall
        ? <button className="update-btn" onClick={() => api.downloadUpdate()}>Download</button>
        : <button className="update-btn" onClick={() => status.url && api.openUpdatePage(status.url)}>Get it</button>}
      {close}
    </div>
  )
}

/** What the Settings row says about updates. */
export function updateLine(s: UpdateStatus | null, version: string): string {
  switch (s?.state) {
    case 'checking': return 'Checking for updates…'
    case 'current': return s.message ?? `You have the latest version (${version}).`
    case 'available': return `Shirah ${s.version} is available.`
    case 'downloading': return `Downloading Shirah ${s.version}… ${s.percent ?? 0}%`
    case 'ready': return `Shirah ${s.version} is ready. Restart to install it.`
    case 'error': return s.message ?? 'Could not check for updates.'
    default: return `Version ${version || '…'}. Shirah checks for new versions at start-up.`
  }
}
