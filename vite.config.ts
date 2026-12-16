import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const { VITE_SITE_URL: site } = loadEnv(mode, '.', 'VITE_')
  return {
    base: './',
    server: { strictPort: true },
    // The page's one import(), the music, needs nothing loaded beside it, so Vite never writes a
    // <link rel="modulepreload"> and its polyfill for one would ship in the largest script with nothing to do.
    build: { modulePreload: { polyfill: false } },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'pages-social-preview',
        transformIndexHtml(html) {
          if (!site) return html
          const home = site.replace(/\/?$/, '/')
          return {
            html: html.replaceAll('content="./og-preview.png"', `content="${new URL('og-preview.png', home).href}"`),
            tags: [{ tag: 'meta', attrs: { property: 'og:url', content: home }, injectTo: 'head' }],
          }
        },
      },
      {
        // The offline shell: src/sw.js, told which cache this build is and what to put in it first.
        name: 'offline-shell',
        apply: 'build',
        enforce: 'post',
        generateBundle(_, bundle) {
          const files = Object.keys(bundle).filter((file) => /\.(html|js|css)$/.test(file)).sort()
          const build = createHash('sha256')
          for (const file of files) {
            const output = bundle[file]
            build.update(output.type === 'chunk' ? output.code : output.source)
          }
          // A first visit fetches its fonts before the worker controls the page, so they would never pass through
          // it: the Latin faces every paradigm is set in go into the cache with the build, for a page opened
          // offline. Fontsource names each file by its subset; latin-ext and the other scripts are left to the network.
          const fonts = Object.keys(bundle).filter((file) => /-latin-(?!ext-)[^/]*\.woff2$/.test(file)).sort()
          const precache = ['./', ...files.filter((file) => file !== 'index.html'), ...fonts]
          this.emitFile({
            type: 'asset',
            fileName: 'sw.js',
            source: `const CACHE = 'broke-glass-${build.digest('hex').slice(0, 12)}'\nconst PRECACHE = ${JSON.stringify(precache)}\n${readFileSync('src/sw.js', 'utf8')}`,
          })
        },
      },
    ],
  }
})
