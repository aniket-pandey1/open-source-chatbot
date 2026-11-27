import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    base: env.VITE_BASE_PATH || '/open-source-chatbot/',
    plugins: [react(), tailwindcss()],
    worker: {
      format: 'es',
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
