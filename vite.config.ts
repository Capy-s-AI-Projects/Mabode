import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Tauri sets TAURI_ENV_PLATFORM when it runs the dev server or build.
const platform = process.env.TAURI_ENV_PLATFORM

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep Rust errors visible in the terminal when run through `tauri dev`.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    // WebView2 (Windows) is Chromium; macOS uses the system WebKit.
    target: platform === 'windows' ? 'chrome110' : 'safari16',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    // A desktop app loads its bundle from disk, so one large chunk is fine.
    chunkSizeWarningLimit: 2500,
    // The catalog's data grows with the catalog, not with the app: a file and a budget of its own.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'catalog', test: /src\/catalog\/(models|textures)\/.*\.json/ }] } },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
