import { defineConfig } from 'vite';

// Relative paths, so the built game works from any address,
// including GitHub Pages' https://<user>.github.io/<repo>/.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
