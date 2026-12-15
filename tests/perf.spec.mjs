import { expect, test } from '@playwright/test'
import { focus, gallery, throttled } from './perf-budgets.mjs'

/*
 * Performance budgets in the browser. Not part of the default `npm run test:e2e` run: start it
 * with `npm run test:perf`, which serves the production bundle (npm run build first). Every
 * budget lives in tests/perf-budgets.mjs. Each test prints what it measured, so a CI log is
 * enough to tighten a budget later.
 */

const paradigms = ['field', 'wetware', 'quantum', 'telemetry', 'spatial', 'strata', 'infinity', 'aero']
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
// rAF timestamps are coarsened to a tenth of a ms, so an interval of 3 vsyncs at 60 Hz reads 50.0 or 50.1. On a slowed
// phone, whose budgets are whole vsyncs, each interval is read in whole vsyncs before the median is taken.
const vsyncs = (ms) => Math.round(ms * 60 / 1000) * 1000 / 60

test.use({ viewport: { width: 1440, height: 980 } })

test('the index stays free of long tasks', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.plate[data-plate]')).toHaveCount(paradigms.length)
  // Let every plate paint its settled frame before the window opens.
  await page.waitForTimeout(1000)
  const tasks = await page.evaluate((window) => new Promise((resolve) => {
    const durations = []
    const observer = new PerformanceObserver((list) => { for (const entry of list.getEntries()) durations.push(entry.duration) })
    observer.observe({ type: 'longtask' })
    setTimeout(() => { observer.disconnect(); resolve(durations) }, window)
  }), gallery.observeMs)
  const longest = Math.max(0, ...tasks)
  const total = tasks.reduce((sum, duration) => sum + duration, 0)
  console.log(`index: ${tasks.length} long tasks in ${gallery.observeMs} ms, longest ${longest.toFixed(1)} ms, total ${total.toFixed(1)} ms`)
  expect(longest, 'longest task').toBeLessThanOrEqual(gallery.longestTaskMs)
  expect(total, 'total long-task time').toBeLessThanOrEqual(gallery.totalLongTaskMs)
})

for (const id of paradigms) {
  test(`${id} holds its frame budget in focus`, async ({ page }) => {
    const medians = []
    const tails = []
    for (let run = 0; run < focus.runs; run++) {
      await page.goto(`./#${id}`)
      await page.evaluate(() => document.fonts.ready)
      const intervals = await page.evaluate(({ warmupMs, sampleMs }) => new Promise((resolve) => {
        const out = []
        let previous = 0
        let start = 0
        const tick = (now) => {
          if (!start) start = now
          if (now - start > warmupMs) {
            if (previous) out.push(now - previous)
            previous = now
          }
          if (now - start < warmupMs + sampleMs) requestAnimationFrame(tick)
          else resolve(out)
        }
        requestAnimationFrame(tick)
      }), focus)
      const sorted = [...intervals].sort((a, b) => a - b)
      medians.push(median(sorted))
      tails.push(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))])
    }
    const frame = median(medians)
    const p95 = median(tails)
    console.log(`${id}: rAF median ${frame.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms (runs: ${medians.map((m, i) => `${m.toFixed(1)}/${tails[i].toFixed(1)}`).join(', ')})`)
    expect(frame, 'median frame interval').toBeLessThanOrEqual(focus.medianFrameMs)
    expect(p95, 'p95 frame interval').toBeLessThanOrEqual(focus.p95FrameMs)
  })
}

/** Frame intervals, sorted, while the probe sweeps a loop over the FieldOS relief for one sample window. */
async function sweepProbe(page, [x, y, rx, ry]) {
  const box = await page.locator('.field-os').boundingBox()
  await page.evaluate(() => {
    window.intervals = []
    let previous = 0
    const tick = (now) => {
      if (previous) window.intervals.push(now - previous)
      previous = now
      if (!window.stopped) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const start = Date.now()
  for (let step = 0; Date.now() - start < focus.sampleMs; step++) {
    await page.mouse.move(box.x + box.width * (x + rx * Math.cos(step / 9)), box.y + box.height * (y + ry * Math.sin(step / 9)))
  }
  const intervals = await page.evaluate(() => { window.stopped = true; return window.intervals.slice(3) })
  return intervals.sort((a, b) => a - b)
}

test('field holds its frame budget with the probe pressing the relief as it moves', async ({ page }) => {
  // A moving probe re-samples the ground round itself on every frame: the one FieldOS frame that is not laid down from its cache.
  await page.goto('./#field')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(focus.warmupMs)
  const sorted = await sweepProbe(page, [.5, .6, .3, .18])
  const frame = median(sorted)
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))]
  console.log(`field, probe moving: rAF median ${frame.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms over ${sorted.length} frames`)
  expect(frame, 'median frame interval').toBeLessThanOrEqual(focus.medianFrameMs)
  expect(p95, 'p95 frame interval').toBeLessThanOrEqual(focus.p95FrameMs)
})

test('on a phone with a slow CPU, a moving probe lays the relief again only round itself', async ({ browser, baseURL }) => {
  // At dpr 3 the ground is a 1131 × 2508 layer: redrawn whole, with every contour, on each frame the probe moves, it costs
  // a slowed phone several frames. Only the cells the probe changed are laid again, through a clip.
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true })
  const page = await context.newPage()
  await page.goto('./#field')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(focus.warmupMs)
  const session = await context.newCDPSession(page)
  await session.send('Emulation.setCPUThrottlingRate', { rate: throttled.rate })
  const sorted = await sweepProbe(page, [.66, .7, .16, .07])
  const frame = median(sorted)
  console.log(`field, probe moving on a phone at ${throttled.rate}x CPU: rAF median ${frame.toFixed(2)} ms, p95 ${sorted[Math.floor(sorted.length * .95)].toFixed(2)} ms over ${sorted.length} frames`)
  expect(median(sorted.map(vsyncs)), 'median frame interval, in whole vsyncs').toBeLessThanOrEqual(throttled.probeMedianMs)
  await context.close()
})

test('on a phone with a slow CPU, the fall into a well is no slower than the plate it replaced', async ({ browser, baseURL }) => {
  // Each frame of the fall samples, contours and shades the whole ground again, at every other grid point, and lays it
  // straight onto the canvas: the costliest FieldOS frames. Measured from the tap until the fall reads 1.00 (open ≥ .995),
  // short of the landing itself.
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true })
  const page = await context.newPage()
  await page.goto('./#field')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(focus.warmupMs)
  const session = await context.newCDPSession(page)
  await session.send('Emulation.setCPUThrottlingRate', { rate: throttled.rate })
  await page.evaluate(() => {
    window.intervals = []
    const host = document.querySelector('.field-os')
    let previous = 0
    const tick = (now) => {
      if (previous) window.intervals.push(now - previous)
      previous = now
      if (host.style.getPropertyValue('--fall') === '1.00') window.landed = true
      else requestAnimationFrame(tick)
    }
    document.querySelectorAll('.field-node')[2].click()
    requestAnimationFrame(tick)
  })
  await page.waitForFunction(() => window.landed, null, { timeout: 10_000 })
  const sorted = await page.evaluate(() => window.intervals.sort((a, b) => a - b))
  const frame = median(sorted)
  console.log(`field, falling into a well on a phone at ${throttled.rate}x CPU: rAF median ${frame.toFixed(2)} ms, p95 ${sorted[Math.floor(sorted.length * .95)].toFixed(2)} ms over ${sorted.length} frames`)
  expect(sorted.length, 'frames of the fall').toBeGreaterThan(10)
  expect(median(sorted.map(vsyncs)), 'median frame interval, in whole vsyncs').toBeLessThanOrEqual(throttled.fallMedianMs)
  await context.close()
})
