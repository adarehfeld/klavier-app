import { defineConfig } from 'vite'

export default defineConfig({
  // Relative Pfade: läuft auf GitHub Pages im Unterordner und lokal
  base: './',
  build: { target: 'safari18', chunkSizeWarningLimit: 12000, rollupOptions: { input: ['index.html', 'techniktest.html'] } },
  server: { fs: { allow: ['..'] } },
})
