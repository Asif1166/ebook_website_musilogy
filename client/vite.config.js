import react from '@vitejs/plugin-react';
import dotenv from 'dotenv';
import { defineConfig } from 'vite';

// Facebook and WhatsApp previews need absolute links, so index.html's
// %SITE_URL% comes from the server's PUBLIC_URL.
const { parsed = {} } = dotenv.config({ path: '../server/.env', quiet: true, processEnv: {} });
const siteUrl = (process.env.PUBLIC_URL ?? parsed.PUBLIC_URL ?? '').replace(/\/+$/, '');

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'site-url',
      transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', siteUrl),
    },
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
});
