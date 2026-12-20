import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    host: true,
    watch: {
      ignored: ['**/server/**', '**/mobile/**', '**/tests/**', '**/dist/**', '**/glisse/**'],
    },
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000',
        changeOrigin: true,
      },
      '/ws': {
        target: process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !dep.includes('players-data')),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/shared/data/players') || norm.includes('/src/data/players')) {
            return 'players-data';
          }
          if (norm.includes('/node_modules/')) {
            if (norm.includes('framer-motion') || norm.includes('lucide-react')) {
              return 'icons-motion';
            }
            if (norm.includes('/react/') || norm.includes('/react-dom/') || norm.includes('/react-router')) {
              return 'react-vendor';
            }
          }
        }
      }
    },
    chunkSizeWarningLimit: 1200
  }
})
