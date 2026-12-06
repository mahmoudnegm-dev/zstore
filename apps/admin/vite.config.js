import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const API = process.env.VITE_API_TARGET || 'http://localhost:3000';
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: { port: 5174, proxy: { '/api': API, '/uploads': API } },
});

