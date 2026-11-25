import type { ShirahApi } from '../../preload/index.ts'

declare global {
  interface Window { shirah: ShirahApi }
}

export const api = window.shirah
