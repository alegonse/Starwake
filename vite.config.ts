import { defineConfig } from 'vite';

// Relative paths, so the built game works from any address,
// including GitHub Pages' https://<user>.github.io/<repo>/.
export default defineConfig({
  base: './',
  // A label shown on the title screen, so it's easy to tell which version is running.
  define: {
    __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
