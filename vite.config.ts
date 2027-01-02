import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { page } from './tools/page/plugin'

// Relative base: the build works unchanged at https://user.github.io/, at
// https://user.github.io/<repo>/ and from any static file server.
export default defineConfig({
  base: './',
  plugins: [react(), page()],
  server: { port: 5180, strictPort: false },
  preview: { port: 4180 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin/index.html'),
      },
      output: {
        // React and the store have a file of their own: the plain page needs them, and must not have to
        // download the 3D libraries to get them. Everything else from a package belongs to the 3D scene.
        manualChunks(id) {
          // (the build's own loader of later files goes with React, or the first file would fetch the 3D one for it)
          if (id.includes('vite/preload-helper')) return 'react'
          const pkg = id.replace(/\\/g, '/').split('/node_modules/').pop()
          if (pkg === undefined || pkg === id.replace(/\\/g, '/') || /\.css$/.test(pkg)) return undefined
          if (/^(react|react-dom|scheduler|zustand|use-sync-external-store)\//.test(pkg)) return 'react'
          if (/^three\/(?!examples\/)/.test(pkg)) return 'three'
          if (/^gsap\//.test(pkg)) return 'gsap'
          return 'r3f'
        },
      },
    },
  },
})
