import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * The Android app (`--mode app`) ships only what it runs: not the website's domain file or the press kit
 * (3 MB of clips and images, linked from the pages by absolute URL for link previews).
 */
function appOnlyFiles(): Plugin {
  let outDir = ''
  return {
    name: 'mean-chess:app-only-files',
    apply: (_config, env) => env.mode === 'app',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      for (const file of ['CNAME', 'press']) rmSync(resolve(outDir, file), { recursive: true, force: true })
    },
  }
}

// Served from the root of meanchess.siddheshthapa.com, so base is '/'.
// Real HTML entry points (welcome, /play/, /tutorial/, /rules/, /online/, /privacy/, /support/) let GitHub Pages serve every page
// without a client-side router.
export default defineConfig({
  base: '/',
  plugins: [react(), appOnlyFiles()],
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    play: resolve(import.meta.dirname, 'play/index.html'),
    tutorial: resolve(import.meta.dirname, 'tutorial/index.html'),
    rules: resolve(import.meta.dirname, 'rules/index.html'),
    online: resolve(import.meta.dirname, 'online/index.html'),
    privacy: resolve(import.meta.dirname, 'privacy/index.html'),
    support: resolve(import.meta.dirname, 'support/index.html'),
  },
})
