// Builds the Shirah installers for Windows, macOS and Linux in one go.
//
//   npm run dist:all                 # every platform this computer can build
//   npm run dist:all -- win linux    # only the ones named (win, mac, linux)
//   npm run release                  # same, and upload to a draft GitHub Release
//                                    # (needs GH_TOKEN; see README "Releasing")
//
// The app is compiled once, then electron-builder makes each platform's installer.
// A platform that fails does not stop the others; a summary is printed at the end
// and the exit code is non-zero if any failed. Installers land in dist/.
//
// macOS installers can only be built on a Mac (Apple's tools are needed). A Mac can
// build all three; Windows and Linux machines build Windows and Linux.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const PLATFORMS = {
  win: { label: 'Windows', flag: '--win', match: (f) => f === `Shirah-Setup-${version}.exe` },
  mac: { label: 'macOS', flag: '--mac', match: (f) => f === `Shirah-${version}-mac.dmg` },
  linux: { label: 'Linux', flag: '--linux', match: (f) => f.startsWith(`Shirah-${version}-linux-`) && /\.(deb|AppImage)$/.test(f) }
}

const publish = process.argv.includes('--publish')
if (publish && !process.env.GH_TOKEN) {
  console.error('GH_TOKEN is not set. Make a GitHub token with Contents: read and write on the release repo, then run:\n  GH_TOKEN=<token> npm run release')
  process.exit(2)
}

const asked = process.argv.slice(2).filter((a) => a !== '--publish').map((a) => a.toLowerCase().replace(/^windows$/, 'win').replace(/^(macos|darwin|osx)$/, 'mac'))
const unknown = asked.filter((a) => !PLATFORMS[a])
if (unknown.length) {
  console.error(`Unknown platform: ${unknown.join(', ')}. Use any of: win, mac, linux.`)
  process.exit(2)
}

let targets = asked.length ? [...new Set(asked)] : Object.keys(PLATFORMS)
const skipped = []
if (process.platform !== 'darwin' && targets.includes('mac')) {
  targets = targets.filter((t) => t !== 'mac')
  skipped.push('mac')
  console.warn('! Skipping macOS: a .dmg can only be built on a Mac.')
}
if (!targets.length) process.exit(asked.length ? 1 : 0)

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const run = (args) => spawnSync(npx, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0

const banner = (text) => console.log(`\n\x1b[1m▶ ${text}\x1b[0m`)

banner(`Compiling Shirah ${version}`)
if (!run(['electron-vite', 'build'])) {
  console.error('\n✗ The app did not compile; no installers were made.')
  process.exit(1)
}

const results = []
for (const t of targets) {
  const p = PLATFORMS[t]
  // Remove this version's old installers first, so the summary only lists fresh ones.
  for (const f of safeList(dist)) if (p.match(f)) rmSync(join(dist, f), { force: true })
  banner(`Building the ${p.label} installer`)
  const started = Date.now()
  const ok = run(['electron-builder', p.flag, '--publish', publish ? 'always' : 'never'])
  const files = safeList(dist).filter(p.match)
  results.push({ ...p, ok: ok && files.length > 0, files, secs: Math.round((Date.now() - started) / 1000) })
}

banner('Summary')
for (const r of results) {
  console.log(`${r.ok ? '\x1b[32m✓' : '\x1b[31m✗'} ${r.label}\x1b[0m  (${r.secs}s)`)
  for (const f of r.files) console.log(`    dist/${f}  ${(statSync(join(dist, f)).size / 1048576).toFixed(1)} MB`)
}
for (const s of skipped) console.log(`- ${PLATFORMS[s].label}  skipped (build it on a Mac)`)
if (publish && results.some((r) => r.ok)) console.log(`\nUploaded to a draft release v${version}. Open https://github.com/SamsonChris71/shirah/releases, add notes and click Publish.`)
process.exit(results.every((r) => r.ok) ? 0 : 1)

function safeList(dir) {
  try { return readdirSync(dir) } catch { return [] }
}
