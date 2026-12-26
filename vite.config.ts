import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
    },
  },
  // 三个窗口入口：主界面 / 快速添加 / 设置
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    // Electron 44 = Chromium 152。原先锁 chrome124 是为了兼容 Electron 33，
    // 现在可以放开，让 esbuild 不再做无谓的降级转译（产物更小、语法更现代）。
    target: 'chrome152',
    sourcemap: false,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'src/renderer/index.html'),
        quick: resolve(__dirname, 'src/renderer/quick.html'),
        settings: resolve(__dirname, 'src/renderer/settings.html'),
      },
    },
  },
  server: {
    port: 5273,
    strictPort: true,
  },
});