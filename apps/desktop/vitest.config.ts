import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './vitest.setup.ts',
    exclude: ['tests/ipc.test.cjs', 'node_modules'],
    alias: {
      'react-dom/test-utils': 'react-dom'
    }
  },
});
