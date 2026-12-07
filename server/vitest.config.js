import os from 'node:os'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Tests run against an in-memory MongoDB (mongodb-memory-server) — never Atlas,
// and never Resend or Google: nothing leaves this machine.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
    // Each test file starts its own in-memory database; one at a time keeps memory low
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000, // the first run downloads the MongoDB binary
    env: {
      NODE_ENV: 'test',
      INGEST_API_KEY: 'test-ingest-key-0123456789abcdef0123456789',
      ADMIN_API_KEY: 'test-admin-key-0123456789abcdef01234567890',
      DUPLICATE_WINDOW_MINUTES: '15',
      SHEETS_SYNC_ENABLED: 'false',
      MONGODB_URI: '',
      // Email stays off unless a test switches it on — and fetch is disabled anyway (tests/setup.js)
      EMAIL_MODE: 'off',
      RESEND_API_KEY: 'test-resend-key-not-real',
      EMAIL_TEST_RECIPIENT: 'qa-inbox@example.com',
      // A throwaway folder per run, removed by tests/pdf.test.js; never the real storage folder
      REPORT_STORAGE_PATH: path.join(os.tmpdir(), `axamp-reports-test-${process.pid}`),
    },
  },
})
