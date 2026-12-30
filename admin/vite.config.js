import { defineConfig } from 'vite';

const proxy = {
  '/api/v1/local-review/': {
    target: process.env.ADMIN_API_ORIGIN || 'http://127.0.0.1:8088',
    changeOrigin: true,
    bypass(req) {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
        || req.headers['sec-fetch-site'] !== 'same-origin') return false;
      req.headers['x-local-review'] = 'vite';
    },
  },
};
export default defineConfig({
  server: { proxy, host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { proxy, host: '127.0.0.1' },
});
