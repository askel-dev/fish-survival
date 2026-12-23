import { defineConfig } from 'vite';

// Two pages: the game for two on one computer, and the game for one.
export default defineConfig({ build: { rolldownOptions: { input: ['index.html', 'one.html'] } } });
