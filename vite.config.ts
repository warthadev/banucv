// vite.config.ts
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'url'
import path from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const cacheImageMotionPlugin = (): Plugin => ({
  name: 'cache-image-motion',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url && req.url.startsWith('/image/motion/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
      next()
    })
  },
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url && req.url.startsWith('/image/motion/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
      next()
    })
  },
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const API_URL = env.VITE_API_URL?.trim() || 'https://warthadev-backend.onrender.com'

  return {
    plugins: [react(), cacheImageMotionPlugin()],
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(API_URL),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@app': path.resolve(__dirname, './src/app'),
        '@pages': path.resolve(__dirname, './src/pages'),
        '@features': path.resolve(__dirname, './src/features'),
        '@ui': path.resolve(__dirname, './src/components/ui'),
        '@hooks': path.resolve(__dirname, './src/hooks'),
        '@store': path.resolve(__dirname, './src/store'),
        '@lib': path.resolve(__dirname, './src/lib'),
        '@styles': path.resolve(__dirname, './src/styles'),
        '@animations': path.resolve(__dirname, './src/animations'),
      },
    },
    server: {
      host: true,
      allowedHosts: ['conductional-marcelene-unmanageable.ngrok-free.dev'],
      historyApiFallback: true,
      watch: {
        usePolling: true,
        interval: 100,
      },
      proxy: {
        '/telegram': {
          target: API_URL,
          changeOrigin: true,
          secure: false,
        },
        '/extract': {
          target: API_URL,
          changeOrigin: true,
          secure: false,
        },
        '/token': {
          target: API_URL,
          changeOrigin: true,
          secure: false,
        },
        '/hf-api': {
          target: 'https://huggingface.co',
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/hf-api/, ''),
        },
      },
    },
    preview: {
      headers: {},
    },
    build: {
      chunkSizeWarningLimit: 1000,
    },
  }
})
