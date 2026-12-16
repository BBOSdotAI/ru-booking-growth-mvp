import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  root: 'client',
  base: '/vn-booking/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: path.resolve('dist'),
    emptyOutDir: true
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3456',
      '/go': 'http://localhost:3456',
      '/voucher': 'http://localhost:3456',
      '/track': 'http://localhost:3456',
      '/promo': 'http://localhost:3456',
      '/assets': 'http://localhost:3456'
    }
  }
});
