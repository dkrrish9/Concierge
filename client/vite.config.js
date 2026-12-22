import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '..'), '');
  const rawHost = env.HOST || process.env.HOST || '127.0.0.1';
  const connectHost =
    !rawHost || rawHost === '0.0.0.0' || rawHost === '::'
      ? '127.0.0.1'
      : rawHost.includes(':') && !rawHost.startsWith('[')
        ? `[${rawHost}]`
        : rawHost;
  const apiTarget =
    env.VITE_API_TARGET ||
    process.env.VITE_API_TARGET ||
    `http://${connectHost}:${env.PORT || process.env.PORT || 3001}`;

  const apiProxy = {
    '/api': {
      target: apiTarget,
      changeOrigin: false,
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: apiProxy,
    },
    preview: {
      port: 5173,
      proxy: apiProxy,
    },
  };
});
