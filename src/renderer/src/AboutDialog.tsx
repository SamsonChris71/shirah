import { useEffect, useRef, useState } from 'react'
import { SONG_REPO } from '../../shared/config.ts'
import type { StartupSetting } from '../../shared/types.ts'
import { api } from './api.ts'
import { Icon } from './Icon.tsx'
import { Logo } from './Logo.tsx'
import { updateLine, useUpdateStatus } from './UpdateBanner.tsx'

export type AboutTab = 'about' | 'shortcuts' | 'settings'

const MOD = api.platform === 'darwin' ? '⌘' : 'Ctrl'
const YEAR = new Date().getFullYear()

const FEATURES = [
  { icon: 'zap', title: 'Instant search', text: 'By number, by name, or by any line of any verse, in any Tanglish spelling.' },
  { icon: 'screen', title: 'One key to present', text: 'Enter opens the slides in PowerPoint.' },
  { icon: 'cloud', title: 'Always up to date', text: 'New songs reach every church PC at start-up.' },
  { icon: 'shield', title: 'Originals kept safe', text: 'Slides are verified and opened as read-only copies.' }
]

const SHORTCUTS: [string[], string][] = [
  [['Type'], 'Search by song name or number'],
  [['↑', '↓'], 'Move through the results'],
  [['PgUp', 'PgDn'], 'Jump a page of results'],
  [['Enter'], 'Present the highlighted song'],
  [[MOD, 'Enter'], 'Add the highlighted song to the service'],
  [['F5'], 'Present the next song in the service'],
  [[MOD, 'D'], 'Star / unstar the highlighted song'],
  [[MOD, '1 2 3'], 'Service · Favourites · History'],
  [['Esc'], 'Clear the search'],
  [[MOD, 'K'], 'Focus the search box'],
  [[MOD, '/'], 'Show these shortcuts'],
  [['F1'], 'About Shirah']
]

export function AboutDialog({ tab, version, songCount, onTab, onClose }: {
  tab: AboutTab
  version: string
  songCount: number
  onTab(t: AboutTab): void
  onClose(): void
}) {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => { card.current?.focus() }, [])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="About Shirah" tabIndex={-1} ref={card}>
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close"><Icon name="x" /></button>

        <div className="modal-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'about'} className={tab === 'about' ? 'on' : ''} onClick={() => onTab('about')}>About</button>
          <button role="tab" aria-selected={tab === 'shortcuts'} className={tab === 'shortcuts' ? 'on' : ''} onClick={() => onTab('shortcuts')}>Shortcuts</button>
          <button role="tab" aria-selected={tab === 'settings'} className={tab === 'settings' ? 'on' : ''} onClick={() => onTab('settings')}>Settings</button>
        </div>

        {tab === 'about' ? (
          <div className="about">
            <div className="about-hero">
              <div className="about-logo"><Logo size={80} /></div>
              <h2>Shirah</h2>
              <div className="about-hebrew"><span lang="he" dir="rtl">שִׁירָה</span> · Hebrew for “song”</div>
              <p className="about-tagline">Every song of Zion, one keystroke away.</p>
              <div className="about-badges">
                <span className="badge">Version {version || '…'}</span>
                <span className="badge">{songCount.toLocaleString()} songs</span>
              </div>
            </div>

            <figure className="verse">
              <blockquote>“O sing unto the <span className="sc">Lord</span> a new song: sing unto the <span className="sc">Lord</span>, all the earth.”</blockquote>
              <figcaption>Psalm 96:1</figcaption>
            </figure>

            <div className="features">
              {FEATURES.map((f) => (
                <div className="feature" key={f.title}>
                  <span className="feature-icon"><Icon name={f.icon} /></span>
                  <div>
                    <div className="feature-title">{f.title}</div>
                    <div className="feature-text">{f.text}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="about-foot">
              <div className="made-with">Made with <span className="heart" aria-label="love">❤️</span> by <strong>ETZM Media Team</strong></div>
              <div className="about-copy">© {YEAR} End Time Zion Ministries · All glory to God</div>
              <a className="about-link" href={`https://github.com/${SONG_REPO.owner}/${SONG_REPO.repo}`} target="_blank" rel="noreferrer">
                <Icon name="link" /> Song library
              </a>
            </div>
          </div>
        ) : tab === 'settings' ? (
          <Settings version={version} />
        ) : (
          <div className="shortcuts">
            <h3>Keyboard shortcuts</h3>
            <p className="shortcuts-sub">Shirah is built to be driven from the keyboard during worship. Heard a line but not the title? Just type the line.</p>
            <ul>
              {SHORTCUTS.map(([keys, what]) => (
                <li key={what}>
                  <span>{what}</span>
                  <span className="keys">{keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

const SIGN_IN_WHERE =
  api.platform === 'win32' ? 'You can also turn it off in Task Manager › Startup apps.'
    : api.platform === 'darwin' ? 'You can also turn it off in System Settings › General › Login Items.'
      : 'Uses your desktop’s autostart folder.'

function Settings({ version }: { version: string }) {
  const update = useUpdateStatus()
  const busyUpdate = update?.state === 'checking' || update?.state === 'downloading'
  const [startup, setStartup] = useState<StartupSetting | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void api.getStartup().then(setStartup) }, [])

  const toggle = async () => {
    if (!startup?.supported || busy) return
    setBusy(true)
    try { setStartup(await api.setStartup(!startup.enabled)) } finally { setBusy(false) }
  }

  return (
    <div className="settings">
      <h3>Settings</h3>
      <p className="settings-sub">These apply only to you, on this computer.</p>
      <ul>
        <li>
          <span className="setting-icon"><Icon name="power" /></span>
          <label className="setting-text" htmlFor="setting-startup">
            <span className="setting-title">Start Shirah when I sign in</span>
            <span className="setting-desc">
              {startup && !startup.supported
                ? 'Available in the installed app.'
                : `Opens Shirah automatically when you sign in to ${api.platform === 'win32' ? 'Windows' : 'this computer'}. Other users of this PC are not affected. ${SIGN_IN_WHERE}`}
            </span>
          </label>
          <button
            id="setting-startup"
            role="switch"
            aria-checked={!!startup?.enabled}
            className={`switch ${startup?.enabled ? 'on' : ''}`}
            disabled={!startup?.supported || busy}
            onClick={() => void toggle()}
          >
            <span className="switch-knob" />
          </button>
        </li>
        <li>
          <span className="setting-icon"><Icon name="refresh" /></span>
          <div className="setting-text">
            <span className="setting-title">Updates</span>
            <span className="setting-desc">{updateLine(update, version)}</span>
          </div>
          {update?.state === 'ready'
            ? <button className="update-btn" onClick={() => api.installUpdate()}>Restart now</button>
            : <button className="update-btn" disabled={busyUpdate} onClick={() => api.checkForUpdate()}>Check now</button>}
        </li>
      </ul>
    </div>
  )
}
