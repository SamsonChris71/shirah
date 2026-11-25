import { app } from 'electron'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Makes sure the fonts the song slides use are installed, quietly.
 * On Windows the installer already put them in C:\Windows\Fonts; this is a
 * per-user fallback (e.g. if someone removed them). On macOS and Linux this is
 * the only install step, since a .dmg / AppImage cannot run install scripts.
 * Fonts that are already present are left alone. Errors are ignored silently.
 */

export const SLIDE_FONTS = [
  { file: 'TAM-049.TTF', name: 'Tamil-049' },
  { file: 'bapc___.TTF', name: 'Bamini Plain' },
  { file: 'Tamil Bible.ttf', name: 'Tamil Bible' }
] as const

const fontsSource = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'fonts') : join(app.getAppPath(), 'resources/fonts')

const run = (cmd: string, args: string[]) =>
  new Promise<void>((res) => execFile(cmd, args, { windowsHide: true }, () => res()))

async function windows(src: string): Promise<void> {
  const sysDir = join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts')
  const userDir = join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')
  const added: string[] = []
  for (const f of SLIDE_FONTS) {
    if (existsSync(join(sysDir, f.file)) || existsSync(join(userDir, f.file))) continue
    mkdirSync(userDir, { recursive: true })
    const dest = join(userDir, f.file)
    copyFileSync(join(src, f.file), dest)
    await run('reg', ['add', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts', '/v', `${f.name} (TrueType)`, '/t', 'REG_SZ', '/d', dest, '/f'])
    added.push(dest)
  }
  if (!added.length) return
  // Make them usable right away, without signing out.
  const ps = [
    'Add-Type -Namespace W -Name F -MemberDefinition \'[DllImport("gdi32.dll",CharSet=CharSet.Unicode)] public static extern int AddFontResource(string f); [DllImport("user32.dll")] public static extern int SendMessageTimeout(IntPtr h,int m,IntPtr w,IntPtr l,int f,int t,out IntPtr r);\';',
    ...added.map((p) => `[W.F]::AddFontResource('${p.replace(/'/g, "''")}') | Out-Null;`),
    '$r=[IntPtr]::Zero; [W.F]::SendMessageTimeout([IntPtr]0xffff,0x1D,[IntPtr]::Zero,[IntPtr]::Zero,2,3000,[ref]$r) | Out-Null'
  ].join(' ')
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps])
}

function mac(src: string): void {
  const userDir = join(homedir(), 'Library', 'Fonts')
  for (const f of SLIDE_FONTS) {
    if (existsSync(join(userDir, f.file)) || existsSync(join('/Library/Fonts', f.file))) continue
    mkdirSync(userDir, { recursive: true })
    copyFileSync(join(src, f.file), join(userDir, f.file))
  }
}

async function linux(src: string): Promise<void> {
  const dir = join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'fonts', 'shirah')
  let added = false
  for (const f of SLIDE_FONTS) {
    if (existsSync(join(dir, f.file)) || existsSync(join('/usr/share/fonts/shirah', f.file))) continue
    mkdirSync(dir, { recursive: true })
    copyFileSync(join(src, f.file), join(dir, f.file))
    added = true
  }
  if (added) await run('fc-cache', ['-f', dir])
}

export async function ensureFonts(): Promise<void> {
  try {
    const src = fontsSource()
    if (process.platform === 'win32') await windows(src)
    else if (process.platform === 'darwin') mac(src)
    else await linux(src)
  } catch {
    // Never bother the operator about fonts.
  }
}
