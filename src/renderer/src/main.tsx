import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useStore } from './store'
import './styles.css'

// E2E handle: only present when the app was launched with MORPHIX_E2E=1, so headless
// tests can drive the real store. A normal launch exposes nothing.
if (window.morphix.e2e) {
  ;(window as unknown as { morphixStore: typeof useStore }).morphixStore = useStore
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
