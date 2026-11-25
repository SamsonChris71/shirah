// Development only (macOS): rebrand the stock Electron.app in node_modules so `npm run dev`
// shows "Shirah" and the Shirah icon in the menu bar, Dock and Cmd-Tab instead of "Electron".
// macOS reads these from the app bundle, which code inside the app cannot change.
// Packaged builds get them from electron-builder and are not affected. Runs on install and before dev.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'darwin') process.exit(0)
const root = join(import.meta.dirname, '..')
const bundle = join(root, 'node_modules', 'electron', 'dist', 'Electron.app')
const plist = join(bundle, 'Contents', 'Info.plist')
if (!existsSync(plist)) process.exit(0)

const read = (key) => {
  try { return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist], { encoding: 'utf8' }).trim() } catch { return '' }
}
const set = (key, value) => {
  const cmd = read(key) ? `Set :${key} ${value}` : `Add :${key} string ${value}`
  execFileSync('/usr/libexec/PlistBuddy', ['-c', cmd, plist])
}

const icon = join(root, 'build', 'icon.icns')
const target = join(bundle, 'Contents', 'Resources', 'electron.icns')
let changed = false
if (read('CFBundleName') !== 'Shirah' || read('CFBundleDisplayName') !== 'Shirah') {
  set('CFBundleName', 'Shirah')
  set('CFBundleDisplayName', 'Shirah')
  changed = true
}
if (existsSync(icon)) copyFileSync(icon, target)
// Ask macOS to re-read the bundle so the new name and icon show up.
if (changed) {
  try { execFileSync('touch', [bundle]) } catch { /* ignore */ }
  try {
    execFileSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', bundle])
  } catch { /* ignore */ }
}
