import { join } from 'node:path'
import type { PlaywrightTestConfig } from '@playwright/test'
import screens from './playwright.screens.config'

// The look of the main screens, compared with the pictures in tests/pictures/look. Same database and build as the screen tests.
// After an intended change of the look: npm run test:pictures -- --update-snapshots, and look at the new pictures.
const pictures: PlaywrightTestConfig = {
  ...screens,
  testDir: 'tests/pictures',
  // the same fonts on every computer: those in tests/pictures/fonts, and none from the internet
  use: {
    ...screens.use,
    launchOptions: {
      ...screens.use?.launchOptions,
      args: ['--font-render-hinting=none', '--disable-lcd-text'],
      env: { ...process.env, FONTCONFIG_FILE: join(__dirname, 'tests/pictures/fonts/fonts.conf') } as Record<
        string,
        string
      >,
    },
  },
  snapshotPathTemplate: '{testDir}/look/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, threshold: 0.2 } },
}

export default pictures
