import { defineConfig } from 'vite';

// base relative : l'app fonctionne aussi dans un sous-dossier (GitHub Pages).
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
