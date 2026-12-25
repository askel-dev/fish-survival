import { defineConfig } from 'vite';

// The game for two on one computer, the game for one, and the device benchmark.
export default defineConfig({ build: { rolldownOptions: { input: ['index.html', 'one.html', 'bench.html'] } } });
