/** The song repository every install pulls at start-up (public, so no token). */
export const SONG_REPO = {
  owner: 'etzm-media',
  repo: 'shirah-songs',
  branch: 'main'
} as const

/** Where app releases are published (public, so no token). Installed apps check it for updates. */
export const RELEASE_REPO = {
  owner: 'SamsonChris71',
  repo: 'shirah'
} as const

export const RELEASES_URL = `https://github.com/${RELEASE_REPO.owner}/${RELEASE_REPO.repo}/releases/`
