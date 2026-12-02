import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const djangoRoutes = [
  'api', 'static', 'media', 'admin', 'health',
  'login', 'logout', 'access-pending', 'activate', 'password-reset', 'register',
  'registration', 'request-access', 'resend-verification', 'signup', 'verify-email', 'verify-recovery-email',
  'dashboard', 'workspaces', 'onboarding', 'platform', 'crm', 'chat', 'conversations', 'bookings', 'services',
  'features', 'pricing', 'book-demo', 'privacy', 'terms',
];

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Keep the browser on one origin for Django sessions and CSRF checks.
      [`^/(?:${djangoRoutes.join('|')})(?:/|[?]|$)`]: {
        target: process.env.DJANGO_DEV_ORIGIN || 'http://127.0.0.1:8000',
        changeOrigin: false,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../static/dist'),
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
