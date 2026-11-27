import type { CSSProperties } from 'react'

/** Colours for categories we already know; anything else gets a stable colour from its name. */
const KNOWN: Record<string, string> = {
  tamil: '', // the app's accent colour
  malayalam: '#2ec4b6',
  telugu: '#f59f45',
  hindi: '#ef5d8f',
  english: '#4ea8ff',
  new: '#3fbf6f'
}
const PALETTE = ['#2ec4b6', '#f59f45', '#ef5d8f', '#4ea8ff', '#a77bf3', '#e8b931', '#3fbf6f', '#f2715a']

/** Sets --cat for a `.pill.cat`, so "Tamil Chorus" always shows in the same colour. */
export function categoryStyle(category: string): CSSProperties | undefined {
  const key = category.toLowerCase()
  let colour = KNOWN[key]
  if (colour === undefined) {
    let h = 0
    for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    colour = PALETTE[h % PALETTE.length]
  }
  return colour ? ({ '--cat': colour } as CSSProperties) : undefined
}
