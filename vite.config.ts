import { defineConfig } from 'vitest/config';

// base relativa: o mesmo build funciona no GitHub Pages (subpasta) e localmente.
export default defineConfig({
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
  },
});
