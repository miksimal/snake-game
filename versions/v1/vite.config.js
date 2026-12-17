import { defineConfig } from 'vite';

export default defineConfig({
  base: '/v1/',
  build: {
    outDir: '../../dist/v1',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 5173,
    fs: { allow: ['../..'] },
  },
});
