import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// The home-screen icons, rasterized from the favicon. It is full bleed, so one image serves as both
// the plain and the maskable icon: its ring sits well inside the maskable safe zone.
const SOURCE = new URL('../public/favicon.svg', import.meta.url)
const ICONS = { 'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512 }

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })

try {
  for (const [name, size] of Object.entries(ICONS)) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.goto(SOURCE.href)
    const output = fileURLToPath(new URL(`../public/${name}`, import.meta.url))
    await page.screenshot({ path: output, clip: { x: 0, y: 0, width: size, height: size } })
    await page.close()
    console.log(`Wrote ${output}`)
  }
} finally {
  await browser.close()
}
