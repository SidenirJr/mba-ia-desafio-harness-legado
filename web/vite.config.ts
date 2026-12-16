import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Porta vem do scripts/up.sh (uma por cópia); 5173 é o padrão avulso.
export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.WEB_PORT) || 5173,
    strictPort: true,
  },
})
