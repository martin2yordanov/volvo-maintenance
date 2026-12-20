import { defineConfig } from 'vitest/config'

// Unit tests only: pure modules under src/lib and the API route's checks. They
// need neither a browser nor Clerk nor a database.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.js'],
  },
})
