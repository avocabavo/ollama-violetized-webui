import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:3001"
    },
    allowedHosts: ["violet-x870e-aorus-elite-wifi7.tailb162fe.ts.net"]
  }
})
