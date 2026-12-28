// ÉCHAFAUDAGE — config Vite standard du template React (plugin JSX/TSX + hot reload).
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // '@/common/components' au lieu de '../../../common/components'
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // types générés depuis Rust (memecoin/: `cargo test`)
      '@bindings': fileURLToPath(new URL('../memecoin/bindings', import.meta.url)),
    },
  },
  server: {
    // en dev, le front appelle des URL RELATIVES ; Vite les renvoie au bon service
    // (en prod, c'est nginx qui fera la même chose)
    proxy: {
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
