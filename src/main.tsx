import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/space-grotesk/wght.css'
import './app.css'
import App from './App'
import { OSProvider } from './state/osStore'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OSProvider><App /></OSProvider>
  </StrictMode>,
)

// The offline shell (src/sw.js) exists only in a production build; the dev server serves every module live.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js') })
}
