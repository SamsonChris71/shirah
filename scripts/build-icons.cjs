// Regenerates every app icon from the logo artwork in scripts/logo.mjs.
//   npm run icons
// Writes build/icon.png (1024), build/icon.ico, build/icon.icns (macOS only, via iconutil),
// build/icons/<n>x<n>.png (Linux), resources/brand/{icon.png,logo.svg} and the renderer favicon.
// Runs inside Electron so the SVG is rasterised by Chromium, with no extra dependencies.
const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const out = (...p) => path.join(root, ...p)

async function render(win, svg, size) {
  const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
  const data = await win.webContents.executeJavaScript(`new Promise((res, rej) => {
    const img = new Image(); img.onerror = rej; img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = ${size}
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'
      g.drawImage(img, 0, 0, ${size}, ${size}); res(c.toDataURL('image/png'))
    }; img.width = img.height = ${size}; img.src = ${JSON.stringify(url)} })`)
  return Buffer.from(data.split(',')[1], 'base64')
}

/** ICO with PNG-compressed entries (supported since Windows Vista). */
function ico(pngs) {
  const head = Buffer.alloc(6)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let offset = 6 + 16 * pngs.length
  const dir = pngs.map((p) => {
    const w = p.readUInt32BE(16), e = Buffer.alloc(16)
    e[0] = e[1] = w >= 256 ? 0 : w
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
    e.writeUInt32LE(p.length, 8); e.writeUInt32LE(offset, 12)
    offset += p.length
    return e
  })
  return Buffer.concat([head, ...dir, ...pngs])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  try {
    const { logoSvg } = await import(out('scripts', 'logo.mjs'))
    const full = logoSvg('full'), mac = logoSvg('mac')
    const win = new BrowserWindow({ show: false })
    await win.loadURL('data:text/html,<html></html>')

    fs.mkdirSync(out('build', 'icons'), { recursive: true })
    fs.mkdirSync(out('resources', 'brand'), { recursive: true })
    fs.mkdirSync(out('src', 'renderer', 'public'), { recursive: true })
    fs.writeFileSync(out('resources', 'brand', 'logo.svg'), full)
    fs.writeFileSync(out('src', 'renderer', 'public', 'favicon.svg'), full)

    const png = {}
    for (const s of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) png[s] = await render(win, full, s)
    fs.writeFileSync(out('build', 'icon.png'), png[1024])
    fs.writeFileSync(out('resources', 'brand', 'icon.png'), png[512])
    for (const s of [16, 32, 48, 64, 128, 256, 512]) fs.writeFileSync(out('build', 'icons', `${s}x${s}.png`), png[s])
    fs.writeFileSync(out('build', 'icon.ico'), ico([16, 24, 32, 48, 64, 128, 256].map((s) => png[s])))

    if (process.platform === 'darwin') {
      const set = fs.mkdtempSync(path.join(os.tmpdir(), 'shirah-icon-')) + '/Shirah.iconset'
      fs.mkdirSync(set)
      for (const s of [16, 32, 128, 256, 512]) {
        fs.writeFileSync(path.join(set, `icon_${s}x${s}.png`), await render(win, mac, s))
        fs.writeFileSync(path.join(set, `icon_${s}x${s}@2x.png`), await render(win, mac, s * 2))
      }
      execFileSync('iconutil', ['-c', 'icns', set, '-o', out('build', 'icon.icns')])
    } else {
      console.log('Skipped build/icon.icns (needs macOS iconutil); the existing file is kept.')
    }
    console.log('Icons written.')
    app.exit(0)
  } catch (e) {
    console.error(e)
    app.exit(1)
  }
})
