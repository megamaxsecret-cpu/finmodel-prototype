import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Относительные пути работают и локально, и на GitHub Pages
  // в подпапке /<repository>/.
  base: './',
  server: { port: 5173, host: '127.0.0.1' },
});
