import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Proxy /api tới backend: ưu tiên VITE_API_PROXY, sau đó PORT trong src/backend/.env, mặc định 3000
function backendTarget(): string {
  if (process.env.VITE_API_PROXY) return process.env.VITE_API_PROXY
  const envFile = new URL('../backend/.env', import.meta.url)
  const port = existsSync(envFile)
    ? /^PORT=(\d+)/m.exec(readFileSync(envFile, 'utf8'))?.[1]
    : undefined
  return `http://localhost:${port ?? 3000}`
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': backendTarget() },
  },
})
