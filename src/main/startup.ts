import { app } from 'electron'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { StartupSetting } from '../shared/types.ts'

/**
 * "Start Shirah when I sign in". This is a per-user setting: it only affects the
 * Windows/macOS/Linux account that turns it on, never other users of the PC.
 *
 * - Windows: a value named "Shirah" under
 *   HKCU\Software\Microsoft\Windows\CurrentVersion\Run (no admin needed). It
 *   also shows in Task Manager > Startup apps, where the user can turn it off.
 * - macOS: a login item for the current user.
 * - Linux: ~/.config/autostart/shirah.desktop (XDG autostart).
 *
 * Only offered in installed builds; in development the executable is Electron itself.
 */

const RUN_NAME = 'Shirah' // registry value name on Windows; keep in sync with build/installer.nsh

const winOptions = () => ({ path: process.execPath, args: [] as string[], name: RUN_NAME })

// ---- Linux (Electron has no login-item API there)
const autostartFile = () =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'autostart', 'shirah.desktop')
/** An AppImage runs from a temporary mount; APPIMAGE is the real file to launch. */
const linuxExec = () => process.env.APPIMAGE || process.execPath

function supported(): boolean {
  return app.isPackaged && ['win32', 'darwin', 'linux'].includes(process.platform)
}

export function getStartup(): StartupSetting {
  if (!supported()) return { supported: false, enabled: false }
  try {
    if (process.platform === 'linux') return { supported: true, enabled: existsSync(autostartFile()) }
    if (process.platform === 'win32') {
      const s = app.getLoginItemSettings(winOptions())
      // Turned off in Task Manager > Startup apps: the Run value exists but Windows skips it.
      return { supported: true, enabled: s.openAtLogin && s.executableWillLaunchAtLogin }
    }
    return { supported: true, enabled: app.getLoginItemSettings().openAtLogin }
  } catch {
    return { supported: true, enabled: false }
  }
}

export function setStartup(enabled: boolean): StartupSetting {
  if (!supported()) return getStartup()
  try {
    if (process.platform === 'linux') {
      const file = autostartFile()
      if (enabled) {
        mkdirSync(join(file, '..'), { recursive: true })
        const exec = `"${linuxExec().replace(/(["\\`$])/g, '\\$1')}"`
        writeFileSync(file, [
          '[Desktop Entry]',
          'Type=Application',
          'Name=Shirah',
          'Comment=Church song lyrics launcher',
          `Exec=${exec}`,
          'Terminal=false',
          'X-GNOME-Autostart-enabled=true',
          ''
        ].join('\n'))
      } else {
        rmSync(file, { force: true })
      }
    } else if (process.platform === 'win32') {
      // `enabled` also clears a "Disabled" mark Task Manager may have left behind.
      app.setLoginItemSettings({ ...winOptions(), openAtLogin: enabled, enabled })
    } else {
      app.setLoginItemSettings({ openAtLogin: enabled })
    }
  } catch { /* report the real state below */ }
  return getStartup()
}
