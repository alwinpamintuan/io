import { defineConfig } from 'vitest/config';
import { geometryPlugin } from './scripts/geometryPlugin.ts';
import { seoPlugin } from './scripts/seoPlugin.ts';

export default defineConfig({
  base: './',
  plugins: [geometryPlugin(), seoPlugin()],
  build: {
    rolldownOptions: {
      output: {
        // Keep the stable Three.js modules cacheable across changes to the workstation.
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /[/\\]three[/\\]build[/\\]three\.core\.js$/ },
            { name: 'three-renderer', test: /[/\\]three[/\\]build[/\\]three\.module\.js$/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    clearMocks: true,
  },
});
