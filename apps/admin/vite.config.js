import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const API = process.env.VITE_API_TARGET || 'http://localhost:3000';
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  build: { target: 'es2019', cssCodeSplit: true, rollupOptions: { output: { manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom'] } } } },
  server: { port: 5174, proxy: { '/api': API, '/uploads': API } },
});

