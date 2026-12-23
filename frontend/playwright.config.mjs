import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  use: {
    channel: process.env.NEKOKAN_TEST_BROWSER_CHANNEL,
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  },
})
