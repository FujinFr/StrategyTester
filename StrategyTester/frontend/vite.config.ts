// Vite: React plugin, aliases, dev proxy, tests.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // '@/common/components' instead of '../../../common/components'
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // types generated from Rust (memecoin/: `cargo test`)
      '@bindings': fileURLToPath(new URL('../memecoin/bindings', import.meta.url)),
    },
  },
  // Vite's own default (Safari 16.4) rewrites `max-width` media queries in a syntax older Safari drops with their rules
  build: { cssTarget: ['chrome87', 'edge88', 'firefox78', 'safari14'] },
  server: {
    // in dev the front calls relative URLs and Vite sends them to the right service
    // (in production, nginx does the same)
    proxy: {
      '/api/accounts': 'http://localhost:3002',
      '/api/backtest': 'http://localhost:8080',
      '/api/market-data': 'http://localhost:8080',
      '/api/strategy': 'http://localhost:8080',
      '/api/memecoin': 'http://localhost:3001',
    },
  },
  // Vitest: component tests in a fake DOM; files next to the code they cover (*.test.ts[x])
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
