import { defineConfig } from 'vite';

// Target ES2015 / Safari 12 so the game runs cleanly on iPad mini 4 (iOS 12).
// Base matches the GitHub Pages repository name: https://<user>.github.io/sun-farm/
export default defineConfig({
  base: '/sun-farm/',
  build: {
    target: ['es2015', 'safari12'],
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
