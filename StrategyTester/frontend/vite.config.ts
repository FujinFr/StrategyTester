// ÉCHAFAUDAGE — config Vite standard du template React (plugin JSX/TSX + hot reload).
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // '@/shared/ui' au lieu de '../../../shared/ui'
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
      '/api/memecoin': 'http://localhost:3001',
    },
  },
})
