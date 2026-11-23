import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { CaptureApp } from './features/capture/CaptureApp'
import { MiniApp } from './features/mini/MiniApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {location.hash === '#mini' ? (
      <MiniApp />
    ) : location.hash.startsWith('#capture/') ? (
      <CaptureApp id={location.hash.slice('#capture/'.length)} />
    ) : (
      <App />
    )}
  </StrictMode>
)
