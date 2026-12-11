import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Forward API calls to the Express server (server/.env PORT=3000)
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
