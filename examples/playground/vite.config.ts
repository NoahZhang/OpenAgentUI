import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: {
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    target: 'es2023',
    // This page needs the compiler at once, and not only when it is asked for.
    rolldownOptions: { checks: { ineffectiveDynamicImport: false } },
  },
  worker: { format: 'es' as const },
})
