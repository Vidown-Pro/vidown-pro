import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { MiniApp } from './features/mini/MiniApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {location.hash === '#mini' ? <MiniApp /> : <App />}
  </StrictMode>
)
