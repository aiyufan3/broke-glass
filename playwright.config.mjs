import { defineConfig } from '@playwright/test'

// PLAYWRIGHT_PREVIEW=1 runs the suite against the production bundle in dist/ (npm run build first);
// otherwise it runs against the dev server, where development-only warnings also fail the suite.
const preview = process.env.PLAYWRIGHT_PREVIEW === '1'
// The performance budgets (tests/perf.spec.mjs) run on their own with `npm run test:perf`, never in the release suite.
const perf = process.env.PLAYWRIGHT_PERF === '1'
const origin = preview ? 'http://127.0.0.1:4173' : 'http://127.0.0.1:5173'

export default defineConfig({
  testDir: './tests',
  // Pure-function suites run under Vitest (npm run test:unit); Playwright owns the browser.
  testIgnore: perf ? '**/unit/**' : ['**/unit/**', '**/perf.spec.mjs'],
  testMatch: perf ? 'perf.spec.mjs' : undefined,
  // A `test.only` left in would run alone and pass: on CI it fails the run instead.
  forbidOnly: !!process.env.CI,
  fullyParallel: false,
  use: {
    baseURL: process.env.SHOWCASE_URL || origin,
    viewport: { width: 1440, height: 980 },
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    // A failed test leaves its last screen in test-results/, which CI uploads, and outside the performance
    // budgets its trace as well: recording a trace costs the frames those budgets time.
    screenshot: 'only-on-failure',
    trace: perf ? 'off' : 'retain-on-failure',
  },
  webServer: process.env.SHOWCASE_URL ? undefined : {
    command: preview ? 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort' : 'npm run dev',
    url: origin,
    reuseExistingServer: !process.env.CI,
  },
})
