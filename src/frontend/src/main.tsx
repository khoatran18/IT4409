// [CodeFlow · frontend Studio]
// Điểm khởi động frontend Studio: gắn React vào trang và nạp router.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
