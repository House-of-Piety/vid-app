import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// GitHub Pages project site: https://house-of-piety.github.io/vid-app/
const BASE = '/vid-app/';

/**
 * Content Security Policy for the built site (GitHub Pages can't send headers, so it's a <meta>).
 * The app may only load its own files and talk to api.github.com (Online packs): even injected
 * code couldn't send the GitHub token or anything else to another host. 'unsafe-inline' scripts are
 * needed by practice pages, which run in a sandboxed srcdoc iframe that inherits this policy (and
 * stay walled off from the app's storage by the sandbox). 'wasm-unsafe-eval': pdf.js image decoders.
 * Not applied in dev (Vite's HMR needs inline scripts and websockets).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' https://api.github.com blob: data:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

export default defineConfig({
  base: BASE,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: (html: string) => html.replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Chapter Player',
        short_name: 'Chapters',
        description: 'Reproductor sin conexión de audio y vídeo locales con capítulos, reanudación y VR tipo Cardboard.',
        lang: 'es',
        display: 'standalone',
        orientation: 'any',
        start_url: BASE,
        scope: BASE,
        theme_color: '#121212',
        background_color: '#121212',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // .mjs = the pdf.js worker (read-along panel)
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
