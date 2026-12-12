import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/**
 * Production CSP meta tag (note: frame-ancestors is enforced via HTTP headers in firebase.json,
 * as browsers ignore frame-ancestors inside <meta> tags).
 * Injected only during production builds so Vite dev HMR inline scripts continue working seamlessly.
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.google.com https://www.gstatic.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseappcheck.googleapis.com https://www.google.com https://www.gstatic.com https://api.open-meteo.com https://archive-api.open-meteo.com https://get.geojs.io",
  "frame-src https://www.google.com https://www.recaptcha.net https://*.firebaseapp.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function productionCspPlugin(): Plugin {
  return {
    name: 'fleetpulse-production-csp',
    transformIndexHtml(_html, ctx) {
      if (!ctx.bundle) return [];
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: PRODUCTION_CSP,
          },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), productionCspPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-firestore',
              test: /node_modules[\\/](@firebase[\\/]firestore|@grpc)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-firebase',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-lunar',
              test: /node_modules[\\/]lunar-javascript[\\/]/,
              priority: 18,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor-misc',
              test: /node_modules[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
