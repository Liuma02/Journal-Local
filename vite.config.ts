/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// Tauri sets TAURI_DEV_HOST when running `tauri android dev` on a physical device.
const host = process.env.TAURI_DEV_HOST

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Keep Rust/Tauri errors visible in the terminal.
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  // Pre-bundle the export libraries together with JSZip at start-up, so the dev server
  // doesn't re-optimise (and mismatch chunks) the first time a report is exported.
  optimizeDeps: { include: ['jszip', 'pptxgenjs', 'jspdf', 'jspdf-autotable'] },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    target: 'es2022',
    // The start-up chunk is React + router + the Supabase client (~175 kB gzipped); every
    // module page and the PDF/PowerPoint/Excel exporters are loaded on demand.
    chunkSizeWarningLimit: 650,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
  },
})
