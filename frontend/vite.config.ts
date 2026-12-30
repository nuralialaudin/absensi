import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Konfigurasi Vite untuk halaman absensi React (attendance.html dan attendance-verify.html).
// Hasil build ditulis ke assets/attendance-app/ agar dapat disajikan statis
// bersama halaman lain tanpa langkah build di server (PRD 3: Web + PWA).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'assets/attendance-app',
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve(__dirname, 'src/main.tsx'),
      output: {
        entryFileNames: 'attendance-app.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => (assetInfo.name?.endsWith('.css') ? 'attendance-app.css' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
