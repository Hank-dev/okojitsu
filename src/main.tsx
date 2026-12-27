import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { applyTheme, readInitialTheme } from './theme'
import './fonts.css'
import './index.css'
import './themes.css'

applyTheme(readInitialTheme(), false)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
