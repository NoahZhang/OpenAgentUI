import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { builtFrom } from '../../examples/city/server/built.ts'
import { SCREEN_SOURCES } from './server/sources.ts'

export default defineConfig(({ mode }) => ({
  root: import.meta.dirname,
  base: './',
  plugins: [react(), ...(mode === 'standalone' ? [] : [builtFrom(SCREEN_SOURCES)])],
  build: {
    outDir: mode === 'standalone' ? 'dist-standalone' : 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    target: 'es2023',
    // Without a server, the page needs the compiler at once, and not only when it is asked for.
    rolldownOptions: {
      checks: { ineffectiveDynamicImport: false },
      // The second page is for phones that say what the screen should do. That takes a server.
      input: mode === 'standalone' ? 'index.html' : ['index.html', 'remote.html'],
    },
  },
  worker: { format: 'es' as const },
}))
