import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    assetsInlineLimit: 0,
  },
  test: {
    // archive/ is a local, git-ignored copy of removed material, including its old tests.
    exclude: [...configDefaults.exclude, 'archive/**'],
  },
})
