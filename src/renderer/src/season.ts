/**
 * Seasonal themes. The Christmas look layers on top of the user's dark/light
 * theme via `data-season="christmas"` on <html>.
 */
export type Season = 'christmas' | null

/** Christmas through December (local time); no seasonal theme the rest of the year. */
export function currentSeason(now: Date = new Date()): Season {
  return now.getMonth() === 11 ? 'christmas' : null
}
