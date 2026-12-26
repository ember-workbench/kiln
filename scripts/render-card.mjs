#!/usr/bin/env node
// `node scripts/render-card.mjs`: renders docs/site/og-image.png, the share image of the site
// (1200 × 630), from the landing page. Playwright comes from the desktop package, as in
// scripts/perf.mjs. CHROME_BIN names a Chrome or a Chromium; else the Playwright Chromium of a
// cloud dev container at /opt/pw-browsers/chromium. CI does not run it.
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderCard } from './workbench-footer/card.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium'
const executablePath =
  process.env.CHROME_BIN ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined)

const { chromium } = createRequire(join(ROOT, 'desktop', 'package.json'))('playwright-core')
const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(pathToFileURL(join(ROOT, 'docs/site/index.html')).href)
  await page.waitForLoadState('networkidle')
  await renderCard(page, join(ROOT, 'docs/site/og-image.png'))
} finally {
  await browser.close()
}
console.log('render-card: wrote docs/site/og-image.png')
