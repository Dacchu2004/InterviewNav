import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import localQuestionAudio from './local-question-audio.mjs'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), localQuestionAudio()],
  worker: { format: 'es' },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      }
    }
  }
})

