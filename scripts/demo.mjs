// Record real browser frames at a deterministic cadence. No simulated model images.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const ffmpeg = execFileSync('.venv/bin/python', [
  '-c',
  'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())',
])
  .toString()
  .trim()
mkdirSync('tmp/demo', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const fps = 24
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) => {
      if (fn.name === 'animate') {
        window.advanceFrame = fn
        return 1
      }
      return native(fn)
    }
  })
  await page.goto(process.env.APP_URL || 'http://localhost:5173/')
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.evaluate(async () => {
    await document.fonts.ready
    if (!window.advanceFrame) throw Error('Use the unminified development server')
  })
  const cdp = await page.context().newCDPSession(page)
  const click = async (sel) => {
    const rect = await page.locator(sel).boundingBox()
    if (!rect) throw Error(sel)
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }
  const rate = async (speed) =>
    page
      .getByText(speed + '×', { exact: true })
      .last()
      .click()
  const seek = async (n) =>
    page.evaluate((n) => {
      const slider = document.getElementById('timeline')
      slider.value = n
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
  const rest = () => page.mouse.move(245, 350)
  const drag = async (i, a, b, dx, dy, button = 'left') => {
    if (i < a || i > b) return
    const k = 0.5 - 0.5 * Math.cos((Math.PI * (i - a)) / (b - a))
    if (i === a) {
      await page.mouse.move(704, 411)
      await page.mouse.down({ button })
    }
    await page.mouse.move(704 + dx * k, 411 + dy * k)
    if (i === b) {
      await page.mouse.up({ button })
      await rest()
    }
  }
  for (let i = 0; i < fps * 30; i++) {
    await drag(i, 10, 72, 145, 31)
    if (i === 76) await click('#speed')
    if (i === 94) await rate(2)
    if (i === 101) {
      await click('#play')
      await click('#reset')
      await rest()
    }
    if (i === 172) await click('#play')
    if (i >= 184 && i <= 201)
      await seek(12.98 + (77.99 - 12.98) * (0.5 - 0.5 * Math.cos(((i - 184) * Math.PI) / 17)))
    if (i === 210) {
      await click('#manual')
      await rest()
    }
    if (i === 249) {
      await click('#manual')
      await click('#speed')
    }
    if (i === 270) {
      await rate(20)
      await seek(139.1)
    }
    if (i === 274) {
      await click('#play')
      await rest()
    }
    if (i === 345) await click('#play')
    if (i === 360) {
      await seek(173.98)
      await rest()
    }
    if (i >= 369 && i <= 380) await page.mouse.wheel(0, 20)
    await drag(i, 384, 410, 115, 22, 'right')
    if (i === 414) {
      await click('#reset')
      await seek(224.001)
      await click('#speed')
    }
    if (i === 430) {
      await rate(4)
      await rest()
    }
    if (i === 441) {
      await click('#play')
      await rest()
    }
    if (i === 482) {
      await click('#play')
      await rest()
    }
    await drag(i, 490, 520, 82, 44)
    if (i === 525) {
      await click('#reset')
      await seek(290.001)
      await click('#speed')
    }
    if (i === 539) {
      await rate(8)
      await click('#play')
      await rest()
    }
    if (i === 600) {
      await click('#back')
      await click('#reset')
      await rest()
    }
    await drag(i, 609, 704, -264, 23)
    await page.evaluate((t) => window.advanceFrame(t), 1000 + (i * 1000) / fps)
    if (i % 48 === 0)
      console.log(
        'seconds',
        i / fps,
        await page.textContent('#page'),
        await page.textContent('#name'),
        await page.textContent('#rate'),
      )
    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 94,
      fromSurface: true,
    })
    writeFileSync(
      'tmp/demo/' + String(i).padStart(4, '0') + '.jpg',
      Buffer.from(shot.data, 'base64'),
    )
    if (errors.length) throw Error(errors.join('\n'))
  }
} finally {
  await browser.close()
}
execFileSync(ffmpeg, [
  '-loglevel',
  'error',
  '-y',
  '-framerate',
  String(fps),
  '-i',
  'tmp/demo/%04d.jpg',
  '-frames:v',
  String(30 * fps),
  '-c:v',
  'libx264',
  '-crf',
  '16',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  'output/Brickplay-30s.mp4',
])
