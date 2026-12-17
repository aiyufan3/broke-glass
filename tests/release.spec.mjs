import { test as base, expect } from '@playwright/test'
import { CORE, LETTERS, SOMATA, createTissue, figure, framed } from '../src/themes/wetware/tissue.ts'

const test = base.extend({
  page: async ({ page }, use) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (['warning', 'error'].includes(message.type())) errors.push(message.text())
    })
    await use(page)
    expect(errors).toEqual([])
  },
})

const names = ['FieldOS', 'WetwareOS', 'QuantumOS', 'TelemetryOS', 'SpatialOS', 'StrataOS', 'InfinityOS', 'AeroOS']
const launchers = ['.field-node', '.wet-cell', '.quantum-coordinate', '.tel-row', '.spatial-plane', '.strata-bed', '.infinity-orb', '.aero-orb']
const surfaces = ['.field-os', '.wet-os', '.quantum-os', '.telemetry-os', '.spatial-os', '.strata-os', '.infinity-os', '.aero-os']
const plateLabel = (i) => `PL. ${String(i + 1).padStart(2, '0')}`
// The switcher shows plate numbers; each name starts with its number, then the paradigm.
const switchTo = (page, i) => page.getByRole('navigation', { name: 'Switch theme' }).getByRole('button', { name: `${String(i + 1).padStart(2, '0')} ${names[i]}`, exact: true }).click()
const prompt = (page) => page.getByRole('textbox', { name: 'Console command' })
const log = (page) => page.getByRole('log', { name: 'Console logs' })
const style = (page, selector, property) => page.locator(selector).first().evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property)
const frame = (page, selector) => page.locator(selector).first().evaluate((canvas) => canvas.toDataURL())
const park = (page) => page.mouse.move(6, 6)
const tools = ['.field-workspace', '.wet-legend', '.quantum-workspace', '.tel-bay', '.spatial-chamber', '.strata-gallery', '.infinity-room', '.aero-column']
const fullCanvases = ['.field-map', '.wet-tissue', '.quantum-sky', '.spatial-corridor', '.strata-section', '.infinity-field', '.aero-tank']

/** sRGB channels, 0 to 255, of the first colour in a computed value: rgb(…) or color(srgb …). */
function channels(value) {
  const srgb = /color\(srgb ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)/.exec(value)
  return srgb ? srgb.slice(1, 4).map((channel) => Math.round(Number(channel) * 255)) : value.match(/[\d.]+/g).slice(0, 3).map(Number)
}

function contrastOf(a, b) {
  const linear = (value) => { const unit = value / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4 }
  const luminance = (value) => { const [r, g, b] = channels(value).map(linear); return .2126 * r + .7152 * g + .0722 * b }
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + .05) / (dark + .05)
}

/** A soft keyboard raised: the window loses height, the screen it is on does not. Returns once the page has drawn it. */
async function raiseKeyboard(page, height) {
  const metrics = await page.evaluate(() => ({ width: innerWidth, screenWidth: screen.width, screenHeight: screen.height, deviceScaleFactor: devicePixelRatio }))
  await page.evaluate(() => {
    window.keyboardRaised = new Promise((resolve) => addEventListener('resize', () => requestAnimationFrame(() => requestAnimationFrame(resolve)), { once: true }))
  })
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setDeviceMetricsOverride', { ...metrics, height, mobile: true })
  await page.evaluate(() => window.keyboardRaised)
}

/**
 * The least contrast between the strip's ink and what its labels are set on: the strip is shot with its
 * text lifted off, and every pixel under every label is read.
 */
async function stripContrast(page) {
  const strip = page.locator('.specimen-strip')
  const ink = channels(await strip.evaluate((element) => getComputedStyle(element).color))
  const area = await strip.boundingBox()
  const boxes = await strip.evaluate((element) => [...element.querySelectorAll('button, [aria-live]')].map((label) => {
    const range = document.createRange()
    range.selectNodeContents(label)
    const { left, top, width, height } = range.getBoundingClientRect()
    return { left, top, width, height }
  }))
  const lift = await page.addStyleTag({ content: '.specimen-strip, .specimen-strip * { color: transparent !important; }' })
  const shot = await page.screenshot({ clip: area })
  await lift.evaluate((tag) => tag.remove())
  return page.evaluate(async ({ png, ink, area, boxes }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const ratio = image.width / area.width
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const linear = (value) => { const unit = value / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4 }
    const luminance = (r, g, b) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b)
    const inkLight = luminance(...ink)
    let least = 21
    for (const box of boxes) {
      for (let y = Math.max(0, Math.floor((box.top - area.y) * ratio)); y < Math.min(image.height, Math.ceil((box.top + box.height - area.y) * ratio)); y++) {
        for (let x = Math.max(0, Math.floor((box.left - area.x) * ratio)); x < Math.min(image.width, Math.ceil((box.left + box.width - area.x) * ratio)); x++) {
          const i = (y * image.width + x) * 4
          const [dark, light] = [inkLight, luminance(data[i], data[i + 1], data[i + 2])].sort((a, b) => a - b)
          least = Math.min(least, (light + .05) / (dark + .05))
        }
      }
    }
    return least
  }, { png: shot.toString('base64'), ink, area, boxes })
}

/**
 * Controls in the specimen that meet WCAG 2.5.8 at the specimen's own size but not as a phone draws it:
 * 24 × 24 CSS px, or a 24 px circle on the control's centre that meets no other control and no other
 * small control's circle.
 */
/** Targets that pass WCAG 2.5.8 at the specimen's own size and fail as drawn, inside the frame given: a phone's surface by default. */
function brokenTargets(page, within = '.bare-surface') {
  return page.evaluate((within) => {
    const surface = document.querySelector(within)
    const frame = surface.getBoundingClientRect()
    const scale = frame.height / 836
    const targets = [...surface.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=slider], [tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.closest('[inert]') && !element.disabled && getComputedStyle(element).visibility !== 'hidden')
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 2 && box.height > 2)
      .map(({ element, box }) => ({
        name: element.getAttribute('aria-label') || element.textContent.trim().slice(0, 24),
        x: (box.left - frame.left) / scale, y: (box.top - frame.top) / scale, w: box.width / scale, h: box.height / scale,
      }))
    const passes = (target, s) => {
      if (target.w * s >= 24 && target.h * s >= 24) return true
      const cx = (target.x + target.w / 2) * s
      const cy = (target.y + target.h / 2) * s
      return targets.every((other) => {
        if (other === target) return true
        const dx = Math.max(other.x * s - cx, 0, cx - (other.x + other.w) * s)
        const dy = Math.max(other.y * s - cy, 0, cy - (other.y + other.h) * s)
        if (Math.hypot(dx, dy) < 12) return false
        const small = other.w * s < 24 || other.h * s < 24
        return !small || Math.hypot((other.x + other.w / 2) * s - cx, (other.y + other.h / 2) * s - cy) >= 24
      })
    }
    return targets.filter((target) => passes(target, 1) && !passes(target, scale)).map((target) => target.name)
  }, within)
}

async function drag(page, label, end) {
  const input = page.getByRole('slider', { name: label, exact: true })
  await input.scrollIntoViewIfNeeded()
  const box = await input.boundingBox()
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(end === 'min' ? box.x + 1 : box.x + box.width - 1, y, { steps: 4 })
  await page.mouse.up()
  await expect(input).toHaveValue(await input.getAttribute(end))
}

async function expectRedraw(page, selector, action) {
  const before = await frame(page, selector)
  await action()
  await expect.poll(() => frame(page, selector), { intervals: [20, 40, 80, 120] }).not.toBe(before)
}

// The canvas inside the disc of radius 40 around each centre, read on a copy so the live canvas is never read back.
function discs(page, centres) {
  return page.locator('.aero-tank').evaluate((canvas, centres) => {
    const ratio = canvas.width / 377
    const copy = new OffscreenCanvas(canvas.width, canvas.height)
    const context = copy.getContext('2d', { willReadFrequently: true })
    context.drawImage(canvas, 0, 0)
    return centres.map(([x, y]) => context.getImageData(Math.round((x - 40) * ratio), Math.round((y - 40) * ratio), Math.round(80 * ratio), Math.round(80 * ratio)).data.join())
  }, centres)
}

// Counts pixels of one kind on a copy of the canvas, so the live canvas is never read back.
// 'contour' is sepia line ink on the relief, darker and redder than any ground it is drawn on; 'fringe' is a red or cyan sample that is not white.
function countPixels(page, selector, kind) {
  return page.locator(selector).first().evaluate((canvas, kind) => {
    const copy = new OffscreenCanvas(canvas.width, canvas.height)
    const context = copy.getContext('2d', { willReadFrequently: true })
    context.drawImage(canvas, 0, 0)
    const pixels = context.getImageData(0, 0, copy.width, copy.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const red = pixels[i]
      const green = pixels[i + 1]
      if (kind === 'contour' ? red - pixels[i + 2] > 36 && red < 205 : Math.abs(red - green) > 100) count++
    }
    return count
  }, kind)
}

test('a timestamped stress event and command editing survive all eight native consoles', async ({ page }) => {
  // The boot log is stamped once and the status bar shows the minute: a fixed clock keeps the two from
  // straddling a minute boundary. Timers and frames keep running.
  await page.clock.setFixedTime(new Date('2026-01-01T09:41:30'))
  await page.goto('./#field')
  await page.locator('.field-node').first().click()
  await expect(prompt(page)).toBeFocused()
  const boot = await log(page).locator('time').first().textContent()
  await expect(page.locator('.status-bar time')).toHaveText(boot.slice(0, 5))
  await page.getByRole('button', { name: 'spike', exact: true }).click()
  const stamp = await log(page).locator('time').first().textContent()
  await page.keyboard.press('3')
  await expect(page.locator('.quantum-workspace h3')).toHaveText('Console')
  await expect(page.locator('.quantum-live-axis')).toContainText(/τ: [3-6]\d\.\d ms/)
  const state = await page.locator('.quantum-live-axis').textContent()
  await expect.poll(() => page.locator('.quantum-live-axis').textContent()).not.toBe(state)
  await page.keyboard.press('4')
  await expect(page.locator('.tel-bay h3')).toContainText('Console')
  await expect(log(page).locator('time').first()).toHaveText(stamp)
  await expect.poll(() => page.evaluate(() => document.querySelector('.tel-head time').textContent.startsWith(document.querySelector('.status-bar time').textContent))).toBe(true)
  for (const i of [4, 0, 1, 2, 5, 6, 7, 3]) {
    await switchTo(page, i)
    await expect(page.locator(surfaces[i])).toHaveAttribute('data-stress', 'true')
    await expect(log(page)).toContainText('Stress injection active')
    await expect(prompt(page)).toBeFocused()
    for (const word of ['help', 'scan', 'spike', 'status', 'clear']) {
      await expect(page.getByRole('button', { name: word, exact: true })).toBeVisible()
    }
    await prompt(page).fill('draft 26')
    await prompt(page).press('ArrowUp')
    await expect(prompt(page)).toHaveValue('spike')
    await prompt(page).press('ArrowDown')
    await expect(prompt(page)).toHaveValue('draft 26')
  }
  await prompt(page).fill('open telemetry')
  await prompt(page).press('Enter')
  await page.getByRole('button', { name: 'Link', exact: true }).click()
  await expect(page.locator('.tel-channel-label')).toHaveText('CH 03 / LINK')
  await expect(page.locator('.tel-mark')).toContainText('SEM–003')
  await switchTo(page, 4)
  await page.keyboard.press('Escape')
  await expect(page.locator('.spatial-window-1')).toContainText(/[3-6]\d\.\d MS/)
})

test('search disclosures and inspection actions work in each native geometry', async ({ page }) => {
  await page.goto('./#field')
  for (let i = 0; i < names.length; i++) {
    await switchTo(page, i)
    await page.locator(launchers[i]).nth(2).click()
    await page.getByRole('textbox', { name: 'Search nodes' }).fill('mycelial')
    const specimen = page.getByRole('button', { name: /Mycelial Relay/ })
    await specimen.click()
    await expect(specimen).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByText('A living junction that routes packets along branching filaments.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /Trace in Console|Send to nucleus|Observe in Console|Log specimen|Inspect in Console|Log to core|Seed in Console|Surface in Console/ }).click()
    await expect(log(page)).toContainText('W-116 · Mycelial Relay')
    await expect(prompt(page)).toBeFocused()
    await page.keyboard.press('Escape')
  }
  await switchTo(page, 4)
  await expect(page.locator('.spatial-window-2')).toContainText('1 / mycelial')
  await page.locator('.spatial-plane').nth(3).click()
  await page.getByRole('button', { name: 'Next track' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.spatial-window-3')).toContainText('02 / PLAY')
  await switchTo(page, 2)
  await expect(page.locator('.quantum-coordinate').last()).toContainText('65 Hz · emitting')
})

test('all twenty-four engine controls change what their engine draws', async ({ page }) => {
  // Reduced motion freezes every engine on its settled frame, so a changed frame can only come from a control.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#field')

  await drag(page, 'Gravity Warp', 'min')
  await park(page)
  const massless = await frame(page, '.field-map')
  await page.locator('.field-node').first().hover()
  await page.waitForTimeout(160)
  expect(await frame(page, '.field-map')).toBe(massless)
  await expectRedraw(page, '.field-map', () => drag(page, 'Gravity Warp', 'max'))
  await park(page)
  await expectRedraw(page, '.field-map', () => page.locator('.field-node').first().hover())
  await park(page)
  const contourInk = () => countPixels(page, '.field-map', 'contour')
  await drag(page, 'Contour Levels', 'min')
  const sparse = await contourInk()
  await drag(page, 'Contour Levels', 'max')
  expect(await contourInk()).toBeGreaterThan(sparse * 2)
  // A still frame is a short exposure: at full Orbit Drift every grain draws the path it came along, at 0 none has moved.
  await drag(page, 'Orbit Drift', 'min')
  await park(page)
  const still = await frame(page, '.field-map')
  await drag(page, 'Orbit Drift', 'max')
  await park(page)
  const trails = await page.evaluate(async (urls) => {
    const [before, after] = await Promise.all(urls.map(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, image.width, image.height).data
    }))
    let changed = 0
    for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 24) changed++
    return changed / (before.length / 4)
  }, [still, await frame(page, '.field-map')])
  console.log(`FieldOS: Orbit Drift 0 to 100 changes ${(trails * 100).toFixed(2)} % of the still frame`)
  expect(trails).toBeGreaterThan(.001)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await drag(page, 'Orbit Drift', 'min')
  await expect.poll(async () => {
    const first = await frame(page, '.field-map')
    await page.waitForTimeout(160)
    return first === await frame(page, '.field-map')
  }, { timeout: 8000 }).toBe(true)
  await expectRedraw(page, '.field-map', () => drag(page, 'Orbit Drift', 'max'))

  await switchTo(page, 1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectRedraw(page, '.wet-tissue', () => drag(page, 'Impregnation', 'max'))
  await expectRedraw(page, '.wet-tissue', () => drag(page, 'Arborisation', 'min'))
  await expectRedraw(page, '.wet-tissue', () => drag(page, 'Conduction Velocity', 'max'))

  await switchTo(page, 2)
  await expectRedraw(page, '.quantum-sky', () => drag(page, 'Particle Count', 'min'))
  await expectRedraw(page, '.quantum-sky', () => drag(page, 'Collapse Force', 'max'))
  const fringes = () => countPixels(page, '.quantum-sky', 'fringe')
  await drag(page, 'RGB Dispersion', 'min')
  const neutral = await fringes()
  await drag(page, 'RGB Dispersion', 'max')
  expect(await fringes()).toBeGreaterThan(neutral + 100)

  await switchTo(page, 3)
  await drag(page, 'Scan Sweep Rate', 'max')
  await expect(page.locator('.tel-period')).toHaveText('1.40 s/pass')
  await expectRedraw(page, '.tel-wave canvas', () => drag(page, 'Signal Noise', 'max'))
  await expectRedraw(page, '.tel-surface', () => drag(page, 'Thermal Gain', 'min'))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expectRedraw(page, '.tel-surface', () => page.waitForTimeout(60))

  await switchTo(page, 4)
  await drag(page, 'Perspective Depth', 'min')
  expect(await style(page, '.spatial-view', 'perspective')).toBe('500px')
  await expect.poll(() => style(page, '.spatial-scene', 'transform')).toMatch(/^matrix(3d)?\((1, 0, 0, 1, 0, 0|1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)\)$/)
  const level = await style(page, '.spatial-scene', 'transform')
  await drag(page, 'Parallax Tilt', 'max')
  await expect.poll(() => style(page, '.spatial-scene', 'transform'), { intervals: [20, 40, 60] }).not.toBe(level)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectRedraw(page, '.spatial-corridor', () => drag(page, 'Chamber Fog', 'max'))

  await switchTo(page, 5)
  await expectRedraw(page, '.strata-section', () => drag(page, 'Deposition Rate', 'max'))
  await expect(page.locator('.strata-head p')).toContainText('30 beds')
  await expect(page.locator('.strata-readout')).toContainText('/30')
  await expectRedraw(page, '.strata-section', () => drag(page, 'Compaction', 'min'))
  await drag(page, 'Tectonic Fold', 'min')
  await expectRedraw(page, '.strata-section', () => drag(page, 'Tectonic Fold', 'max'))

  await switchTo(page, 6)
  const readout = page.locator('.infinity-readout')
  await expectRedraw(page, '.infinity-field', () => drag(page, 'Proliferation', 'max'))
  const dense = Number((await readout.textContent()).match(/^(\d+) dots/)[1])
  await expectRedraw(page, '.infinity-field', () => drag(page, 'Proliferation', 'min'))
  await expect.poll(async () => Number((await readout.textContent()).match(/^(\d+) dots/)[1])).toBeLessThan(dense / 5)
  await expectRedraw(page, '.infinity-field', () => drag(page, 'Obliteration', 'max'))
  await expect(readout).toContainText('100% obliterated')
  await expectRedraw(page, '.infinity-field', () => drag(page, 'Infinity Depth', 'min'))
  await expect(readout).toContainText('· 4 rows')

  await switchTo(page, 7)
  const reading = page.locator('.aero-readout')
  await expect(reading).toHaveText('Sun 52° · 98% transmitted · orbs ×0.60')
  await expectRedraw(page, '.aero-tank', () => drag(page, 'Surface Tension', 'max'))
  await expectRedraw(page, '.aero-tank', () => drag(page, 'Refraction Index', 'max'))
  await expect(reading).toContainText('orbs ×1.33')
  await expectRedraw(page, '.aero-tank', () => drag(page, 'Sun Altitude', 'min'))
  await expect(reading).toContainText('Sun 0° · 0% transmitted')
})

test('an excited body repels its neighbour, and the silver moves to the cell that is selected', async ({ page }) => {
  await page.goto('./#field')
  await page.locator('.field-node').first().hover()
  // The neighbour is pushed away along the line between the two wells, whichever way that points.
  await expect.poll(() => page.locator('.field-node').nth(1).evaluate((el) => Math.hypot(...`${el.style.translate || '0'} 0`.split(' ').slice(0, 2).map(parseFloat)))).toBeGreaterThan(2)
  await switchTo(page, 1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The core is taken whole: its soma is silver black; a cell the silver only touched is brown.
  const soma = (x, y) => page.locator('.wet-tissue').evaluate((canvas, [x, y]) => {
    const ratio = canvas.width / 377
    const copy = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
    copy.drawImage(canvas, Math.round(x * ratio), Math.round(y * ratio), 1, 1, 0, 0, 1, 1)
    return [...copy.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }, [x, y])
  const [cellA, core] = [SOMATA[0], SOMATA[CORE]]
  expect((await soma(core.x, core.y))[0]).toBeLessThan(40)
  expect((await soma(cellA.x, cellA.y))[0]).toBeGreaterThan(100)
  // Brown, not bare: the latent silver, #8c5a1c, against the amber ground, #c27d26.
  const [red, green] = await soma(cellA.x, cellA.y)
  expect(red).toBeGreaterThanOrEqual(125)
  expect(red).toBeLessThanOrEqual(155)
  expect(green).toBeLessThan(100)
  // Touched while it holds the silver, the core fires: its arrows move on by one isochrone and come back
  // to the same frame. No tool opens.
  const resting = await frame(page, '.wet-tissue')
  await page.getByRole('button', { name: 'Agent Core', exact: true }).click()
  await expect.poll(() => frame(page, '.wet-tissue'), { intervals: [10, 30, 60] }).not.toBe(resting)
  await expect.poll(() => frame(page, '.wet-tissue')).toBe(resting)
  await expect(page.locator('.wet-legend')).toHaveCount(0)
  await page.locator('.wet-cell').first().click()
  await expect(page.locator('.wet-legend h3')).toHaveText('Console')
  await expect(page.locator('.wet-cell').first()).toHaveAttribute('aria-pressed', 'true')
  // The chosen cell is drawn alone at its own magnification: its soma is black where the figure puts it.
  const lens = figure(0)
  const chosen = { x: lens.s * cellA.x + lens.x, y: lens.s * cellA.y + lens.y }
  await expect.poll(async () => (await soma(chosen.x, chosen.y))[0]).toBeLessThan(40)
  // Every other cell gives its silver back entirely: where the core's soma was, clear of every process
  // of the magnified cell, the slide is bare amber.
  const { pieces } = framed(createTissue().cells[0], 0, 65)
  const clear = Math.min(...pieces.map((_, at) => at).filter((at) => at % 7 === 0).map((at) => Math.hypot(lens.s * pieces[at + 2] + lens.x - core.x, lens.s * pieces[at + 3] + lens.y - core.y)))
  expect(clear).toBeGreaterThan(10)
  expect((await soma(core.x, core.y))[0]).toBeGreaterThan(180)
  await page.locator('.wet-key').getByRole('button', { name: /Agent Core/ }).click()
  await expect(page.locator('.wet-legend')).toHaveCount(0)
  await expect.poll(async () => (await soma(core.x, core.y))[0]).toBeLessThan(40)
})

test('a WetwareOS tool view holds its cell alone, names the others in its legend, and E gives the silver back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#wetware')
  // Which launcher a tap at a point on the plate lands on, A to E as 0 to 4, or -1.
  const hit = (x, y) => page.locator('.wet-os').evaluate((host, [x, y]) => {
    const box = host.getBoundingClientRect()
    const scale = box.width / 377
    const button = document.elementFromPoint(box.left + x * scale, box.top + y * scale)?.closest('button')
    return [...host.querySelectorAll('.wet-cell, .wet-core')].indexOf(button)
  }, [x, y])
  const launchers = page.locator('.wet-cell, .wet-core')
  for (let cell = 0; cell < 4; cell++) {
    await page.locator('.wet-cell').nth(cell).click()
    await expect(page.locator('.wet-legend')).toBeVisible()
    const { s, x, y } = figure(cell)
    const at = (point) => ({ x: s * point.x + x, y: s * point.y + y })
    // Its launcher stands on its magnified soma, with its letter where the figure puts it.
    expect(await hit(at(SOMATA[cell]).x, at(SOMATA[cell]).y)).toBe(cell)
    expect(await hit(at(LETTERS[cell]).x, at(LETTERS[cell]).y)).toBe(cell)
    for (let other = 0; other <= CORE; other++) {
      if (other === cell) continue
      // No other cell is on the plate, and nothing in the field takes a tap meant for it.
      await expect(launchers.nth(other)).toBeHidden()
      for (const point of [SOMATA[other], LETTERS[other]]) expect(await hit(point.x, point.y), `cell ${other} in the tool of ${cell}`).not.toBe(other)
    }
    // The other four are named in the legend's last line, in the caption's words, each a word to tap.
    const names = ['Console', 'Telemetry', 'Neural Search', 'Media', 'Agent Core']
    await expect(page.locator('.wet-key button')).toHaveText(names.map((name, index) => `${'ABCDE'[index]},\u00a0${name}`).filter((_, index) => index !== cell))
    const scale = (await page.locator('.wet-os').boundingBox()).width / 377
    for (const button of await page.locator('.wet-key button').all()) expect((await button.boundingBox()).height / scale).toBeGreaterThan(23.99)
    await page.keyboard.press('Escape')
    await expect(page.locator('.wet-legend')).toHaveCount(0)
  }
  // The key line moves the silver from cell to cell, and E gives it back to the core, returning focus to
  // the launcher of the cell that held it.
  await page.locator('.wet-cell').first().click()
  await page.locator('.wet-key').getByRole('button', { name: /Telemetry/ }).click()
  await expect(page.locator('.wet-legend h3')).toHaveText('Telemetry')
  await expect(page.locator('.wet-cell').nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.wet-cell').first()).toBeHidden()
  await page.locator('.wet-key').getByRole('button', { name: /Agent Core/ }).click()
  await expect(page.locator('.wet-legend')).toHaveCount(0)
  await expect(page.locator('.wet-cell').nth(1)).toBeFocused()
  await expect(launchers).toHaveCount(5)
  for (const launcher of await launchers.all()) await expect(launcher).toBeVisible()
})

test('the camera travels through an aperture and the chamber reports arrival', async ({ page }) => {
  await page.goto('./#spatial')
  const flight = (name) => page.locator('.spatial-os').evaluate((el, name) => Number(el.style.getPropertyValue(name)), name)
  await page.locator('.spatial-plane').nth(1).click()
  await expect.poll(() => flight('--dive')).toBeGreaterThan(0)
  await expect.poll(() => flight('--arrive')).toBe(1)
  await expect(page.locator('.spatial-wall h3')).toHaveText('Telemetry')
  await page.getByRole('button', { name: /Exit chamber/ }).click()
  await expect.poll(() => flight('--dive')).toBe(0)
  await expect(page.locator('.spatial-plane').nth(1)).toBeFocused()
})

test('drilling a formation opens a gallery in its bed and backfill returns to the surface', async ({ page }) => {
  await page.goto('./#strata')
  const variable = (name) => page.locator('.strata-os').evaluate((el, name) => parseFloat(el.style.getPropertyValue(name)), name)
  const launcher = page.locator('.strata-bed').nth(1)
  await launcher.click()
  await expect.poll(() => variable('--strata-open')).toBeGreaterThan(.99)
  await expect.poll(() => variable('--strata-height')).toBeGreaterThan(340)
  await expect(page.locator('.strata-gallery h3')).toHaveText('Telemetry')
  await expect(page.locator('.strata-readout')).toContainText('Probe')
  await park(page)
  await expect(page.locator('.strata-readout')).toContainText(/^Core \d{3}\.\d m · \d+\.\d ka · bed \d\d\/16$/)
  await page.getByRole('button', { name: 'Backfill' }).click()
  await expect.poll(() => variable('--strata-open')).toBeLessThan(.01)
  await expect(page.locator('.strata-gallery')).toHaveCount(0)
  await expect(launcher).toBeFocused()
})

test('touching an orb swallows the viewer into its room, commands seed dots there, and stepping out returns to the field', async ({ page }) => {
  // Reduced motion: every frame is the settled one, so a changed frame can only come from what the command did.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#infinity')
  const swell = () => page.locator('.infinity-os').evaluate((el) => parseFloat(el.style.getPropertyValue('--infinity-swell')))
  const dots = async () => Number((await page.locator('.infinity-readout').textContent()).match(/^(\d+) dots/)[1])
  const orb = page.locator('.infinity-orb').first()
  await orb.click()
  await expect.poll(swell).toBe(1)
  await expect(page.locator('.infinity-room h3')).toHaveText('Console')
  await expect(prompt(page)).toBeFocused()
  const before = await dots()
  // The burst lands on the room's own floor, in the canvas the viewer is inside.
  await expectRedraw(page, '.infinity-field', () => page.getByRole('button', { name: 'spike', exact: true }).click())
  await expect.poll(dots).toBeGreaterThan(before)
  // Under load the pulse runs through the room as well.
  const calm = await frame(page, '.infinity-field')
  await prompt(page).fill('open telemetry')
  await prompt(page).press('Enter')
  await expect(page.locator('.infinity-room h3')).toHaveText('Telemetry')
  await expect.poll(() => frame(page, '.infinity-field')).not.toBe(calm)
  await page.getByRole('button', { name: 'Step out' }).click()
  await expect.poll(swell).toBe(0)
  await expect(page.locator('.infinity-room')).toHaveCount(0)
  await expect(page.locator('.infinity-orb').nth(1)).toBeFocused()

  // Entering again while an orb is still closing puts the viewer back in a live tool.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await orb.click()
  await expect.poll(swell).toBeGreaterThan(.99)
  await page.getByRole('button', { name: 'Step out' }).click()
  await orb.click()
  await expect(prompt(page)).toBeFocused()
})

test('a released orb floats on the waterline with its tool in the clear water, commands leave beads in the meniscus, and at the index of water the orbs are gone', async ({ page }) => {
  // Reduced motion: every frame is the settled one, so a changed frame can only come from what was done.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#aero')
  const lift = () => page.locator('.aero-os').evaluate((el) => el.style.getPropertyValue('--aero-lift'))
  const orb = page.locator('.aero-orb').first()
  await orb.click()
  await expect.poll(lift).toBe('1.000')
  await expect(page.locator('.aero-column h3')).toHaveText('Console')
  await expect(prompt(page)).toBeFocused()
  // Each command nucleates a bubble on the floor; settled, its bead stands in the meniscus. The same command again is
  // the next release, so its bead is a new one somewhere else and the last one's film has drained.
  await expectRedraw(page, '.aero-tank', () => page.getByRole('button', { name: 'scan', exact: true }).click())
  await expectRedraw(page, '.aero-tank', () => page.getByRole('button', { name: 'scan', exact: true }).click())
  await expectRedraw(page, '.aero-tank', () => page.getByRole('button', { name: 'spike', exact: true }).click())
  await expect(page.locator('.aero-os')).toHaveAttribute('data-stress', 'true')
  // With Telemetry open the waterline is the latency trace, and the float rides it.
  const rough = await frame(page, '.aero-tank')
  await prompt(page).fill('open telemetry')
  await prompt(page).press('Enter')
  await expect(page.locator('.aero-column h3')).toHaveText('Telemetry')
  await expect.poll(() => frame(page, '.aero-tank')).not.toBe(rough)
  // With the orb, the stress and the controls held, only the trace moves: each new sample redraws the tank.
  const reading = await frame(page, '.aero-tank')
  await expect.poll(() => frame(page, '.aero-tank')).not.toBe(reading)
  await page.getByRole('button', { name: 'Sink', exact: true }).click()
  await expect.poll(lift).toBe('0.000')
  await expect(page.locator('.aero-column')).toHaveCount(0)
  await expect(page.locator('.aero-orb').nth(1)).toBeFocused()
  // At the index of water a sphere is not there: the tank redraws without the orbs, and their captions stay.
  const index = page.getByRole('slider', { name: 'Refraction Index', exact: true })
  await index.focus()
  await expectRedraw(page, '.aero-tank', async () => { for (let i = 0; i < 25; i++) await index.press('ArrowRight') })
  await expect(page.locator('.aero-readout')).toContainText('orbs ×1.00')
  await expect(page.locator('.aero-orb span').first()).toBeVisible()
  // Gone, not drawn differently. With the sun down the water at every station is the same whatever the surface does,
  // and a released orb leaves its station for the waterline while the flood keeps the other three at the index of
  // water: every station must read exactly as it does then.
  const sun = page.getByRole('slider', { name: 'Sun Altitude', exact: true })
  await sun.focus()
  await expectRedraw(page, '.aero-tank', () => sun.press('Home'))
  const centres = await page.locator('.aero-orb').evaluateAll((orbs) => orbs.map((orb) => orb.style.translate.split(' ').map(parseFloat)))
  const gone = await discs(page, centres)
  for (let station = 0; station < 4; station++) {
    await page.locator('.aero-orb').nth(station).click()
    await expect.poll(lift).toBe('1.000')
    const left = await discs(page, centres)
    for (let at = 0; at < 4; at++) expect(left[at] === gone[at], `with orb ${station} released, station ${at} at the index of water shows a mark`).toBe(true)
    await page.getByRole('button', { name: 'Sink', exact: true }).click()
    await expect.poll(lift).toBe('0.000')
  }

  // Releasing again while the orb is still sinking puts the operator back in a live tool.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await orb.click()
  await expect.poll(lift).toBe('1.000')
  await page.getByRole('button', { name: 'Sink', exact: true }).click()
  // A click waits for the orb to stop moving, which is after the sink. Focus is back on the orb at once: release it
  // from the keyboard while its tool, inert, is still there.
  await expect(orb).toBeFocused()
  await expect(page.locator('.aero-column[inert]')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(prompt(page)).toBeFocused()
})

test('every letter of a FieldOS name, wherever the ground sets it, is part of its launcher', async ({ page }) => {
  // The names are set on the canvas between two contours and bend as the ground does: each glyph is caught as it
  // is drawn, and the point under its middle must belong to that module's launcher, at both ends of Gravity Warp,
  // at its default (the frame the gallery, the silhouette and the settled baseline show), and at both ends of
  // Contour Levels, where a name moves by up to half an interval.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    window.glyphs = []
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      if (this.canvas.classList.contains('field-map') && /8\.4px/.test(this.font) && text.trim()) {
        const { e, f } = this.getTransform()
        window.glyphs.push([text, e / this.canvas.width, f / this.canvas.height])
      }
      return fill.call(this, text, x, y)
    }
  })
  await page.goto('./#field')
  await page.evaluate(() => document.fonts.ready)
  for (const [label, end] of [['Gravity Warp', 'min'], ['Gravity Warp', 'max'], [null, 'default'], ['Contour Levels', 'min'], ['Contour Levels', 'max']]) {
    if (label) await drag(page, label, end)
    else {
      // Settings persist across a reload: the defaults come back only once they are cleared.
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      await expect(page.getByRole('slider', { name: 'Gravity Warp', exact: true })).toHaveValue('58')
    }
    await park(page)
    await page.locator('.field-map').evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }))
    const strays = await page.evaluate(() => {
      const names = [...document.querySelectorAll('.field-node')].map((node) => node.getAttribute('aria-label'))
      const box = document.querySelector('.field-map').getBoundingClientRect()
      const letters = names.flatMap((name) => [...name.toUpperCase().replace(' ', '')].map((letter) => [name, letter]))
      const drawn = window.glyphs.slice(-letters.length)
      return letters.filter(([name, letter], index) => {
        const [text, u, v] = drawn[index]
        const launcher = document.elementFromPoint(box.left + u * box.width, box.top + v * box.height)?.closest('.field-node')
        return text !== letter || launcher?.getAttribute('aria-label') !== name
      }).map(([name, letter]) => `${name}: ${letter}`)
    })
    expect(strays, `${label ?? 'Gravity Warp'} ${end}`).toEqual([])
  }
})

test('on a phone a finger scrubs the FieldOS Media ring round the floor, and the page does not take the drag for a scroll', async ({ browser, baseURL }) => {
  // On a phone the specimen is drawn at its own size and the page scrolls. The ring is an SVG circle, and Chromium reads
  // touch-action only on a box: unless the track's box refuses panning, the browser cancels the pointer and scrolls.
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.goto('./#field')
    await page.locator('.field-node').nth(3).evaluate((node) => node.click())
    const track = page.locator('.field-track')
    await expect(track).toBeVisible()
    await page.locator('.field-workspace').evaluate((tool) => tool.scrollIntoView({ block: 'center' }))
    await page.evaluate(() => {
      window.cancelled = 0
      document.addEventListener('pointercancel', () => window.cancelled++, true)
    })
    const scrolled = await page.evaluate(() => document.scrollingElement.scrollTop)
    expect(scrolled).toBeGreaterThan(0)
    // A finger set on the ring at three o'clock and slid round it to five: a sixth of a turn past the quarter.
    const box = await track.boundingBox()
    const radius = box.width / 2 * 144 / 150
    const at = (turn) => ({ x: box.x + box.width / 2 + Math.cos(turn) * radius, y: box.y + box.height / 2 + Math.sin(turn) * radius })
    const session = await context.newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] })
    for (let step = 1; step <= 11; step++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(step / 11 * Math.PI / 3)] })
      await page.waitForTimeout(16)
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const seek = page.getByRole('slider', { name: 'Playback position' })
    const duration = Number(await seek.getAttribute('max'))
    await expect.poll(async () => Math.abs(Number(await seek.inputValue()) - (1 / 6 + 1 / 4) * duration)).toBeLessThan(1)
    expect(await page.evaluate(() => window.cancelled)).toBe(0)
    expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(scrolled)
  } finally {
    await context.close()
  }
})

/**
 * The music is synthesised in the page and reaches the speakers through one gain: a tap on it listens without changing
 * what is heard. The handlers the page gives the lock screen and the media keys are kept, to be called as they would be.
 */
const tapMusic = (page) => page.addInitScript(() => {
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && this instanceof GainNode) window.speakers = this
    return connect.call(this, target, ...rest)
  }
  const handle = MediaSession.prototype.setActionHandler
  window.handlers = {}
  MediaSession.prototype.setActionHandler = function (action, handler) {
    window.handlers[action] = handler
    return handle.call(this, action, handler)
  }
})

/** The music's level over half a second, in dBFS. */
const levelOf = (page) => () => page.evaluate(async () => {
  const analyser = window.speakers.context.createAnalyser()
  analyser.fftSize = 2048
  window.speakers.connect(analyser)
  const wave = new Float32Array(analyser.fftSize)
  let sum = 0
  for (let read = 0; read < 10; read++) {
    await new Promise((done) => setTimeout(done, 50))
    analyser.getFloatTimeDomainData(wave)
    for (const value of wave) sum += value * value
  }
  window.speakers.disconnect(analyser)
  return 10 * Math.log10(sum / (10 * wave.length) + 1e-15)
})

test('Media plays the core\'s music: Play is heard, Pause and Sound fall silent, and the system\'s media controls drive it', async ({ page }) => {
  await tapMusic(page)
  const loaded = []
  page.on('request', (request) => { if (/\/(src\/audio\/music\.ts|assets\/music-[\w-]+\.js)$/.test(request.url())) loaded.push(request.url()) })
  const level = levelOf(page)
  const shown = () => page.evaluate(() => [navigator.mediaSession.metadata?.title, navigator.mediaSession.playbackState])
  const seek = page.getByRole('slider', { name: 'Playback position' })
  const sound = page.getByRole('button', { name: 'Sound' })

  await page.goto('./#field')
  await page.locator('.field-node').nth(3).click()
  // Sound is on until it is muted, as on any player; the music is not in the first script, it loads with the first Play.
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  expect(loaded).toEqual([])
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!window.speakers)).toBe(true)
  expect(loaded).toHaveLength(1)
  await expect.poll(level, { message: 'heard on Play' }).toBeGreaterThan(-40)
  await expect.poll(shown).toEqual(['SUB-HARMONIC DRIFT', 'playing'])

  // Pause fades the music out, the room's tail with it, within a quarter of a second: the output is let go only after.
  const tail = await page.evaluate(async () => {
    const analyser = window.speakers.context.createAnalyser()
    analyser.fftSize = 2048
    window.speakers.connect(analyser)
    const wave = new Float32Array(analyser.fftSize)
    ;[...document.querySelectorAll('button')].find((button) => button.textContent === 'Pause').click()
    const paused = performance.now()
    await new Promise((done) => setTimeout(done, 150))
    let sum = 0
    let reads = 0
    while (performance.now() - paused < 350) {
      analyser.getFloatTimeDomainData(wave)
      for (const value of wave) sum += value * value
      reads++
      await new Promise((done) => setTimeout(done, 40))
    }
    window.speakers.disconnect(analyser)
    return 10 * Math.log10(sum / (reads * wave.length) + 1e-15)
  })
  expect(tail, 'dBFS from 150 to 350 ms after Pause').toBeLessThan(-50)
  await expect.poll(level, { message: 'silent on Pause' }).toBeLessThan(-90)
  await expect.poll(shown).toEqual(['SUB-HARMONIC DRIFT', 'paused'])
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(level, { message: 'heard again on Play' }).toBeGreaterThan(-40)
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(level, { message: 'silent with Sound off' }).toBeLessThan(-90)
  await sound.click()
  await expect.poll(level, { message: 'heard again with Sound on' }).toBeGreaterThan(-40)

  // The lock screen, the notification and the media keys call these: they act on the core, and every view follows.
  await page.evaluate(() => window.handlers.nexttrack())
  await expect.poll(shown).toEqual(['XENO-SYNAPSE', 'playing'])
  await page.evaluate(() => window.handlers.seekto({ action: 'seekto', seekTime: 40 }))
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThanOrEqual(40)
  await expect.poll(level, { message: 'heard after a seek' }).toBeGreaterThan(-40)
  await page.evaluate(() => window.handlers.pause())
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect.poll(level, { message: 'silent on a pause from the system' }).toBeLessThan(-90)
  await page.evaluate(() => window.handlers.play())
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect.poll(level, { message: 'heard on a play from the system' }).toBeGreaterThan(-40)

  // Behind another tab the core keeps time while it plays, so the media keys act on the track that is heard.
  const before = Number(await seek.inputValue())
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }))
  await page.waitForTimeout(1200)
  const after = Number(await seek.inputValue())
  expect(after - before, 'seconds the core kept behind another tab').toBeGreaterThan(.8)
  expect(after - before, 'seconds the core kept behind another tab').toBeLessThan(2)
  // Paused and played again from there, it goes on from where it was paused: the time spent paused is not counted.
  await page.evaluate(() => window.handlers.pause())
  await page.waitForTimeout(3000)
  const paused = Number(await seek.inputValue())
  await page.evaluate(() => window.handlers.play())
  await page.waitForTimeout(500)
  expect(Number(await seek.inputValue()) - paused, 'seconds counted across a pause behind another tab').toBeLessThan(1)
  await page.evaluate(() => delete document.hidden)
  await expect.poll(level, { message: 'heard after a pause behind another tab' }).toBeGreaterThan(-40)
  expect(loaded).toHaveLength(1)
})

test('the music follows its output: paused by the system it pauses the core and plays again when the system resumes, and a stalled clock restarts it', async ({ page }) => {
  // What iOS does to a page's audio output, played on Chromium's: the output is interrupted (the lock screen's pause,
  // a call) and later resumed, or it claims to run while its clock stands still.
  await tapMusic(page)
  const level = levelOf(page)
  const play = page.getByRole('button', { name: 'Play', exact: true })
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  await page.goto('./#field')
  await page.locator('.field-node').nth(3).click()
  await play.click()
  await expect.poll(() => page.evaluate(() => !!window.speakers)).toBe(true)
  await expect.poll(level).toBeGreaterThan(-40)
  await page.evaluate(() => {
    Object.defineProperty(window.speakers.context, 'state', { configurable: true, get: () => 'interrupted' })
    window.speakers.context.dispatchEvent(new Event('statechange'))
  })
  await expect(play).toBeVisible()
  await expect.poll(level, { message: 'silent while the system holds it' }).toBeLessThan(-90)
  await page.evaluate(() => {
    delete window.speakers.context.state
    window.speakers.context.dispatchEvent(new Event('statechange'))
  })
  await expect(pause).toBeVisible()
  await expect.poll(level, { message: 'heard when the system resumes it' }).toBeGreaterThan(-40)
  // A clock that stands still for two seconds: the output is let go and taken again, as a Pause and a Play would, and
  // the transport plays on; once the clock moves, the music is set back in step and heard.
  await page.evaluate(() => {
    const context = window.speakers.context
    const now = context.currentTime
    window.restarts = 0
    const suspend = context.suspend.bind(context)
    context.suspend = () => { window.restarts++; return suspend() }
    Object.defineProperty(context, 'currentTime', { configurable: true, get: () => now })
  })
  await expect.poll(() => page.evaluate(() => window.restarts), { timeout: 5000, message: 'the output restarted' }).toBeGreaterThan(0)
  await expect(pause).toBeVisible()
  await page.evaluate(() => delete window.speakers.context.currentTime)
  await expect(pause).toBeVisible()
  await expect.poll(level, { message: 'heard once the clock moves' }).toBeGreaterThan(-40)
})

test('sound that cannot start is turned off and said once, and pressing Sound again tries again', async ({ browser, baseURL }) => {
  // Web Audio switched off, as Lockdown Mode or a browser setting does: the constructor throws.
  const context = await browser.newContext({ baseURL })
  try {
    const page = await context.newPage()
    await page.addInitScript(() => { window.AudioContext = function () { throw new Error('Web Audio is off') } })
    await page.goto('./#field')
    await page.locator('.field-node').nth(3).click()
    const sound = page.getByRole('button', { name: 'Sound' })
    const seek = page.getByRole('slider', { name: 'Playback position' })
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(sound).toHaveAttribute('aria-pressed', 'false')
    // Playing on without sound, a seek asks for nothing more.
    await seek.fill('20')
    await seek.fill('30')
    await sound.click()
    await expect(sound).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Control+k')
    await expect(log(page)).toContainText('Sound could not start.')
    expect((await log(page).innerText()).split('Sound could not start.').length - 1, 'warnings: the Play, then the Sound pressed again').toBe(2)
  } finally {
    await context.close()
  }
})

base('music that cannot be loaded turns Sound off and says so', async ({ browser, baseURL }) => {
  // A tab left open across a deploy asks for a build of the music that is gone. Outside the shared fixture: the
  // browser reports the failed load on its console, as it should.
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  try {
    const page = await context.newPage()
    await page.route(/\/(src\/audio\/music\.ts|assets\/music-[\w-]+\.js)$/, (route) => route.fulfill({ status: 404, body: '' }))
    await page.goto('./#field')
    await page.locator('.field-node').nth(3).click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Control+k')
    await expect(log(page)).toContainText('Sound could not start.')
  } finally {
    await context.close()
  }
})

test('the FieldOS Telemetry section names its reading for assistive technology', async ({ page }) => {
  // The latency is lettered on the section as a spot height is; the drawing is an image named by the reading.
  await page.goto('./#field')
  await page.locator('.field-node').nth(1).click()
  await expect(page.getByRole('img', { name: /^Latency \d+\.\d ms$/ })).toBeVisible()
})

test('on a dense phone the FieldOS map falls at one pixel to the CSS pixel with its floor laid, and lands at full resolution, filled to the shore', async ({ browser, baseURL }) => {
  // Every frame of the fall lays the ground again: a dense screen's map is laid at one canvas pixel to the CSS pixel and
  // the compositor scales it up. The floor is filled to its shore rather than shaded on the grid, in flight and at rest.
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true })
  try {
    const page = await context.newPage()
    await page.goto('./#field')
    await page.evaluate(() => document.fonts.ready)
    const sharp = await page.locator('.field-map').evaluate((canvas) => canvas.width)
    const frames = await page.evaluate(() => new Promise((done) => {
      const host = document.querySelector('.field-os')
      const canvas = host.querySelector('.field-map')
      const seen = []
      const tick = () => {
        const fall = host.style.getPropertyValue('--fall')
        // (200, 380) is on the floor at every moment: inside the singularity's shore at rest, and the floor's once landed.
        const pixel = canvas.getContext('2d').getImageData(Math.round(200 * canvas.width / 377), Math.round(380 * canvas.height / 836), 1, 1).data
        seen.push({ fall: Number(fall), width: canvas.width, pixel: [...pixel.slice(0, 3)] })
        if (fall === '1.00') done(seen)
        else requestAnimationFrame(tick)
      }
      document.querySelectorAll('.field-node')[2].click()
      requestAnimationFrame(tick)
    }))
    // At rest a dense phone's map has 2 canvas pixels or more to the CSS pixel; in flight it has one.
    expect(sharp).toBeGreaterThanOrEqual(2 * 377)
    const flying = frames.filter(({ fall }) => fall > .05 && fall < .95)
    expect(flying.length).toBeGreaterThan(3)
    for (const { fall, width } of flying) expect(width, `canvas width at fall ${fall}`).toBe(377)
    // The floor's ink, #161e26, in every frame of the fall.
    for (const { fall, pixel } of frames) expect(Math.max(...pixel.map((channel, at) => Math.abs(channel - [22, 30, 38][at]))), `floor at fall ${fall}`).toBeLessThanOrEqual(6)
    // The fall reads 1.00 for its last thousandths; once the camera rests on the floor the map is laid sharp again.
    await expect.poll(() => page.locator('.field-map').evaluate((canvas) => canvas.width)).toBe(sharp)
    // Landed, the shore is a circle of 150 px round the workspace at (188.5, 437), stroked 3.4 px wide: 2.5 px inside it is
    // the floor's ink, 2.5 px outside the bare ground.
    const [inside, outside] = await page.locator('.field-map').evaluate((canvas) => [147.5, 152.5].map((radius) => [...canvas.getContext('2d')
      .getImageData(Math.round(188.5 * canvas.width / 377), Math.round((437 - radius) * canvas.height / 836), 1, 1).data.slice(0, 3)]))
    expect(Math.max(...inside.map((channel, at) => Math.abs(channel - [22, 30, 38][at]))), `inside the shore: ${inside}`).toBeLessThanOrEqual(6)
    expect(Math.min(...outside), `outside the shore: ${outside}`).toBeGreaterThan(150)
  } finally {
    await context.close()
  }
})

test('opening a tool moves keyboard focus into it and closing it returns focus to its launcher, in every paradigm', async ({ page }) => {
  await page.goto('./#field')
  for (let i = 0; i < names.length; i++) {
    await switchTo(page, i)
    const launcher = page.locator(launchers[i]).nth(1)
    await launcher.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator(tools[i])).toBeVisible()
    await expect.poll(() => page.evaluate((selector) => {
      const tool = document.querySelector(selector)
      const focused = document.activeElement
      return Boolean(tool && focused && focused !== document.body && tool.contains(focused) && !focused.closest('[inert]'))
    }, tools[i]), { message: `${names[i]}: focus did not enter the tool` }).toBe(true)
    await page.keyboard.press('Escape')
    await expect(launcher, `${names[i]}: focus did not return to the launcher`).toBeFocused()
    // The launcher's name is its module, not a reading that changes every tick.
    await expect(launcher).toHaveAccessibleName(/^Telemetry/)
    await expect(launcher).not.toHaveAccessibleName(/\d/)
    // Instrument readouts are not live regions: the console log is the one channel that announces.
    await expect(page.locator('.iphone-screen output:not([aria-live="off"]):not([aria-hidden="true"])')).toHaveCount(0)
  }
  // Focus the operator has placed on the lab's own controls is not pulled into the specimen when a tool closes.
  await switchTo(page, 6)
  await page.locator(launchers[6]).nth(1).click()
  const fader = page.getByRole('slider', { name: 'Proliferation', exact: true })
  await fader.focus()
  await page.keyboard.press('Escape')
  await expect(page.locator(tools[6])).toBeHidden()
  await expect(fader).toBeFocused()

  // With a tool open, the number keys still walk the paradigms: a mounting tool does not take focus into a field.
  await switchTo(page, 0)
  await page.locator(launchers[0]).nth(2).click()
  await expect(page.getByRole('textbox', { name: 'Search nodes' })).toBeVisible()
  for (const [key, id] of [['2', 'wetware'], ['3', 'quantum'], ['4', 'telemetry']]) {
    await page.keyboard.press(key)
    await expect(page).toHaveURL(new RegExp(`#${id}$`))
  }
  await expect(page.getByRole('textbox', { name: 'Search nodes' })).toHaveValue('')
  await page.keyboard.press('Escape')

  // QuantumOS keeps its prompt on screen: a command that opens a tool leaves the prompt ready for the next one.
  await switchTo(page, 2)
  await prompt(page).focus()
  for (const [command, title] of [['open telemetry', 'Telemetry'], ['open media', 'Media']]) {
    await page.keyboard.type(command)
    await page.keyboard.press('Enter')
    await expect(page.locator('.quantum-workspace h3')).toHaveText(title)
    await expect(prompt(page)).toBeFocused()
  }
  await page.keyboard.press('Escape')

  // StrataOS: a console reopened while its gallery is still backfilling is a fresh visit, with the prompt focused.
  await switchTo(page, 5)
  const bed = page.locator(launchers[5]).first()
  await bed.focus()
  await page.keyboard.press('Enter')
  await expect(prompt(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await expect(prompt(page)).toBeFocused()
  await page.keyboard.press('Escape')

  // Opening a plate with the console left open focuses the paradigm's title, not the prompt inside it.
  await page.locator(launchers[5]).first().click()
  await page.getByRole('button', { name: 'All plates' }).click()
  await page.getByRole('button', { name: 'PL. 06 StrataOS, open in focus mode' }).press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'StrataOS' })).toBeFocused()
  await page.keyboard.press('Escape')

  // Fullscreen replaces the tree: focus lands on the control that leaves it, and comes back to the one that entered.
  await page.getByRole('button', { name: 'Native Fullscreen' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Native Fullscreen' })).toBeFocused()
})

test('every canvas is sized for the scale it is shown at, on first paint and after a resize', async ({ browser, baseURL }) => {
  // A short window draws the focus device at about 0.79 of full size, far enough from 1 that a canvas sized
  // before the device was scaled cannot pass for one sized after.
  const context = await browser.newContext({ baseURL, deviceScaleFactor: 2, viewport: { width: 1440, height: 700 } })
  try {
    const page = await context.newPage()
    // Backing pixels per CSS pixel against what the frame loop should choose: the device ratio times the
    // scale the specimen is drawn at, held between 1 and 2.5.
    const mismatches = (scope) => page.evaluate(([scope, selectors]) => selectors.flatMap((selector) => {
      const canvas = document.querySelector(`${scope} ${selector}`)
      if (!canvas) return []
      const host = canvas.closest('section')
      const wanted = Math.min(2.5, Math.max(1, devicePixelRatio * host.getBoundingClientRect().width / host.offsetWidth))
      return Math.abs(canvas.width / canvas.offsetWidth - wanted) > .06 ? [`${selector}: ${(canvas.width / canvas.offsetWidth).toFixed(2)}, wanted ${wanted.toFixed(2)}`] : []
    }), [scope, fullCanvases])
    // In the focus device the surface is drawn a little under full size: the backing store follows that
    // scale. No resize is sent, so a ratio measured before the device was scaled would stay wrong.
    for (const id of ['field', 'strata', 'infinity', 'aero']) {
      await page.goto(`./#${id}`)
      await expect(page.locator('.focus-device canvas').first()).toBeVisible()
      await expect.poll(() => mismatches('.focus-device')).toEqual([])
    }

    await page.goto('./#field')
    await page.getByRole('button', { name: 'Native Fullscreen' }).click()
    await expect(page.locator('.native-surface .field-map')).toBeVisible()
    await expect.poll(() => mismatches('.native-surface')).toEqual([])
    const before = await page.locator('.native-surface .field-map').evaluate((canvas) => canvas.width)
    // A smaller window draws the surface smaller; once the resize has settled the canvas follows it.
    await page.setViewportSize({ width: 700, height: 520 })
    await expect.poll(() => page.locator('.native-surface .field-map').evaluate((canvas) => canvas.width)).toBeLessThan(before)
    expect(await mismatches('.native-surface')).toEqual([])
  } finally { await context.close() }
})

test('SpatialOS repaints its corridor only when the picture changes', async ({ page }) => {
  await page.addInitScript(() => {
    window.corridorPaints = 0
    const fill = CanvasRenderingContext2D.prototype.fillRect
    CanvasRenderingContext2D.prototype.fillRect = function (...box) {
      if (this.canvas.classList.contains('spatial-corridor')) window.corridorPaints++
      return fill.apply(this, box)
    }
  })
  await page.goto('./#spatial')
  await park(page)
  const paints = () => page.evaluate(() => window.corridorPaints)
  // At rest the camera stops moving, and the corridor stops being painted.
  await expect.poll(async () => {
    const first = await paints()
    await page.waitForTimeout(250)
    return await paints() - first
  }, { timeout: 8000 }).toBe(0)
  const resting = await paints()
  expect(resting).toBeGreaterThan(0)
  // A pointer over the surface turns the camera, and the picture is painted again.
  const box = await page.locator('.spatial-os').boundingBox()
  await page.mouse.move(box.x + box.width * .8, box.y + box.height * .3, { steps: 6 })
  await expect.poll(paints).toBeGreaterThan(resting)
})

/**
 * The least contrast between any word on the WetwareOS plate and the canvas pixels under it, in the ink it is
 * set in. A letter whose cell is not on the plate is not set. With `shown`, text the plate holds back while the
 * silver moves (opacity 0) is not read either; without it, every word is read wherever it stands.
 */
function bareGround(page, { shown = false } = {}) {
  return page.locator('.wet-os').evaluate((host, shown) => {
    const canvas = host.querySelector('canvas')
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true })
    copy.drawImage(canvas, 0, 0)
    const { data } = copy.getImageData(0, 0, canvas.width, canvas.height)
    const frame = canvas.getBoundingClientRect()
    const scale = canvas.width / frame.width
    const linear = (value) => { const unit = value / 255; return unit <= .04045 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4 }
    const luminance = (r, g, b) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b)
    let worst = Infinity
    const under = (box, ink, alpha = 1) => {
      for (let y = Math.max(0, Math.floor((box.top - frame.top) * scale)); y < Math.min(canvas.height, (box.bottom - frame.top) * scale); y++) {
        for (let x = Math.max(0, Math.floor((box.left - frame.left) * scale)); x < Math.min(canvas.width, (box.right - frame.left) * scale); x++) {
          const at = (y * canvas.width + x) * 4
          const [r, g, b] = [0, 1, 2].map((channel) => data[at + channel])
          const ground = luminance(r, g, b)
          // A translucent ink is what it makes of the ground under it.
          const seen = luminance(...ink.map((value, channel) => value * alpha + [r, g, b][channel] * (1 - alpha)))
          worst = Math.min(worst, (Math.max(ground, seen) + .05) / (Math.min(ground, seen) + .05))
        }
      }
    }
    // A placeholder is not a text node: read the colour its pseudo-element is set in.
    for (const input of host.querySelectorAll('input[placeholder]')) {
      if (input.value || shown && !input.checkVisibility({ opacityProperty: true })) continue
      const style = getComputedStyle(input, '::placeholder')
      under(input.getBoundingClientRect(), style.color.match(/[\d.]+/g).slice(0, 3).map(Number), Number(style.opacity))
    }
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      // A letter whose cell is not on the plate is not set: in a tool view only the chosen cell's is.
      if (!node.textContent.trim() || !node.parentElement.checkVisibility({ visibilityProperty: true, opacityProperty: shown })) continue
      const ink = getComputedStyle(node.parentElement).color.match(/[\d.]+/g).slice(0, 3).map(Number)
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const box of range.getClientRects()) under(box, ink)
    }
    return worst
  }, shown)
}

test('every word on a WetwareOS plate is set on bare ground, at home and in each legend', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#wetware')
  await page.evaluate(() => document.fonts.ready)
  const least = () => bareGround(page)
  for (const [label, end] of [['Impregnation', 'max'], ['Arborisation', 'max']]) await drag(page, label, end)
  expect(await least()).toBeGreaterThan(4.5)
  for (let cell = 0; cell < 4; cell++) {
    await page.locator('.wet-cell').nth(cell).click()
    await expect(page.locator('.wet-legend')).toBeVisible()
    if (cell === 2) await page.getByRole('button', { name: /Mycelial Relay/ }).click()
    expect(await least(), `legend of cell ${cell}`).toBeGreaterThan(4.5)
    await page.keyboard.press('Escape')
  }
  // Under load the silver throws down crystals, never on a word: at home and in every legend.
  await page.keyboard.press('Control+k')
  await prompt(page).fill('spike')
  await prompt(page).press('Enter')
  expect(await least()).toBeGreaterThan(4.5)
  await page.keyboard.press('Escape')
  expect(await least()).toBeGreaterThan(4.5)
  await expect(page.locator('.wet-os')).toHaveAttribute('data-stress', 'true')
  for (let cell = 0; cell < 4; cell++) {
    await page.locator('.wet-cell').nth(cell).click()
    await expect(page.locator('.wet-legend')).toBeVisible()
    expect(await least(), `legend of cell ${cell} under load`).toBeGreaterThan(4.5)
    await page.keyboard.press('Escape')
  }
})

test('while the silver moves no word is set over it: the lettering waits for the slide to clear, then develops', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T09:41:00') })
  await page.goto('./#wetware')
  await page.evaluate(() => document.fonts.ready)
  await page.clock.runFor(3000)
  const plate = page.locator('.wet-os')
  // Every 33 ms for 600 ms after the silver is moved, every word that is shown is on bare ground; the
  // lettering is held back at first, and is set again once the slide is clear.
  const watch = async (label, act) => {
    await act()
    await expect(plate).not.toHaveAttribute('data-clear')
    for (let elapsed = 0; elapsed <= 600; elapsed += 33) {
      expect(await bareGround(page, { shown: true }), `${label}, ${elapsed} ms on`).toBeGreaterThan(4.5)
      await page.clock.runFor(33)
    }
    await page.clock.runFor(1200)
    await expect(plate).toHaveAttribute('data-clear', '')
  }
  for (let cell = 0; cell < 4; cell++) {
    await watch(`choosing ${'ABCD'[cell]}`, () => page.locator('.wet-cell').nth(cell).click())
    await watch(`giving ${'ABCD'[cell]} back`, () => page.keyboard.press('Escape'))
  }
  await watch('choosing A', () => page.locator('.wet-cell').first().click())
  await watch('moving from A to C', () => page.locator('.wet-key').getByRole('button', { name: /Neural Search/ }).click())
  await watch('moving from C to D', () => page.locator('.wet-key').getByRole('button', { name: /Media/ }).click())
  await watch('moving from D to B', () => page.locator('.wet-key').getByRole('button', { name: /Telemetry/ }).click())
  await watch('giving B back from its legend', () => page.locator('.wet-key').getByRole('button', { name: /Agent Core/ }).click())
})

test('pressed controls keep readable text on their fill', async ({ page }) => {
  const ratio = (locator) => locator.evaluate((element) => {
    const channel = (value) => { const unit = value / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4 }
    const luminance = (colour) => { const [r, g, b] = colour.match(/[\d.]+/g).map(Number); return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b) }
    const style = getComputedStyle(element)
    const [dark, light] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b)
    return (light + .05) / (dark + .05)
  })
  await page.goto('./#infinity')
  await page.locator('.infinity-orb').nth(1).click()
  for (const channel of ['Core', 'Field', 'Link', 'Audio']) {
    const key = page.getByRole('button', { name: channel, exact: true })
    await key.click()
    await park(page)
    await expect(key).toHaveAttribute('aria-pressed', 'true')
    expect(await ratio(key), `InfinityOS channel ${channel}`).toBeGreaterThanOrEqual(4.5)
  }
  await page.keyboard.press('Escape')
  await switchTo(page, 3)
  await page.locator('.tel-row').nth(1).click()
  const stress = page.locator('.tel-stress')
  await stress.click()
  await park(page)
  await expect(stress).toHaveAttribute('aria-pressed', 'true')
  expect(await ratio(stress), 'TelemetryOS stress key').toBeGreaterThanOrEqual(4.5)
})

test('engine settings survive a reload and corrupt storage falls back to the defaults', async ({ page }) => {
  const key = 'broke-glass/paradigm-params'
  const slider = (name) => page.getByRole('slider', { name, exact: true })
  await page.goto('./#field')
  await drag(page, 'Gravity Warp', 'min')
  await drag(page, 'Orbit Drift', 'max')
  await page.reload()
  await expect(slider('Gravity Warp')).toHaveValue('0')
  await expect(slider('Contour Levels')).toHaveValue('30')
  await expect(slider('Orbit Drift')).toHaveValue('100')
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
  expect(Object.keys(stored).sort()).toEqual(['params', 'version'])
  expect(stored.params.field).toEqual([0, 30, 100])
  await switchTo(page, 5)
  await expect(slider('Deposition Rate')).toHaveValue('16')

  for (const corrupt of ['{"version":1,"params":{"field":[0,', JSON.stringify({ version: 99, params: { field: [0, 30, 100] } }), JSON.stringify({ version: 1, params: { field: [500, 30, 100] } })]) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, corrupt])
    await page.goto('./#field')
    await page.reload()
    await expect(slider('Gravity Warp')).toHaveValue('58')
    await expect(slider('Orbit Drift')).toHaveValue('28')
  }
})

// Opaque pixels on the transit layer (sampled): above zero while a transition is drawing, zero once it has cleared.
// The layer is read from a copy, so the live canvas is never read back.
const veiled = (page) => page.locator('[data-specimen-screen] .transit').evaluate((canvas) => {
  const copy = new OffscreenCanvas(canvas.width, canvas.height)
  const context = copy.getContext('2d', { willReadFrequently: true })
  context.drawImage(canvas, 0, 0)
  const { data } = context.getImageData(0, 0, copy.width, copy.height)
  let opaque = 0
  for (let i = 3; i < data.length; i += 4 * 61) if (data[i] > 8) opaque++
  return opaque
})

/**
 * Records what every animation frame shows until stopped: the hash, how many plates are in flight and,
 * on the device's transit layer, the share of pixels that are clear (the specimen shows through), ink
 * (the lab's ground) and bright marks. A transition's states last a few hundred milliseconds; polling
 * from the test can miss them on a busy machine, the page cannot.
 */
async function recording(page) {
  await page.evaluate(() => {
    const log = []
    const id = (window.transitSequence ?? 0) + 1
    window.transitSequence = id
    window.transitRecording = id
    window.transitLog = log
    const copy = new OffscreenCanvas(377, 836)
    const context = copy.getContext('2d', { willReadFrequently: true })
    const frame = () => {
      if (window.transitRecording !== id) return
      const layer = document.querySelector('[data-specimen-screen] .transit')
      const entry = {
        hash: location.hash, ghosts: document.querySelectorAll('.plate-ghost').length, layer: !!layer, clear: 1, ink: 0, marks: 0, top: Math.round(scrollY),
        index: !!document.querySelector('.plates-grid'), device: !!document.querySelector('.focus-device'), native: !!document.querySelector('.native-mode'),
        hidden: [...document.querySelectorAll('.plate-raster')].filter((raster) => raster.style.visibility === 'hidden').length,
      }
      // On a phone: the ground laid around the surface, the strip's ink, and where a plate in flight starts.
      const stage = document.querySelector('.bare-stage')
      const strip = document.querySelector('.specimen-strip')
      const ghost = document.querySelector('.plate-ghost')
      Object.assign(entry, {
        ground: stage ? getComputedStyle(stage).backgroundColor : '', strip: strip ? getComputedStyle(strip).color : '',
        ghostTop: ghost ? Math.round(ghost.getBoundingClientRect().top) : null,
      })
      if (layer?.width) {
        context.clearRect(0, 0, 377, 836)
        context.drawImage(layer, 0, 0, 377, 836)
        const { data } = context.getImageData(0, 0, 377, 836)
        let clear = 0
        let ink = 0
        let marks = 0
        for (let i = 0; i < data.length; i += 8) {
          const light = .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]
          if (data[i + 3] < 8) clear++
          else if (data[i + 3] > 245 && light < 24) ink++
          else if (data[i + 3] > 200 && light > 120) marks++
        }
        const total = data.length / 8
        Object.assign(entry, { clear: clear / total, ink: ink / total, marks })
      }
      log.push(entry)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  // Stopped two frames after it is asked to: a layer cleared just before the test looked is seen cleared.
  return async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
    window.transitRecording = 0
    resolve(window.transitLog)
  }))))
}

// The page is being read at y only once nothing holds it at the top: a movement's last frames keep the page
// at 0 until it has settled, so the place is taken and then checked again two frames later.
const readAt = (page, y) => expect.poll(() => page.evaluate(async (y) => {
  window.scrollTo(0, y)
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  return scrollY
}, y)).toBe(y)

const settledOn = async (page, hash) => {
  await expect(page).toHaveURL(hash)
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  await expect.poll(() => veiled(page), { timeout: 4000 }).toBe(0)
}

test('the index shows every paradigm as a numbered halftone plate, with no name and no live engine', async ({ page }) => {
  await page.goto('./')
  const plates = page.locator('.plate[data-plate]')
  await expect(plates).toHaveCount(names.length)
  for (let i = 0; i < names.length; i++) {
    // What is seen is the plate number; the name follows it for assistive technology, and is not seen.
    await expect(plates.nth(i).locator('.plate-number')).toHaveText(plateLabel(i))
    await expect(plates.nth(i)).toHaveAccessibleName(`${plateLabel(i)} ${names[i]}, open in focus mode`)
    // One square dot for each cell of the 13 x 29 raster the plate was measured on.
    expect(await plates.nth(i).locator('path').evaluate((path) => path.getAttribute('d').split('M').length - 1)).toBe(13 * 29)
  }
  const drawn = await plates.locator('path').evaluateAll((paths) => new Set(paths.map((path) => path.getAttribute('d'))).size)
  expect(drawn).toBe(names.length)
  // No paradigm name is drawn anywhere in the index: every text that carries one is the visually hidden kind.
  const shownNames = await page.locator('.plates').evaluate((index) => {
    const found = []
    const walker = document.createTreeWalker(index, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const box = walker.currentNode.parentElement.getBoundingClientRect()
      if (/[A-Za-z]+OS/.test(walker.currentNode.textContent) && box.width > 2 && box.height > 2) found.push(walker.currentNode.textContent)
    }
    return found
  })
  expect(shownNames).toEqual([])
  await expect(page.locator('.plate--open')).toHaveAccessibleName(/^PL\. 09 Open/)
  await expect(page.locator('.plate--open')).toHaveAttribute('href', /github\.com\/.+\/broke-glass/)
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('a plate flies to the device and develops into its paradigm, and Escape screens it back onto its plate', async ({ page }) => {
  await page.goto('./')
  const plate = page.locator('.plate[data-plate="quantum"]')
  const raster = plate.locator('.plate-raster')
  const before = await raster.boundingBox()
  let stop = await recording(page)
  await plate.click()
  await settledOn(page, /#quantum$/)
  let frames = (await stop()).filter((frame) => frame.layer)
  await expect(page.locator('.quantum-os')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'QuantumOS' })).toBeFocused()
  const flying = frames.findIndex((frame) => frame.ghosts > 0)
  expect(flying, 'the plate never took off').toBeGreaterThanOrEqual(0)
  // The plate is in the air from the first frame the device is shown in: it is never nowhere.
  expect(frames[0].ghosts).toBe(1)
  // Nothing of the paradigm is seen before the plate lands: until it is in flight the layer is closed,
  // and it stays closed for as long as the plate is in the air.
  expect(frames.slice(0, flying).filter((frame) => frame.clear > .02)).toEqual([])
  expect(frames.filter((frame) => frame.ghosts > 0 && frame.clear > .02)).toEqual([])
  // It develops: the layer opens through intermediate states, from closed to clear.
  expect(frames.some((frame) => frame.clear > .1 && frame.clear < .9)).toBe(true)
  expect(frames.at(-1).clear).toBe(1)

  stop = await recording(page)
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/#/)
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  await expect(raster).toBeVisible()
  frames = await stop()
  // The first frame of the index already has the plate in the air and its slot empty: it is never home early.
  const home = frames.find((frame) => frame.index)
  expect([home.ghosts, home.hidden]).toEqual([1, 1])
  // Screened down on the device first, with the view still on QuantumOS; then flown home.
  expect(frames.some((frame) => frame.hash === '#quantum' && frame.layer && frame.clear < .9 && frame.clear > .02)).toBe(true)
  expect(frames.some((frame) => frame.hash === '' && frame.ghosts > 0)).toBe(true)
  expect(await raster.boundingBox()).toEqual(before)
  await expect(plate).toBeFocused()
})

test('a transition that is overtaken never uncovers the specimen and never leaves the device black', async ({ page }) => {
  // Escape while the plate is still landing: the plate is printed and flown home without ever opening.
  await page.goto('./')
  await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
  let stop = await recording(page)
  await page.locator('.plate[data-plate="wetware"]').click()
  await expect(page.locator('.plate-ghost')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/#/)
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  const frames = (await stop()).filter((frame) => frame.layer)
  expect(frames.length).toBeGreaterThan(0)
  expect(frames.filter((frame) => frame.clear > .02)).toEqual([])

  // A plate opened and then taken into fullscreen and back: the device is not left under a veil.
  await page.locator('.plate[data-plate="field"]').click()
  await settledOn(page, /#field$/)
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('.focus-device .field-os')).toBeVisible()
  await expect.poll(() => veiled(page), { timeout: 900 }).toBe(0)

  // The same when fullscreen is entered while the plate is still on its way.
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/#/)
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  await page.locator('.plate[data-plate="strata"]').click()
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('.focus-device .strata-os')).toBeVisible()
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  await expect.poll(() => veiled(page), { timeout: 900 }).toBe(0)
})

test('on the index the number keys open plates, and asking for the shown paradigm mid-switch calls the switch off', async ({ page }) => {
  await page.goto('./')
  // The keys are listened for once the index has rendered.
  await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
  await expect.poll(async () => {
    await page.keyboard.press('5')
    return page.url()
  }).toMatch(/#spatial$/)
  await expect(page.locator('.spatial-os')).toBeVisible()
  await settledOn(page, /#spatial$/)
  // 6 starts the migration to StrataOS; 5, delivered before any frame of it, keeps SpatialOS. The page is
  // being read below the specimen, and a switch called off leaves it there.
  await page.setViewportSize({ width: 1440, height: 700 })
  await readAt(page, 300)
  const stop = await recording(page)
  await page.evaluate(() => { for (const key of ['6', '5']) window.dispatchEvent(new KeyboardEvent('keydown', { key })) })
  await page.waitForTimeout(1200)
  const frames = await stop()
  expect(await page.evaluate(() => scrollY)).toBe(300)
  expect(frames.filter((frame) => frame.hash !== '#spatial')).toEqual([])
  // Called off before its first frame: the layer is never drawn on, so no migration ran in its place.
  expect(frames.filter((frame) => frame.layer && frame.clear < 1)).toEqual([])
  await expect(page.locator('.spatial-os')).toBeVisible()
  expect(await veiled(page)).toBe(0)
  // A switch that goes ahead is played at the top, and the entry it leaves keeps the place it was read
  // at: Back returns there.
  await page.keyboard.press('6')
  await settledOn(page, /#strata$/)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.goBack()
  await expect(page).toHaveURL(/#spatial$/)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(300)
  // Fullscreen taken during a return ends that movement and forgets where it scrolled from: a switch
  // called off later keeps the page where it is then.
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    document.querySelector('.native-open').click()
  })
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await readAt(page, 120)
  await page.evaluate(() => { for (const key of ['6', '5']) window.dispatchEvent(new KeyboardEvent('keydown', { key })) })
  await page.waitForTimeout(600)
  expect(await page.evaluate(() => scrollY)).toBe(120)
  await page.setViewportSize({ width: 1440, height: 980 })
  // After the switch has committed, the same key is a new switch back, not a cancellation.
  await page.keyboard.press('6')
  await expect(page).toHaveURL(/#strata$/)
  await page.keyboard.press('5')
  await settledOn(page, /#spatial$/)
  await expect(page.locator('.spatial-os')).toBeVisible()
})

test('fullscreen and the lab controls during a movement end it cleanly and keep what was asked for', async ({ page }) => {
  // Fullscreen while the specimen is being screened down: fullscreen wins, and the lab still navigates after.
  await page.goto('./#quantum')
  await expect(page.locator('.quantum-os')).toBeVisible()
  await expect.poll(() => veiled(page), { timeout: 4000 }).toBe(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await expect(page.locator('.native-surface .quantum-os')).toBeVisible()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('.focus-device .quantum-os')).toBeVisible()
  await expect.poll(() => veiled(page), { timeout: 900 }).toBe(0)
  await page.getByRole('button', { name: 'All plates' }).click()
  await expect(page).not.toHaveURL(/#/)
  await expect(page.locator('.plate-ghost')).toHaveCount(0)
  await expect(page.locator('.plate[data-plate="quantum"] .plate-raster')).toBeVisible()

  // Fullscreen while a plate is in the air: the plate is put down at once, not flown across the fullscreen OS.
  let stop = await recording(page)
  await page.locator('.plate[data-plate="strata"]').click()
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await expect(page.locator('.native-surface .strata-os')).toBeVisible()
  let frames = await stop()
  expect(frames.filter((frame) => frame.native && frame.ghosts > 0)).toEqual([])
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect.poll(() => veiled(page), { timeout: 900 }).toBe(0)

  // Fullscreen while the core is migrating: the switch that was asked for is made, in fullscreen.
  await page.keyboard.press('3')
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await expect(page).toHaveURL(/#quantum$/)
  await expect(page.locator('.native-surface .quantum-os')).toBeVisible()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect.poll(() => veiled(page), { timeout: 900 }).toBe(0)

  // The lab-bar Focus button, already pressed, does not call off a switch under way.
  stop = await recording(page)
  await page.keyboard.press('6')
  await page.getByRole('navigation', { name: 'Showcase view' }).getByRole('button', { name: 'Focus' }).click()
  await settledOn(page, /#strata$/)
  frames = await stop()
  expect(frames.some((frame) => frame.hash === '#strata')).toBe(true)
  await expect(page.locator('.focus-device .strata-os')).toBeVisible()
})

test('switching paradigm passes through the bare core, and reduced motion switches at once', async ({ page }) => {
  await page.goto('./#field')
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.field-os')).toBeVisible()
  await expect.poll(() => veiled(page), { timeout: 4000 }).toBe(0)
  let stop = await recording(page)
  await page.keyboard.press('6')
  await settledOn(page, /#strata$/)
  let frames = (await stop()).filter((frame) => frame.layer)
  // Held bare: the surface is the lab's ground, and on it only the samples and their legend.
  const bare = frames.filter((frame) => frame.ink > .9 && frame.marks > 150)
  expect(bare.length, JSON.stringify(frames.map((frame) => [frame.hash, +frame.ink.toFixed(2), frame.marks]))).toBeGreaterThan(0)
  // The view changes under the veil: the first frame that shows the new hash is a bare one.
  const changed = frames.find((frame) => frame.hash === '#strata')
  expect(changed.ink).toBeGreaterThan(.9)
  await expect(page.locator('.strata-os')).toBeVisible()

  // A second switch before the first has finished takes over from it and lands where it was sent.
  await page.keyboard.press('2')
  await page.keyboard.press('7')
  await settledOn(page, /#infinity$/)
  await expect(page.locator('.infinity-os')).toBeVisible()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  stop = await recording(page)
  await page.keyboard.press('3')
  await expect(page).toHaveURL(/#quantum$/)
  await expect(page.locator('.quantum-os')).toBeVisible()
  frames = await stop()
  expect(frames.filter((frame) => frame.layer && frame.clear < 1)).toEqual([])
})

test('a phone opens each plate as the specimen itself: no device around it, on its own ground, at its own size', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await phone.newPage()
    await page.goto('./')
    // A keyboard is laid over the page, never made to shrink it: a field in the specimen is typed into
    // with the specimen still at its size.
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('interactive-widget=resizes-visual')
    await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
    let stop = await recording(page)
    await page.locator('.plate[data-plate="infinity"]').tap()
    await settledOn(page, /#infinity$/)
    let frames = (await stop()).filter((frame) => frame.layer)
    // The plate flies onto the surface and develops there. Nothing of the paradigm shows before it lands,
    // not even its ground: while the plate is in the air the screen is the lab's, and the strip reads on it.
    const flying = frames.findIndex((frame) => frame.ghosts > 0)
    expect(flying, 'the plate never took off').toBeGreaterThanOrEqual(0)
    expect(frames.slice(0, flying).filter((frame) => frame.clear > .02)).toEqual([])
    const airborne = frames.filter((frame) => frame.ghosts > 0)
    expect(airborne.filter((frame) => frame.clear > .02)).toEqual([])
    expect(airborne.filter((frame) => channels(frame.ground).join() !== '11,11,12')).toEqual([])
    expect(airborne.filter((frame) => contrastOf(frame.strip, frame.ground) < 4.5)).toEqual([])
    expect(frames.at(-1).clear).toBe(1)
    // Landed: the paradigm's own ground, and the strip in its status ink.
    const stage = page.locator('.bare-stage')
    const strip = page.locator('.specimen-strip')
    const computed = (locator, property) => locator.evaluate((element, property) => getComputedStyle(element)[property], property).then(channels)
    await expect.poll(() => computed(stage, 'backgroundColor')).toEqual([255, 255, 255])
    expect(await computed(strip, 'color')).toEqual([13, 13, 13])
    // Nothing of a device is drawn: no frame, no clock, no island, no home bar, and no lab bar above the specimen.
    await expect(page.locator('.iphone, .status-bar, .dynamic-island, .home-indicator, .lab-bar')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Native Fullscreen/ })).toHaveCount(0)
    // Focus lands on the specimen, which is the first screen; the Design DNA printed below is not scrolled to.
    // The strip is the first thing reached from it, and the band between its controls belongs to the specimen.
    await expect(page.getByRole('region', { name: 'InfinityOS specimen' })).toBeFocused()
    expect(await page.evaluate(() => scrollY)).toBe(0)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Index', exact: true })).toBeFocused()
    expect(await page.evaluate(() => {
      const index = document.querySelector('.specimen-strip > button').getBoundingClientRect()
      const step = document.querySelector('.specimen-strip__step').getBoundingClientRect()
      const band = document.querySelector('.specimen-strip').getBoundingClientRect()
      return !!document.elementFromPoint((index.right + step.left) / 2, band.top + band.height / 2)?.closest('.bare-surface')
    })).toBe(true)
    // A fault plate is the lab's own ground: the strip reads on it as it does under the veil.
    await page.locator('.bare-surface').evaluate((surface) => surface.append(Object.assign(document.createElement('section'), { className: 'specimen-fault' })))
    expect(await computed(stage, 'backgroundColor')).toEqual([11, 11, 12])
    expect(await computed(strip, 'color')).toEqual([233, 231, 225])
    await page.locator('.bare-surface > .specimen-fault').evaluate((fault) => fault.remove())
    // InfinityOS's rooms mirror their floor into the band. The strip's labels keep their own ground there.
    for (const orb of [0, 1]) {
      await page.locator('.infinity-orb').nth(orb).tap()
      await expect(page.locator('.infinity-room')).toBeVisible()
      // Read once the orb has closed round the eye and the room has faded all the way in, however slowly
      // the frames come.
      await expect(page.locator('.infinity-room')).toHaveCSS('opacity', '1')
      expect(await stripContrast(page), `room ${orb}`).toBeGreaterThanOrEqual(4.5)
      await page.keyboard.press('Escape')
      await expect(page.locator('.infinity-room')).toHaveCount(0)
    }

    const fit = () => page.locator('.bare-surface').evaluate((surface) => {
      const r = surface.getBoundingClientRect()
      const box = surface.parentElement.getBoundingClientRect()
      const room = surface.closest('.bare-stage').getBoundingClientRect()
      const band = document.querySelector('.specimen-strip').getBoundingClientRect()
      const scale = r.height / 836
      const across = box.width / 377
      return {
        aspect: Math.abs(r.width / r.height - 377 / 836) < .0001,
        // At its own size, as an OS is on its screen: larger only to fill a larger screen, smaller only on
        // a screen narrower than the surface.
        scale: Math.abs(scale - Math.min(across, Math.max(1, Math.min(across, box.height / 836)))) < .002,
        inside: r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= room.top - 1 && r.bottom <= room.bottom + 1,
        // The strip lies in the band the paradigm keeps clear at its top.
        band: Math.abs(band.top - r.top) < 1 && Math.abs(band.height - 44 * scale) < 1,
        across: document.documentElement.scrollWidth === innerWidth,
      }
    })
    const fitted = { aspect: true, scale: true, inside: true, band: true, across: true }
    for (const size of [{ width: 390, height: 844 }, { width: 390, height: 664 }, { width: 320, height: 568 }, { width: 360, height: 780 }, { width: 932, height: 430 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size)
      await expect.poll(fit, { message: JSON.stringify(size) }).toEqual(fitted)
      await expect(page.locator('.iphone')).toHaveCount(0)
    }
  } finally { await phone.close() }
})

test('on a phone every movement is played on the specimen, at the top, and the strip and the Design DNA move between plates', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } })
  try {
    const page = await phone.newPage()
    await page.goto('./#quantum')
    await expect(page.locator('.bare-surface .quantum-os')).toBeVisible()
    // On its side the specimen is taller than the screen. A switch made from an open console, into a
    // paradigm whose prompt takes the focus as it mounts, is played at the top and left there.
    await page.keyboard.press('Control+k')
    await expect(page.locator('.bare-surface .quantum-workspace')).toBeVisible()
    let stop = await recording(page)
    await page.keyboard.press('4')
    await settledOn(page, /#telemetry$/)
    let frames = (await stop()).filter((frame) => frame.layer && frame.clear < 1)
    expect(frames.length, 'the switch never drew the core').toBeGreaterThan(0)
    expect(frames.filter((frame) => frame.top !== 0)).toEqual([])
    await expect(prompt(page)).toBeFocused()
    expect(await page.evaluate(() => scrollY)).toBe(0)
    // And a plate opened from the index with the console still open lands at the top, where it is drawn.
    await page.getByRole('button', { name: 'Index', exact: true }).tap()
    await expect(page).not.toHaveURL(/#/)
    await expect(page.locator('.plate-ghost')).toHaveCount(0)
    stop = await recording(page)
    await page.locator('.plate[data-plate="telemetry"]').tap()
    await settledOn(page, /#telemetry$/)
    frames = await stop()
    const landing = frames.filter((frame) => frame.ghosts > 0).at(-1)
    expect(landing?.ghostTop, 'the plate landed off the top of the screen').toBeGreaterThanOrEqual(-1)
    expect(frames.filter((frame) => frame.layer && frame.top !== 0)).toEqual([])
    expect(await page.evaluate(() => scrollY)).toBe(0)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })

    // The strip moves between plates through the core, and says which plate is now shown.
    const live = page.locator('.specimen-strip [aria-live]')
    stop = await recording(page)
    await page.getByRole('button', { name: 'Next plate, 05 SpatialOS' }).tap()
    await settledOn(page, /#spatial$/)
    expect((await stop()).filter((frame) => frame.layer && frame.ink > .9).length, 'the strip skipped the core').toBeGreaterThan(0)
    await expect(live).toHaveText('PL. 05 / 08 SpatialOS')

    // The Design DNA is printed below the specimen, and reading goes on from it. A movement started down
    // there is played on the specimen, brought back into view first: the core is never moved, or screened
    // down, out of sight.
    const atDna = () => page.locator('.focus-dna').evaluate((dna) => Math.round(Math.abs(dna.getBoundingClientRect().top)))
    const toDna = async () => {
      await page.getByRole('button', { name: 'DNA', exact: true }).tap()
      await expect(page.locator('.focus-dna h1')).toBeFocused()
      await expect.poll(atDna).toBeLessThanOrEqual(1)
    }
    await toDna()
    stop = await recording(page)
    await page.getByRole('button', { name: '06 StrataOS', exact: true }).tap()
    await settledOn(page, /#strata$/)
    frames = (await stop()).filter((frame) => frame.layer && frame.clear < 1)
    expect(frames.length, 'the switch never drew the core').toBeGreaterThan(0)
    expect(frames.filter((frame) => frame.top !== 0)).toEqual([])
    // Held bare, the core has nothing of either paradigm around it, not SpatialOS's dark nor StrataOS's
    // paper: the ground is the lab's too. (A frame that is ink over nine tenths of the surface has its
    // veil at .96 or more, so its ground is within 10 of the lab's ink.)
    const held = frames.filter((frame) => frame.ink > .9)
    expect(held.length, 'the core was never held bare').toBeGreaterThan(0)
    expect(held.filter((frame) => channels(frame.ground).some((channel, index) => Math.abs(channel - [11, 11, 12][index]) > 10))).toEqual([])
    await expect(live).toHaveText('PL. 06 / 08 StrataOS')
    // Back returns to SpatialOS where its Design DNA was being read, and reading goes on from there.
    await page.goBack()
    await expect(page).toHaveURL(/#spatial$/)
    await expect.poll(atDna).toBeLessThanOrEqual(2)
    await expect(page.locator('.focus-dna h1')).toBeFocused()

    // Asked for while a movement is still under way, the DNA is read at once.
    await page.getByRole('button', { name: 'Next plate, 06 StrataOS' }).tap()
    await page.waitForTimeout(150)
    await page.getByRole('button', { name: 'DNA', exact: true }).tap()
    await settledOn(page, /#strata$/)
    await expect.poll(atDna).toBeLessThanOrEqual(1)
    await expect(page.locator('.focus-dna h1')).toBeFocused()
    // While the page is still gliding down to the DNA, a switch is played at the top all the same.
    await page.evaluate(() => window.scrollTo(0, 0))
    stop = await recording(page)
    await page.getByRole('button', { name: 'DNA', exact: true }).tap()
    await page.waitForTimeout(100)
    await page.keyboard.press('2')
    await settledOn(page, /#wetware$/)
    frames = (await stop()).filter((frame) => frame.layer && frame.clear < 1)
    expect(frames.length, 'the switch never drew the core').toBeGreaterThan(0)
    expect(frames.filter((frame) => frame.top !== 0)).toEqual([])

    // The paradigm works as itself: its Neural Search organ opens and answers.
    await page.locator('.wet-cell').nth(2).tap()
    await page.getByRole('button', { name: /Orbital Memory/ }).tap()
    await expect(page.getByText('Memory addressed by orbital phase and radius.', { exact: true })).toBeVisible()
    await expect(page.locator('.wet-legend h3')).toHaveText('Neural Search')
    await toDna()
    stop = await recording(page)
    await page.getByRole('button', { name: 'All plates' }).tap()
    await expect(page).not.toHaveURL(/#/)
    await expect(page.locator('.plate-ghost')).toHaveCount(0)
    frames = await stop()
    // Screened down where it is seen, and flown home from where it was drawn.
    const screened = frames.filter((frame) => frame.hash === '#wetware' && frame.layer && frame.clear < 1)
    expect(screened.length, 'the specimen was never screened down').toBeGreaterThan(0)
    expect(screened.filter((frame) => frame.top !== 0)).toEqual([])
    const flight = frames.find((frame) => frame.ghosts > 0)
    expect(flight?.ghostTop, 'the plate left from above the screen').toBeGreaterThanOrEqual(-1)
    await expect(page.locator('.plate[data-plate="wetware"] .plate-raster')).toBeVisible()
  } finally { await phone.close() }
})

test('on a phone at least as wide as the specimen, every control that works at its own size still works as drawn', async ({ browser, baseURL }) => {
  // The shortest screens a phone gives: in portrait under the browser's bars, and on its side. (A screen
  // narrower than 377 px draws the specimen at its width, and the paradigms' smallest controls with it.)
  const phone = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 390, height: 664 } })
  try {
    const page = await phone.newPage()
    for (const size of [{ width: 390, height: 664 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size)
      await page.goto('./#field')
      for (const [index, name] of names.entries()) {
        if (index) await page.keyboard.press(String(index + 1))
        await expect(page.locator(`.bare-surface ${surfaces[index]}`)).toBeVisible()
        expect(await brokenTargets(page), `${name} at ${size.width} × ${size.height}`).toEqual([])
        // The console is open in every paradigm's own tool; QuantumOS's prompt outlives it, so the tool is waited for.
        const console = page.locator(`.bare-surface ${tools[index]}`)
        await page.keyboard.press('Control+k')
        await expect(console).toBeVisible()
        expect(await brokenTargets(page), `${name}'s console at ${size.width} × ${size.height}`).toEqual([])
        await page.keyboard.press('Escape')
        await expect(console).toHaveCount(0)
      }
    }
    // With nothing animated, a plate opened from the index with the console open still lands at the top,
    // with the focus: a prompt that takes the focus as it mounts does not scroll the page to itself.
    await page.setViewportSize({ width: 390, height: 664 })
    await page.goto('./#field')
    await page.keyboard.press('Control+k')
    await expect(page.locator('.bare-surface .field-workspace')).toBeVisible()
    await page.getByRole('button', { name: 'Index', exact: true }).tap()
    await page.locator('.plate[data-plate="telemetry"]').tap()
    await expect(page).toHaveURL(/#telemetry$/)
    await expect(page.getByRole('region', { name: 'TelemetryOS specimen' })).toBeFocused()
    expect(await page.evaluate(() => scrollY)).toBe(0)
  } finally { await phone.close() }
})

test('on a phone shorter than the plate, a WetwareOS tool opened at its foot is brought up into view', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 390, height: 664 } })
  try {
    const page = await phone.newPage()
    // The shortest screens the release suite gives a phone: in portrait under the browser's bars, and on its side.
    for (const size of [{ width: 390, height: 664 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size)
      await page.goto('./#wetware')
      await expect(page.locator('.bare-surface .wet-os')).toBeVisible()
      // The plate lands at its top, as every specimen does.
      expect(await page.evaluate(() => scrollY)).toBe(0)
      for (let cell = 0; cell < 4; cell++) {
        await page.locator('.wet-cell').nth(cell).tap()
        await expect(page.locator('.wet-legend')).toBeVisible()
        // The legend's first control, and the control focus has moved to, lie inside what the screen shows.
        const shown = await page.locator('.wet-legend').evaluate((legend) => [legend.querySelector('button, input'), document.activeElement].map((element) => {
          const box = element.getBoundingClientRect()
          return { inside: legend.contains(element), top: box.top >= 0, bottom: box.bottom <= visualViewport.height }
        }))
        expect(shown, `cell ${cell} at ${size.width} × ${size.height}`).toEqual([{ inside: true, top: true, bottom: true }, { inside: true, top: true, bottom: true }])
        await page.keyboard.press('Escape')
        await expect(page.locator('.wet-legend')).toHaveCount(0)
        await page.evaluate(() => scrollTo(0, 0))
      }
    }
  } finally { await phone.close() }
})

test('only a phone loses the device: a tablet keeps it through its keyboard, a narrow or zoomed window keeps it at its width', async ({ browser, baseURL }) => {
  // A touch screen too large to be a phone keeps the device, and a keyboard raised over it changes nothing.
  const tablet = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 1280, height: 660 }, screen: { width: 1280, height: 800 } })
  try {
    const page = await tablet.newPage()
    await page.goto('./#field')
    await expect(page.locator('.focus-device .iphone')).toHaveCount(1)
    await page.locator('.field-node').nth(2).tap()
    const search = page.getByRole('textbox', { name: 'Search nodes' })
    await search.tap()
    await expect(search).toBeFocused()
    const field = await search.elementHandle()
    await raiseKeyboard(page, 350)
    await expect(page.locator('.focus-device .iphone')).toHaveCount(1)
    await expect(page.locator('.bare-stage')).toHaveCount(0)
    await page.keyboard.type('or')
    expect(await field.evaluate((element) => element.isConnected && element === document.activeElement && element.value)).toBe('or')
  } finally { await tablet.close() }

  // A desktop window at 200 % zoom is 720 × 395 CSS px under a mouse. It keeps the device, drawn at its
  // width, so zooming in still enlarges the specimen instead of fitting it to the shrinking height.
  const zoomed = await browser.newContext({ baseURL, viewport: { width: 720, height: 395 } })
  try {
    const page = await zoomed.newPage()
    await page.goto('./#field')
    await expect(page.locator('.focus-device .iphone')).toHaveCount(1)
    await expect(page.locator('.bare-stage')).toHaveCount(0)
    await expect.poll(() => page.locator('.iphone-screen').evaluate((screen) => screen.getBoundingClientRect().width)).toBeGreaterThan(395 * 377 / 836 * 1.5)
  } finally { await zoomed.close() }

  // A foldable closed while in fullscreen comes back as a phone, which has no fullscreen control to return
  // focus to: the specimen takes it.
  const foldable = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 1280, height: 800 } })
  try {
    const page = await foldable.newPage()
    await page.goto('./#field')
    // Folded shut, with nothing else touched, it is a phone and the device goes; opened, it comes back.
    await expect(page.locator('.focus-device .iphone')).toHaveCount(1)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('.bare-stage')).toHaveCount(1)
    await expect(page.locator('.focus-device')).toHaveCount(0)
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(page.locator('.focus-device .iphone')).toHaveCount(1)
    await page.getByRole('button', { name: 'Native Fullscreen' }).tap()
    await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('region', { name: 'FieldOS specimen' })).toBeFocused()
  } finally { await foldable.close() }
})

test('the static Pages document exposes a fetchable 1200 × 630 preview before JavaScript runs', async ({ request }) => {
  const response = await request.get('./')
  expect(response.ok()).toBe(true)
  const html = await response.text()
  expect(html).toContain('<title>broke-glass — Eight Post-Glass Mobile OS Paradigms</title>')
  for (const key of ['og:type', 'og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height',
    'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
    expect(html).toContain(`="${key}"`)
  }
  const images = [...html.matchAll(/(?:property="og:image"|name="twitter:image") content="([^"]+)"/g)]
  expect(images).toHaveLength(2)
  expect(images[0][1]).toBe(images[1][1])
  const banner = await request.get(new URL(images[0][1], response.url()).href)
  expect(banner.ok()).toBe(true)
  const png = await banner.body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  const vector = await request.get('./og-preview.svg')
  expect(vector.ok()).toBe(true)
  expect(await vector.text()).toContain('width="1200" height="630"')
})

test('the offline shell keeps every Latin face from the first visit, so a page opened offline is set in its own type', async ({ page }) => {
  test.skip(process.env.PLAYWRIGHT_PREVIEW !== '1', 'the service worker is registered by the production bundle only')
  await page.goto('./')
  // A first visit fetches its fonts before the worker controls the page: offline, only what the worker cached
  // for itself is there.
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    const requests = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()))
    return requests.flat().map((request) => request.url)
  })
  // Every face the stylesheets set Basic Latin in, whichever paradigm draws with it.
  const latin = await page.evaluate(() => {
    const covers = (range, code) => range.split(',').some((part) => {
      const [from, to = from] = part.trim().replace(/^U\+/i, '').split('-').map((hex) => parseInt(hex, 16))
      return from <= code && code <= to
    })
    return [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]
      .filter((rule) => rule instanceof CSSFontFaceRule && covers(rule.style.getPropertyValue('unicode-range') || 'U+0-10FFFF', 0x41))
      .map((rule) => new URL(/url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))[1], sheet.href ?? location.href).href))
  })
  expect(latin.length, 'Latin faces in the stylesheets').toBeGreaterThan(0)
  expect(latin.filter((url) => !cached.includes(url))).toEqual([])
})
/**
 * The install sheet's module has loaded and been rendered, whatever it renders, so a check for no entry means something.
 * React 19 reveals what a Suspense boundary was waiting for at most every 300 ms.
 */
const installLoaded = async (page) => {
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /\/(src\/components\/)?Install[.-]/.test(entry.name)))).toBe(true)
  await page.evaluate(() => new Promise((done) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 600)))
}
const iPhoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

test('where the browser offers to install, the index says what installing gives and hands the offer back to the browser', async ({ page }) => {
  await page.goto('./')
  const entry = page.getByRole('button', { name: 'Install the lab' })
  await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
  // Headless Chromium never offers: until a browser does, nothing about installing is shown.
  await installLoaded(page)
  await expect(entry).toHaveCount(0)
  // Chrome's offer as it reaches a page: a cancelable beforeinstallprompt with prompt() and userChoice. The page keeps
  // it from the browser's own bar, to ask in its own sheet first.
  const kept = await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true })
    window.prompted = 0
    offer.prompt = async () => { window.prompted++ }
    offer.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' })
    dispatchEvent(offer)
    return offer.defaultPrevented
  })
  expect(kept).toBe(true)
  await entry.click()
  const sheet = page.getByRole('dialog', { name: 'Install broke-glass' })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText('starts offline')
  // Keys stay in the sheet: a digit does not open a plate behind it.
  await page.keyboard.press('1')
  await expect(sheet).toBeVisible()
  await expect(page).not.toHaveURL(/#/)
  // A selection dragged out of the card and let go over the backdrop does not close it.
  const gives = await sheet.locator('.install-gives').boundingBox()
  await page.mouse.move(gives.x + 4, gives.y + gives.height / 2)
  await page.mouse.down()
  await page.mouse.move(8, 8, { steps: 6 })
  await page.mouse.up()
  await expect(sheet).toBeVisible()
  // Escape puts it away, and the entry that opened it has the focus again.
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(entry).toBeFocused()
  await entry.click()
  await sheet.getByRole('button', { name: 'Install', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(await page.evaluate(() => window.prompted)).toBe(1)
  // An offer is good for one prompt: once it is used, the entry goes until the browser offers again, and the focus moves
  // on to the plates rather than falling to the page.
  await expect(entry).toHaveCount(0)
  await expect(page.locator('.plate').first()).toBeFocused()
})

test('the sheet offers itself on a return, not later: an offer after the return shows only the entry, and none after an install from the menu', async ({ page }) => {
  const entry = page.getByRole('button', { name: 'Install the lab' })
  const sheet = page.getByRole('dialog', { name: 'Install broke-glass' })
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    event.prompt = async () => {}
    event.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' })
    dispatchEvent(event)
  })
  const roundTrip = async () => {
    await page.locator('.plate[data-plate="field"]').click()
    await settledOn(page, /#field$/)
    await page.getByRole('button', { name: 'All plates' }).click()
    await expect(page).not.toHaveURL(/#/)
    await expect(page.locator('.plate-ghost')).toHaveCount(0)
  }
  await page.goto('./')
  await installLoaded(page)
  // Back from a plate with nothing to offer yet: Chrome's offer comes a while later, and the reader is reading the index.
  await roundTrip()
  await page.waitForTimeout(500)
  await offer()
  await expect(entry).toBeVisible()
  await page.waitForTimeout(2600)
  await expect(sheet).toBeHidden()
  // Installed from the browser's own menu on a plate: back on the index the spent offer is offered by nothing.
  await page.locator('.plate[data-plate="field"]').click()
  await settledOn(page, /#field$/)
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')))
  await page.getByRole('button', { name: 'All plates' }).click()
  await expect(page).not.toHaveURL(/#/)
  await installLoaded(page)
  await expect(entry).toHaveCount(0)
  await expect(sheet).toHaveCount(0)
})

test('each browser is told its own way, and a browser with none, or an app\'s own web view, is told nothing', async ({ browser, baseURL }) => {
  const shown = async (userAgent, options = {}) => {
    const context = await browser.newContext({ baseURL, userAgent, ...options })
    const page = await context.newPage()
    await page.goto('./')
    await installLoaded(page)
    const entry = page.getByRole('button', { name: 'Install the lab' })
    await entry.waitFor({ timeout: 1500 }).catch(() => {})
    let text = null
    if (await entry.count()) {
      await entry.click()
      text = await page.getByRole('dialog', { name: 'Install broke-glass' }).innerText()
    }
    await context.close()
    return text
  }
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
  // Safari and the other iOS browsers carry Safari's token and share to the Home Screen; Instagram's web view does not.
  expect(await shown(iPhoneSafari, phone)).toContain('Add to Home Screen')
  expect(await shown('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.122 Mobile/15E148 Safari/604.1', phone)).toContain('in the toolbar, or in the browser’s')
  expect(await shown('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.29.92', phone)).toBeNull()
  // Safari 26 runs only on the macOS that adds web apps to the Dock; Safari 18 may run where it cannot.
  expect(await shown('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15')).toContain('File › Add to Dock')
  expect(await shown('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15')).toBeNull()
  expect(await shown('Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0', phone)).toContain('Add app to Home screen')
})

base('the index stands without the install sheet when its build cannot be loaded', async ({ browser, baseURL }) => {
  // A tab left open across a deploy asks for a build of the sheet that is gone. Outside the shared fixture: the browser
  // reports the failed load on its console, as it should.
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', userAgent: iPhoneSafari, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.route(/\/(src\/components\/Install\.tsx|assets\/Install-[\w-]+\.js)(\?.*)?$/, (route) => route.fulfill({ status: 404, body: '' }))
    await page.goto('./')
    await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
    await page.waitForTimeout(500)
    await expect(page.locator('.plate[data-plate]')).toHaveCount(names.length)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Install the lab' })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('on an iPhone the lab offers itself once, back on the index after a plate, with the steps in Safari', async ({ browser, baseURL }) => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  const context = await browser.newContext({ baseURL, userAgent: iPhone, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
  try {
    const page = await context.newPage()
    const sheet = page.getByRole('dialog', { name: 'Install broke-glass' })
    const entry = page.getByRole('button', { name: 'Install the lab' })
    const visit = async () => {
      // The reader has the index in front of them, entry and all, before they open a plate.
      await expect(entry).toBeVisible()
      await page.locator('.plate[data-plate="field"]').tap()
      await settledOn(page, /#field$/)
      await page.getByRole('button', { name: 'Index', exact: true }).tap()
      await expect(page).not.toHaveURL(/#/)
      await expect(page.locator('.plate-ghost')).toHaveCount(0)
    }
    // It opens by itself about 1.3 s after the plate has gone home: shut for twice that is shut.
    const staysShut = async () => {
      await page.waitForTimeout(2600)
      await expect(sheet).toBeHidden()
    }
    await page.goto('./')
    // Not on arrival: the reader has not seen anything yet.
    await staysShut()
    await visit()
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('Add to Home Screen')
    // A sheet on a phone: once it has risen, it stands on the bottom edge, the width of the screen.
    await sheet.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
    const box = await sheet.boundingBox()
    expect(Math.round(box.width)).toBe(390)
    expect(Math.round(box.y + box.height)).toBe(844)
    await sheet.getByRole('button', { name: 'Got it' }).tap()
    await expect(sheet).toBeHidden()
    // Answered once, it does not open by itself again, on this visit or the next; the entry still opens it.
    await visit()
    await staysShut()
    await page.reload()
    await visit()
    await staysShut()
    await entry.tap()
    await expect(sheet).toBeVisible()
  } finally {
    await context.close()
  }
})

test('opened on a plate, the lab offers itself on the first return to the index', async ({ browser, baseURL }) => {
  // A plate's link, or a reload on a plate: the index and its sheet have never been shown before the return.
  const context = await browser.newContext({ baseURL, userAgent: iPhoneSafari, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    await page.goto('./#field')
    await settledOn(page, /#field$/)
    await page.getByRole('button', { name: 'Index', exact: true }).tap()
    await expect(page).not.toHaveURL(/#/)
    await expect(page.getByRole('dialog', { name: 'Install broke-glass' })).toBeVisible()
    // A sheet of steps is read from its title.
    await expect(page.getByRole('heading', { name: 'Install broke-glass' })).toBeFocused()
  } finally {
    await context.close()
  }
})

test('opened from the Home Screen the lab does not offer to install itself', async ({ browser, baseURL }) => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  const context = await browser.newContext({ baseURL, userAgent: iPhone, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    // Safari's own flag for a web app opened from the Home Screen.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }))
    await page.goto('./')
    await page.locator('.plate[data-plate="field"]').tap()
    await settledOn(page, /#field$/)
    await page.getByRole('button', { name: 'Index', exact: true }).tap()
    await installLoaded(page)
    await page.waitForTimeout(2600)
    await expect(page.getByRole('dialog', { name: 'Install broke-glass' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Install the lab' })).toHaveCount(0)
  } finally {
    await context.close()
  }
  // Installed on a computer, Chrome and Edge open the lab in a window of its own, displayed standalone, even with an
  // offer kept from before.
  const desktop = await browser.newContext({ baseURL })
  try {
    const page = await desktop.newPage()
    await page.addInitScript(() => {
      const query = window.matchMedia
      window.matchMedia = (media) => media === '(display-mode: standalone)' ? { matches: true, media, addEventListener() {}, removeEventListener() {} } : query.call(window, media)
    })
    await page.goto('./')
    await page.evaluate(() => {
      const offer = new Event('beforeinstallprompt', { cancelable: true })
      offer.prompt = async () => {}
      offer.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' })
      dispatchEvent(offer)
    })
    await installLoaded(page)
    await expect(page.getByRole('button', { name: 'Install the lab' })).toHaveCount(0)
  } finally {
    await desktop.close()
  }
})

test('on a phone a swipe that starts on a slider scrolls the page and leaves the slider, and what it saves, as it was', async ({ browser, baseURL }) => {
  // Chrome moves a slider as the finger lands, before it knows the gesture is a scroll: a reader running a thumb down the
  // Design DNA, or past a seek bar, would change a saved setting or the playhead.
  const context = await browser.newContext({ baseURL, viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    // Every value a slider is given is kept: the test must see the browser move the slider as the finger lands, or it
    // has not tested the swipe at all.
    await page.addInitScript(() => {
      window.moves = []
      addEventListener('input', (event) => { if (event.target.type === 'range') window.moves.push(event.target.value) }, true)
    })
    const session = await context.newCDPSession(page)
    const settled = () => expect.poll(() => page.evaluate(async () => {
      const at = scrollY
      await new Promise((done) => setTimeout(done, 150))
      return scrollY === at
    })).toBe(true)
    const swipe = async (locator, across) => {
      await settled()
      const value = await locator.inputValue()
      const box = await locator.boundingBox()
      const [x, y] = [box.x + box.width * across, box.y + box.height / 2]
      const before = await page.evaluate(() => scrollY)
      await page.evaluate(() => window.moves.splice(0))
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let step = 1; step <= 10; step++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - step * 24 }] })
        await page.waitForTimeout(16)
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(() => page.evaluate(() => scrollY), { message: 'the swipe scrolls the page' }).toBeGreaterThan(before)
      expect((await page.evaluate(() => window.moves)).some((moved) => moved !== value), 'the browser moved the slider as the finger landed').toBe(true)
    }
    await page.goto('./#strata')
    await page.getByRole('button', { name: 'DNA', exact: true }).tap()
    const fader = page.getByRole('slider', { name: 'Compaction', exact: true })
    await expect(fader).toBeInViewport()
    const value = await fader.inputValue()
    await swipe(fader, .86)
    await expect(fader).toHaveValue(value)
    await page.reload()
    await expect(page.getByRole('slider', { name: 'Compaction', exact: true })).toHaveValue(value)
    // A seek bar keeps the playhead where it was.
    await page.goto('./#telemetry')
    await page.locator('.tel-row').nth(3).tap()
    const seek = page.getByRole('slider', { name: 'Playback position' })
    await expect(seek).toBeInViewport()
    const position = await seek.inputValue()
    await swipe(seek, .7)
    await expect(seek).toHaveValue(position)
    // A move the browser did not make is not undone: a playing seek bar ticks on under a finger that is not moving it,
    // and WebKit never moves a slider where a finger lands.
    const [before, ticked, after] = await seek.evaluate(async (input) => {
      const was = input.value
      input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'touch' }))
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(Number(was) + 1))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((done) => setTimeout(done, 50))
      const moved = input.value
      input.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch' }))
      await new Promise((done) => setTimeout(done, 50))
      return [was, moved, input.value]
    })
    expect(ticked).not.toBe(before)
    expect(after, 'the owner\'s move stands').toBe(ticked)
  } finally {
    await context.close()
  }
})

test('on a touch screen a toggle tapped off looks off, a held control selects nothing, and a console opened by a finger raises no keyboard', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    // Each scene on a fresh page: a change of hash alone keeps the tool the last paradigm had open.
    const visit = async (hash) => {
      await page.goto('about:blank')
      await page.goto(`./${hash}`)
    }
    // A finger leaves :hover on what it tapped: a toggle turned off must not keep its on colour.
    await visit('#telemetry')
    await page.locator('.tel-row').nth(1).tap()
    const stress = page.locator('.tel-stress')
    await stress.tap()
    await expect(stress).toHaveAttribute('aria-pressed', 'true')
    await stress.tap()
    await expect(stress).toHaveAttribute('aria-pressed', 'false')
    expect(await stress.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe('rgb(255, 59, 0)')
    // Held, a control selects no text: no selection handles, no Copy bar over the specimen.
    await visit('#quantum')
    const coordinate = page.locator('.quantum-coordinate').nth(1)
    const box = await coordinate.boundingBox()
    const session = await context.newCDPSession(page)
    await session.send('Input.synthesizeTapGesture', { x: box.x + box.width / 2, y: box.y + box.height / 2, duration: 1200, gestureSourceType: 'touch' })
    expect(await page.evaluate(() => getSelection().toString())).toBe('')
    // A console opened by a finger is read: focus goes into it, but not into its prompt, so no keyboard comes up over the log.
    await visit('#field')
    const crater = await page.locator('.field-node').nth(0).boundingBox()
    await page.touchscreen.tap(crater.x + crater.width / 2, crater.y + crater.height / 2)
    await expect(page.locator('.field-workspace')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.field-workspace') !== null)).toBe(true)
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-os-command'))).toBe(false)
    // A pen is a finger here: its console waits too.
    await visit('#field')
    const node = await page.locator('.field-node').nth(0).boundingBox()
    for (const type of ['mousePressed', 'mouseReleased']) {
      await session.send('Input.dispatchMouseEvent', { type, x: node.x + node.width / 2, y: node.y + node.height / 2, button: 'left', clickCount: 1, pointerType: 'pen' })
    }
    await expect(page.locator('.field-workspace')).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-os-command'))).toBe(false)
    // QuantumOS focuses its prompt by its own hand, below its workspace: a finger's console still waits.
    await visit('#quantum')
    await page.locator('.quantum-coordinate').nth(0).tap()
    await expect(page.locator('.quantum-workspace')).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-os-command'))).toBe(false)
  } finally {
    await context.close()
  }
})

test('on a phone a tool opened low on the plate comes up into view, and one taller than the screen shows its first control', async ({ browser, baseURL }) => {
  // Sixteen tools, each given the second and a half a growing tool is followed for.
  test.setTimeout(120_000)
  for (const viewport of [{ width: 393, height: 659 }, { width: 844, height: 390 }]) {
    const context = await browser.newContext({ baseURL, viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
    try {
      const page = await context.newPage()
      for (let i = 0; i < names.length; i++) {
        await page.goto('about:blank')
        await page.goto(`./#${surfaces[i].slice(1).replace(/-os$/, '').replace(/^wet$/, 'wetware')}`)
        const launcher = page.locator(launchers[i]).nth(3)
        await launcher.scrollIntoViewIfNeeded()
        const box = await launcher.boundingBox()
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        const tool = page.locator(tools[i]).first()
        await expect(tool).toBeVisible()
        // A tool that opens by growing is followed until it has opened, and brought into view once more at 1.5 s.
        await page.waitForTimeout(1800)
        // The page has come to rest where the tool is, or where its first control is.
        await expect.poll(async () => page.evaluate(async () => {
          const at = scrollY
          await new Promise((done) => setTimeout(done, 150))
          return scrollY === at
        })).toBe(true)
        const focused = await page.evaluate(() => {
          const box = document.activeElement?.getBoundingClientRect()
          return box ? { top: box.top, bottom: box.bottom } : null
        })
        // A tool that fits the screen is in view whole; one taller than it shows its first control.
        const rect = await tool.evaluate((element) => element.getBoundingClientRect().toJSON())
        if (rect.height <= viewport.height) {
          expect(rect.top, `${names[i]} at ${viewport.width} × ${viewport.height}: the tool's top`).toBeGreaterThanOrEqual(-1)
          expect(rect.bottom, `${names[i]} at ${viewport.width} × ${viewport.height}: the tool's foot`).toBeLessThanOrEqual(viewport.height + 1)
        }
        expect(focused, `${names[i]} at ${viewport.width} × ${viewport.height}: the focused control`).not.toBeNull()
        expect(focused.top, `${names[i]} at ${viewport.width} × ${viewport.height}: the focused control's top`).toBeGreaterThanOrEqual(-1)
        expect(focused.bottom, `${names[i]} at ${viewport.width} × ${viewport.height}: the focused control's foot`).toBeLessThanOrEqual(viewport.height + 1)
      }
    } finally {
      await context.close()
    }
  }
})

test('a tool brought into view as it opens leaves the page where the reader puts it once they act', async ({ browser, baseURL }) => {
  // StrataOS's gallery opens by growing, and is brought into view once more after; a key pressed before that is the
  // reader's, and the page stays where they scroll it.
  const context = await browser.newContext({ baseURL, viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.goto('./#strata')
    const bed = page.locator('.strata-bed').nth(3)
    await bed.scrollIntoViewIfNeeded()
    const box = await bed.boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('.strata-gallery')).toBeVisible()
    await page.keyboard.press('Shift')
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(1900)
    expect(await page.evaluate(() => scrollY), 'the page where the reader left it').toBe(0)
  } finally {
    await context.close()
  }
})

test('on a phone on its side a command typed into QuantumOS\'s prompt leaves the prompt on screen', async ({ browser, baseURL }) => {
  // The prompt sits at the foot of the plate, under the tools it opens: the tool opened must not carry it away.
  const context = await browser.newContext({ baseURL, viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.goto('./#quantum')
    await page.keyboard.press('Control+k')
    await expect(prompt(page)).toBeFocused()
    await expect(prompt(page)).toBeInViewport()
    for (const command of ['open search', 'open telemetry', 'open media']) {
      await prompt(page).fill(command)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(700)
      await expect(prompt(page), command).toBeFocused()
      await expect(prompt(page), command).toBeInViewport()
    }
  } finally {
    await context.close()
  }
})

test('Back steps out of what is open before it leaves: the tool, then fullscreen, and back on the index the next plate opens on its home screen', async ({ page }) => {
  // Android's Back reaches a page as a close request on its CloseWatcher: the watchers the lab makes are kept, to be asked.
  await page.addInitScript(() => {
    const Real = window.CloseWatcher
    window.watchers = []
    window.CloseWatcher = class extends Real {
      constructor(...rest) {
        super(...rest)
        window.watchers.push(this)
      }
    }
  })
  const workspace = page.locator('.field-workspace')
  await page.goto('./')
  await page.locator('.plate[data-plate="field"]').click()
  await settledOn(page, /#field$/)
  await page.locator('.field-node').nth(1).click()
  await expect(workspace).toBeVisible()
  await page.evaluate(() => window.watchers.at(-1).requestClose())
  await expect(workspace).toHaveCount(0)
  await expect(page).toHaveURL(/#field$/)
  // In fullscreen with a tool open: the tool first, then fullscreen, as Esc does.
  await page.getByRole('button', { name: 'Native Fullscreen' }).click()
  await page.locator('.native-surface .field-node').nth(1).click()
  await expect(workspace).toBeVisible()
  await page.evaluate(() => window.watchers.at(-1).requestClose())
  await expect(workspace).toHaveCount(0)
  await expect(page.locator('.native-mode')).toBeVisible()
  await page.evaluate(() => window.watchers.at(-1).requestClose())
  await expect(page.locator('.native-mode')).toHaveCount(0)
  // History's Back to the index steps out of the tool too: the next plate opens on its home screen, not into the tool.
  await page.locator('.field-node').nth(1).click()
  await expect(workspace).toBeVisible()
  await page.goBack()
  await expect(page).not.toHaveURL(/#/)
  await page.locator('.plate[data-plate="field"]').click()
  await settledOn(page, /#field$/)
  await expect(page.locator('.field-os')).not.toHaveAttribute('data-active', /./)
})

test('from the keyboard: a console comes into view, nothing takes focus unseen, digits switch from a slider and focus stays in the specimen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./#quantum')
  // QuantumOS keeps its prompt at the foot of the plate, below the fold of this window until the console brings it up.
  await page.keyboard.press('Control+k')
  await expect(prompt(page)).toBeFocused()
  await expect(prompt(page)).toBeInViewport({ ratio: .9 })
  // With the console already open and the prompt scrolled away, Ctrl+K alone brings it back.
  await page.evaluate(() => scrollTo(0, 0))
  await page.locator('.dna').getByRole('heading', { level: 1 }).focus()
  await page.keyboard.press('Control+k')
  await expect(prompt(page)).toBeFocused()
  await expect(prompt(page)).toBeInViewport({ ratio: .9 })
  // Opened by a mouse, the console's prompt takes the focus in view too.
  await page.keyboard.press('Escape')
  await page.evaluate(() => scrollTo(0, 0))
  await page.locator('.quantum-coordinate').nth(0).click()
  await expect(prompt(page)).toBeFocused()
  await expect(prompt(page)).toBeInViewport({ ratio: .9 })
  // Enter submits: the hidden submit button is no Tab stop.
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.textContent)).not.toBe('Run command')
  await page.keyboard.press('Escape')
  // A slider has no use for digits: they switch paradigm from it, and the fader in its place keeps the focus.
  await page.getByRole('slider', { name: 'Particle Count' }).focus()
  await page.keyboard.press('1')
  await expect(page).toHaveURL(/#field$/)
  await expect(page.getByRole('slider', { name: 'Gravity Warp' })).toBeFocused()
  // The digit of the plate on show changes nothing, focus included.
  await page.locator('.field-node').nth(2).focus()
  await page.keyboard.press('1')
  await expect(page.locator('.field-node').nth(2)).toBeFocused()
  // Safari and Firefox on a Mac give a click's focus to the screen around a button: the tool it opens still takes it.
  await page.getByRole('region', { name: 'FieldOS specimen' }).focus()
  await page.locator('.field-node').nth(1).evaluate((node) => node.click())
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.field-workspace') !== null)).toBe(true)
  await page.keyboard.press('Escape')
  // From inside the specimen, focus stays in it across a switch, and the new plate is announced.
  await page.locator('.field-node').nth(1).focus()
  await page.keyboard.press('2')
  await expect(page).toHaveURL(/#wetware$/)
  await expect(page.getByRole('region', { name: 'WetwareOS specimen' })).toBeFocused()
  await expect(page.locator('.focus-plate')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('.focus-plate')).toContainText('PL. 02')
  // The legend names the key either keyboard has.
  await expect(page.locator('.dna-keys')).toContainText('⌘K / Ctrl K')
})

test('short windows, phones on their side, upright tablets and notched landscape keep the specimen and the plates in view', async ({ browser, baseURL }) => {
  const open = async (options, path) => {
    const context = await browser.newContext({ baseURL, ...options })
    const page = await context.newPage()
    await page.goto(path)
    await expect(page.locator('.plate[data-plate], .focus-device, .bare-stage').first()).toBeVisible()
    return { context, page }
  }
  // A laptop window shorter than the device: stuck while the Design DNA is read, the device shows its foot.
  {
    const { context, page } = await open({ viewport: { width: 1280, height: 585 } }, './#spatial')
    await page.evaluate(() => scrollTo(0, 400))
    await expect.poll(() => page.locator('.iphone-screen').evaluate((screen) => screen.getBoundingClientRect().bottom)).toBeLessThanOrEqual(585)
    await context.close()
  }
  // A phone on its side, narrow or as wide as today's: one row of plates, each within the height of the screen.
  for (const viewport of [{ width: 658, height: 320 }, { width: 844, height: 390 }]) {
    const { context, page } = await open({ viewport, isMobile: true, hasTouch: true }, './')
    const boxes = await page.locator('.plate[data-plate]').evaluateAll((plates) => plates.map((plate) => plate.getBoundingClientRect().toJSON()))
    expect(new Set(boxes.map((box) => Math.round(box.top))).size, `rows of plates at ${viewport.width} × ${viewport.height}`).toBe(1)
    for (const box of boxes) expect(box.height).toBeLessThanOrEqual(viewport.height)
    for (const box of boxes) expect(box.right).toBeLessThanOrEqual(viewport.width)
    await context.close()
  }
  // An upright tablet: every plate on the screen at once, none in a strip past its edge.
  {
    const { context, page } = await open({ viewport: { width: 768, height: 1024 }, hasTouch: true }, './')
    const rights = await page.locator('.plate').evaluateAll((plates) => plates.map((plate) => plate.getBoundingClientRect().right))
    for (const right of rights) expect(right).toBeLessThanOrEqual(768)
    await context.close()
  }
  // A notched iPhone on its side lays the page edge to edge: the lab's margin clears the 59 px under the island.
  {
    const { context, page } = await open({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, './')
    const session = await context.newCDPSession(page)
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 59, bottom: 21, right: 59 } })
    await page.reload()
    for (const column of await page.locator('.page-width').all()) {
      const box = await column.boundingBox()
      expect(box.x, 'the left margin').toBeGreaterThanOrEqual(59)
      expect(box.x + box.width, 'the right margin').toBeLessThanOrEqual(852 - 59)
    }
    await context.close()
  }
})

test('in forced colours the faders and seek bars are drawn by the system, what is pressed is outlined, and the plates read', async ({ page }) => {
  // A contrast theme drops the gradients and shadows that draw the lab's faders and mark its pressed controls.
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('./')
  expect(await page.locator('.plate-raster').first().evaluate((raster) => getComputedStyle(raster).backgroundColor)).not.toBe('rgb(11, 11, 12)')
  const pressed = (locator) => locator.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(await pressed(page.getByRole('navigation', { name: 'Showcase view' }).getByRole('button', { name: 'Index' }))).toBe('solid')
  await page.goto('./#field')
  for (const fader of await page.locator('.dna-fader input').all()) expect(await fader.evaluate((input) => getComputedStyle(input).appearance)).toBe('auto')
  expect(await pressed(page.locator('.dna-switch button[aria-pressed="true"]'))).toBe('solid')
  // Focused as well, it shows it: the ring changes.
  await page.keyboard.press('Shift')
  await page.locator('.dna-switch button[aria-pressed="true"]').focus()
  expect(await pressed(page.locator('.dna-switch button[aria-pressed="true"]'))).toBe('double')
  // Every paradigm's seek bar but FieldOS's, which is its ring.
  for (let i = 1; i < names.length; i++) {
    await switchTo(page, i)
    await page.locator(launchers[i]).nth(3).click()
    const seek = page.getByRole('slider', { name: 'Playback position' })
    expect(await seek.evaluate((input) => getComputedStyle(input).appearance), names[i]).toBe('auto')
    await page.keyboard.press('Escape')
  }
})

test('on a tablet every control of the TelemetryOS bays and the QuantumOS console is a finger\'s size as drawn, and so is Reset', async ({ browser, baseURL }) => {
  // A landscape tablet draws the device at 310 px, 0.79 of its size: what passes at 1:1 must still pass there.
  const context = await browser.newContext({ baseURL, viewport: { width: 1080, height: 810 }, hasTouch: true })
  // Measured once the tool has finished opening: every animation that ends has ended.
  const settle = (root) => Promise.all(root.getAnimations({ subtree: true })
    .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished))
  try {
    const page = await context.newPage()
    await page.goto('./#telemetry')
    for (const row of [0, 1, 2, 3]) {
      await page.locator('.tel-row').nth(row).tap()
      await expect(page.locator('.tel-bay')).toBeVisible()
      await page.locator('.telemetry-os').evaluate(settle)
      expect(await brokenTargets(page, '.telemetry-os'), `TelemetryOS bay ${row + 1}`).toEqual([])
      await page.getByRole('button', { name: 'Close bay' }).tap()
    }
    await page.goto('./#quantum')
    await page.locator('.quantum-coordinate').nth(0).tap()
    await expect(page.locator('.quantum-workspace')).toBeVisible()
    await page.locator('.quantum-os').evaluate(settle)
    expect(await brokenTargets(page, '.quantum-os'), 'QuantumOS console').toEqual([])
    expect((await page.locator('.dna-reset').boundingBox()).height).toBeGreaterThanOrEqual(24)
  } finally {
    await context.close()
  }
})

test('with reduced motion a FieldOS crater still follows the hand that drags it, and goes home when let go', async ({ page }) => {
  // Reduced motion stills what the reader did not start, not what they are doing.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#field')
  const crater = page.locator('.field-node').nth(1)
  const moved = () => crater.evaluate((element) => (element.style.translate || '0px 0px').split(' ').map(parseFloat))
  const box = await crater.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 50, { steps: 8 })
  await expect.poll(async () => (await moved())[1]).toBeGreaterThan(30)
  expect((await moved())[0]).toBeGreaterThan(20)
  await page.mouse.up()
  await expect.poll(async () => Math.hypot(...await moved())).toBeLessThan(1)
})

test('the TelemetryOS strip keeps its level labels apart when a spike squeezes the trace', async ({ page }) => {
  // Each repaint of the strip is recorded: the labels it prints and where.
  await page.addInitScript(() => {
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype
    window.stripPaints = []
    CanvasRenderingContext2D.prototype.clearRect = function (...rest) {
      if (this.canvas.classList?.contains('tel-strip')) window.stripPaints.push([])
      return clearRect.apply(this, rest)
    }
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (this.canvas.classList?.contains('tel-strip') && /^\d+\.\d$/.test(text)) window.stripPaints.at(-1)?.push([text, y])
      return fillText.call(this, text, x, y, ...rest)
    }
  })
  await page.goto('./#telemetry')
  await page.locator('.tel-row').nth(0).click()
  await page.getByRole('button', { name: 'spike', exact: true }).click()
  await page.getByRole('button', { name: 'Close bay' }).click()
  await page.locator('.tel-row').nth(1).click()
  await expect.poll(() => page.evaluate(() => window.stripPaints.length)).toBeGreaterThan(4)
  const crowded = await page.evaluate(() => window.stripPaints.flatMap((labels) => labels.flatMap(([text, y], index) =>
    labels.slice(index + 1).filter(([other, at]) => other !== text && Math.abs(at - y) < 10).map(([other]) => `${text} / ${other}`))))
  expect(crowded).toEqual([])
})

test('on an iPhone the page is held at its scale while a field is typed in, so it never zooms; elsewhere, and before and after, it pinches', async ({ browser, baseURL }) => {
  const viewports = async (options) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...options })
    const page = await context.newPage()
    const content = () => page.locator('meta[name="viewport"]').getAttribute('content')
    await page.goto('./#field')
    await page.keyboard.press('Control+k')
    await expect(prompt(page)).toBeFocused()
    await page.evaluate(() => document.activeElement.blur())
    const read = [await content()]
    // A finger reaching for the field holds the scale before the field takes the focus, until the field is left.
    const box = await prompt(page).boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    read.push(await content())
    await page.evaluate(() => document.activeElement.blur())
    read.push(await content())
    await context.close()
    return read
  }
  const [free, typing, left] = await viewports({ userAgent: iPhoneSafari })
  expect(free).not.toContain('maximum-scale')
  expect(typing).toContain('maximum-scale=1')
  expect(left).toBe(free)
  const android = await viewports({})
  for (const content of android) expect(content).not.toContain('maximum-scale')
  // Kept for both: a keyboard is laid over the page rather than shrinking it.
  expect(android[0]).toContain('interactive-widget=resizes-visual')
})
