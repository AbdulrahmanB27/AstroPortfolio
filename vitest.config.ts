import { defineConfig } from 'vitest/config'

// The unit tests are of plain logic and of the content file: no browser, no scene.
export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/page.ts'] },
})
