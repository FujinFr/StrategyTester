// ÉCHAFAUDAGE — config Vite standard du template React (plugin JSX/TSX + hot reload).
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})
