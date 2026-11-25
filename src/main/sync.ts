import { net } from 'electron'
import { SONG_REPO } from '../shared/config.ts'
import type { SyncStatus } from '../shared/types.ts'
import { blobSha, loadState, quickVerify, removeFile, saveState, storeFile } from './catalog.ts'

/**
 * Brings the local songs in step with the song repository at every start.
 * First boot downloads everything; later starts download only files whose git
 * hash changed, and remove songs deleted upstream. HTTPS only (no git needed):
 * one GitHub API call for the latest commit, a second for the file list only
 * when the commit changed, then raw downloads. Every download is verified
 * against its git hash before it is stored.
 */

const API = process.env.SHIRAH_GITHUB_API ?? 'https://api.github.com'
const RAW = process.env.SHIRAH_GITHUB_RAW ?? 'https://raw.githubusercontent.com'
const LIST_TIMEOUT = 15_000
const FILE_TIMEOUT = 60_000
const PARALLEL = 8
const SAVE_EVERY = 25

const SONG_FILE = /^(songs\.json|PPTs\/[^/]+\.pptx)$/i

type Report = (s: Pick<SyncStatus, 'state' | 'message' | 'done' | 'total'>) => void

class HttpError extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`) }
}

async function get(url: string, accept: string, timeout: number): Promise<Response> {
  const res = await net.fetch(url, {
    headers: { Accept: accept, 'User-Agent': 'Shirah', 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(timeout),
    cache: 'no-store'
  })
  if (!res.ok) throw new HttpError(res.status)
  return res
}

const apiBase = () => `${API}/repos/${SONG_REPO.owner}/${SONG_REPO.repo}`

export async function fetchFile(commit: string, path: string, sha: string): Promise<Buffer> {
  const url = `${RAW}/${SONG_REPO.owner}/${SONG_REPO.repo}/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`
  const buf = Buffer.from(await (await get(url, '*/*', FILE_TIMEOUT)).arrayBuffer())
  if (blobSha(buf) !== sha) throw new Error(`${path}: downloaded content does not match its git hash`)
  return buf
}

export async function syncSongs(report: Report): Promise<SyncStatus> {
  const st = loadState()
  const firstRun = Object.keys(st.files).length === 0
  const local = firstRun ? 'No songs on this computer yet' : 'using the songs on this computer'
  const done = (state: SyncStatus['state'], message: string): SyncStatus => ({ state, message, finished: true, at: Date.now() })
  const fail = (e: unknown): SyncStatus => {
    saveState(st)
    if (!(e instanceof HttpError)) return done('offline', firstRun ? 'Offline. Connect to the internet to download the songs.' : `Offline: ${local}.`)
    if (e.status === 404 || e.status === 422) return done('error', `Song repository not found. ${local}.`)
    if (e.status === 409) return done('error', `The song repository is empty. ${local}.`)
    if (e.status === 403 || e.status === 429) return done('error', `GitHub is busy (rate limit). ${local}.`)
    return done('error', `GitHub answered ${e.status}. ${local}.`)
  }

  report({ state: 'checking', message: firstRun ? 'Preparing to download songs…' : 'Checking for song updates…' })
  quickVerify(st)

  // 1. Latest commit on the branch.
  let commit: string
  try {
    commit = (await (await get(`${apiBase()}/commits/${SONG_REPO.branch}`, 'application/vnd.github.sha', LIST_TIMEOUT)).text()).trim()
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new HttpError(502)
  } catch (e) {
    return fail(e)
  }

  // 2. File list for that commit (skipped when nothing changed since last time).
  let tree = st.tree
  if (commit !== st.commit || !tree) {
    try {
      const res = await get(`${apiBase()}/git/trees/${commit}?recursive=1`, 'application/vnd.github+json', LIST_TIMEOUT)
      const body = (await res.json()) as { truncated?: boolean; tree: { path: string; type: string; sha: string }[] }
      if (body.truncated) return done('error', `The song repository is too large to list. ${local}.`)
      const t: Record<string, string> = {}
      for (const e of body.tree) if (e.type === 'blob' && SONG_FILE.test(e.path)) t[e.path] = e.sha
      if (!t['songs.json']) return done('error', `The song repository has no songs.json. ${local}.`)
      tree = t
    } catch (e) {
      return fail(e)
    }
  }

  const before = st.tree ?? {}
  const changed = firstRun ? 0 : Object.keys(tree).filter((p) => before[p] !== tree![p]).length +
    Object.keys(before).filter((p) => !(p in tree!)).length

  // 3. Remove songs deleted upstream; record the new file list.
  for (const path of Object.keys(st.files)) if (!(path in tree)) removeFile(st, path)
  st.tree = tree

  // 4. Download what we do not have (songs.json first, so the list can appear early).
  const todo = Object.entries(tree)
    .filter(([p, sha]) => st.files[p]?.sha !== sha)
    .sort(([a], [b]) => (a === 'songs.json' ? -1 : b === 'songs.json' ? 1 : 0))
  let ok = 0
  const failed: string[] = []
  if (todo.length) {
    const label = firstRun ? 'Downloading songs' : 'Downloading song updates'
    report({ state: 'downloading', message: `${label}…`, done: 0, total: todo.length })
    let next = 0
    let sinceSave = 0
    const worker = async () => {
      while (next < todo.length) {
        const [path, sha] = todo[next++]
        try {
          storeFile(st, path, sha, await fetchFile(commit, path, sha))
          ok++
        } catch {
          failed.push(path)
        }
        // Save progress so an interrupted first download resumes where it stopped.
        if (++sinceSave >= SAVE_EVERY) { sinceSave = 0; saveState(st) }
        report({ state: 'downloading', message: `${label}… ${ok + failed.length} of ${todo.length}`, done: ok + failed.length, total: todo.length })
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker))
  }

  // Keep the old commit when something failed, so the next start lists again and retries.
  st.commit = failed.length ? st.commit : commit
  saveState(st)

  const n = failed.length
  if (n) return done('error', `${n} song file${n > 1 ? 's' : ''} could not be downloaded. They will be retried next start.`)
  if (firstRun) return done('updated', `Downloaded ${ok} song files.`)
  if (!changed && !ok) return done('current', 'Songs are up to date.')
  if (!changed) return done('updated', `Downloaded ${ok} song file${ok > 1 ? 's' : ''}.`)
  return done('updated', `Songs updated (${changed} file${changed > 1 ? 's' : ''} changed).`)
}
