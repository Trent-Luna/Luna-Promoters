import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  // The app imports through "@/…" (tsconfig paths). Without the same alias
  // here, any test that touches those imports fails to load.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // tsconfig says jsx: preserve (Next compiles it). Tests that render a
  // component need the automatic runtime, as Next uses, or React is undefined.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
