import '@fontsource-variable/inter'
import '@fontsource/noto-sans-tamil/400.css'
import '@fontsource/noto-sans-tamil/500.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { api } from './api.ts'
import { App } from './App.tsx'
import { currentSeason } from './season.ts'

document.documentElement.dataset.theme = api.initialTheme
document.documentElement.dataset.platform = api.platform
const season = currentSeason()
if (season) document.documentElement.dataset.season = season

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
