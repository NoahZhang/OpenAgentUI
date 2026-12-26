import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { builtFrom } from './server/built.ts'

export default defineConfig(({ mode }) => ({
  root: import.meta.dirname,
  base: './',
  plugins: [react(), ...(mode === 'standalone' ? [] : [builtFrom()])],
  build: {
    outDir: mode === 'standalone' ? 'dist-standalone' : 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    target: 'es2023',
    // Without a server, the page needs the compiler at once, and not only when it is asked for.
    rolldownOptions: { checks: { ineffectiveDynamicImport: false } },
  },
  worker: { format: 'es' as const },
}))
