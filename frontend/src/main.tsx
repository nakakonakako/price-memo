import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AuthProvider } from '@/contexts/AuthContext'
import { AppToaster } from '@/components/AppToaster'
import { AppUpdatePrompt } from '@/components/AppUpdatePrompt'
import { getDemoFetch } from '@/demo/demoMode'
import { isUserInteracting } from '@/lib/appUpdate'
import { installBackLayers } from '@/lib/backLayers'
import { installNumberInputWheelGuard } from '@/lib/numberInputWheel'

// Edits are saved to the server as they happen; only an open form or dialog
// holds work that an automatic reload could discard. The demo keeps its records
// only in memory, so it counts as well.
const isBusy = () => getDemoFetch() !== null || isUserInteracting(document)

// A page left open across a deploy may ask for a lazily loaded file that no
// longer exists. Reload once to pick up the new build instead of failing.
const CHUNK_RELOAD_KEY = 'app-update:chunk-reload-at'
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0)
  if (Date.now() - last < 30_000) return
  event.preventDefault()
  window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
  window.location.reload()
})

installNumberInputWheelGuard()
installBackLayers()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
      <AppToaster />
      <AppUpdatePrompt isBusy={isBusy} />
    </AuthProvider>
  </StrictMode>,
)
