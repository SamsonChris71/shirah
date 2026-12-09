# Shirah

Church song launcher. Type a song name (any Tanglish spelling), its number, or **any line of any verse**
and press Enter: a copy of its PowerPoint is opened. Built with Electron, React and TypeScript.
`SPEC.md` has the full agreed requirements.

## Run

```bash
npm install
npm run dev          # development
npm test             # phonetic search tests
npm run bench        # per-keystroke search latency over the real song list
npm run search -- "anantha thuthi" "yesu"   # inspect ranking + sound codes while tuning
npm run typecheck
```

## Songs

Songs live in **github.com/etzm-media/shirah-songs** (`songs.json` + `PPTs/<number>.pptx`; its README
explains how to add, change or remove a song). Each install pulls changes from it at every start.

Installers contain **no songs**: the first boot downloads every song and PPT, and later starts download
only what changed. Publishing a song change never needs a new installer.

- `npm run songs:migrate`: one-time conversion of `../../SongIndexApplication` into `../shirah-songs`.

## Brand and icons

The logo is a golden cross whose foot becomes a music note head, inside a halo of glory, on a
royal-purple tile. The artwork lives in `scripts/logo.mjs`, and the in-app copy is `src/renderer/src/Logo.tsx`.
After changing the artwork, run `npm run icons` to regenerate `build/icon.{png,ico,icns}`, `build/icons/`,
`resources/brand/` and the favicon.

## Package installers

```bash
npm run dist:all     # every installer this computer can build, with a summary at the end
npm run dist:all -- win linux   # only some platforms
npm run dist:win     # Shirah-Setup-<version>.exe (per-machine NSIS, installs slide fonts silently)
npm run dist:mac     # universal .dmg
npm run dist:linux   # .deb + AppImage
```

Installers are written to `dist/`. A Mac can build all three. Windows and Linux machines can build\nWindows and Linux, but not the macOS `.dmg`.\n\nBump `version` in package.json for each release. Signing and notarising are not set up yet.

## Releasing (in-app updates)

Installed apps check the [GitHub Releases](https://github.com/SamsonChris71/shirah/releases) of this repo
10 seconds after start-up and every 6 hours. On **Windows** a banner offers to download the new version, then
"Restart now" installs it (or it installs when Shirah is closed). On **macOS and Linux** the builds are unsigned
and cannot replace themselves, so the banner opens the release page instead. Settings › Updates › Check now
checks by hand (macOS also has Shirah › Check for Updates…).

1. Bump `version` in package.json (e.g. `0.1.6` → `0.1.7`) and commit.
2. On the Mac, with a GitHub token that has **Contents: read and write** on this repo:
   ```bash
   GH_TOKEN=<token> npm run release            # all platforms
   GH_TOKEN=<token> npm run release -- win     # only some
   ```
   This builds the installers and uploads them, with `latest.yml` / `latest-mac.yml` / `latest-linux.yml`,
   to a **draft** release `v<version>`.
3. Open the draft on GitHub, write release notes, and click **Publish**. Nothing reaches users until then.

Keep the token out of the repo. Copies installed before 0.1.6 have no updater and need the new installer once.

## How it works

| Concern | Where |
|---|---|
| Tanglish phonetic search (sound codes, Levenshtein, ranking) | `src/shared/search/` |
| Local song store, read-only files, hash verification | `src/main/catalog.ts` |
| Startup sync over HTTPS (GitHub API + raw downloads, no git needed) | `src/main/sync.ts` |
| Temp `.pptx` copy → opened as-is, temp wipe | `src/main/opener.ts` |
| Silent font install (Windows installer: `build/installer.nsh`) | `src/main/fonts.ts` |
| Lyrics out of the `.pptx` files (zip + slide XML, no dependency), cached per file hash | `src/main/pptx.ts`, `src/main/lyrics.ts` |
| Legacy Tamil fonts (Tamil-049, Tamil Bible) → Unicode; Tamil → Tanglish for search | `src/shared/tamil/` |
| Lyrics search (inverted index over slides, same sound codes as titles) | `src/shared/search/lyrics.ts` |
| Favourites, play history, service setlist (`library.json`) | `src/main/library.ts`, `src/renderer/src/useLibrary.ts` |
| UI (virtualised list, service plan, preview, keyboard, themes) | `src/renderer/src/` |

## Data location

Downloaded songs, the lyrics cache (`lyrics.json`), favourites/history/setlist (`library.json`) and preferences: the OS app-data folder
(`%APPDATA%/shirah`, `~/Library/Application Support/shirah`, `~/.config/shirah`).
Temporary slide copies: `<OS temp>/shirah-slides`, wiped at every start and quit.
