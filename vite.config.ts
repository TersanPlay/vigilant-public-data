import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const cloudflareDevelopment = process.env.CLOUDFLARE_DEV === '1'

export default defineConfig(({ command }) => ({
  plugins: [...(command === 'build' || cloudflareDevelopment ? [cloudflare()] : []), react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(here, 'src') } },
  server: {
    port: 5173,
    strictPort: true,
    ...(cloudflareDevelopment ? { allowedHosts: ['assets.local'] } : {}),
    ...(cloudflareDevelopment ? {} : {
      proxy: {
        '/api': 'http://localhost:4174',
        '/files': 'http://localhost:4174',
      },
    }),
  },
}))
