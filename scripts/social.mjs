// Capture each finished set directly from the player. Run with the Vite dev server open.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { setURL } from '../src/routes.js'

const layouts = {
  10252: ['Volkswagen\nBeetle', 820, 640, 845, 70],
  10280: ['Flower\nBouquet', 760, 550, 850, 76],
  10281: ['Bonsai\nTree', 800, 650, 845, 78],
  10293: ['Santa’s\nVisit', 795, 645, 840, 76],
  10308: ['Holiday\nMain Street', 800, 640, 845, 68],
  10317: ['Land Rover\nDefender 90', 760, 656, 843, 67],
  21042: ['Statue of\nLiberty', 760, 620, 850, 76],
  21321: ['International\nSpace Station', 880, 640, 850, 60],
  75277: ['Boba Fett\nHelmet', 760, 540, 850, 76],
  77984: ['Jurassic Park\nJeep Wrangler', 868, 665, 847, 62],
  75419: ['Death Star', 810, 584, 837, 78],
  75192: ['Millennium\nFalcon', 850, 656, 840, 66],
  42171: ['Mercedes-AMG\nF1 W14', 925, 626, 828, 56],
}

mkdirSync('public/social', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 2,
  })
  const base = process.env.APP_URL || 'http://127.0.0.1:5173/'
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  for (const [id, [name, w, h, cx, size]] of Object.entries(layouts)) {
    if (process.argv[2] && id !== process.argv[2]) continue
    await page.goto(setURL(base, id, { finished: true }).href)
    await page.waitForSelector('#loading', { state: 'hidden' })
    await page.evaluate(
      ({ id, name }) => {
        const stage = document.querySelector('#stage')
        document.body.append(stage)
        const brand = document.createElement('div')
        brand.innerHTML =
          '<header><img src="/mark.svg" alt="">Brickplay</header><article><div>SET ' +
          id +
          '</div><strong></strong><p>Interactive 3D instructions</p></article><aside></aside>'
        brand.querySelector('strong').textContent = name
        document.body.append(brand)
      },
      { id, name },
    )
    await page.addStyleTag({
      content: `
      body > :not(#stage):not(:last-child){visibility:hidden!important}
      body {display:block;overflow:hidden;background:radial-gradient(#dce0de 1px,transparent 1px) 0 0/28px 28px,#f3f5f4}
      #stage {position:fixed;inset:auto;left:${cx - w / 2}px;top:${Math.round(292 - h * 0.444)}px;width:${w}px;height:${h}px;
        mask-image:linear-gradient(to right,transparent,#000 13%,black 91%,transparent),linear-gradient(transparent,black 10%,black 94%,transparent);
        mask-composite:intersect}
      body>div:last-child {position:absolute;inset:0;color:#191e1c}
      header {position:absolute;left:54px;top:49px;display:flex;align-items:center;gap:12px;letter-spacing:-2.3px;font:800 46px 'Manrope Variable';background:none;border:none;padding:0;height:auto}
      header img {width:72px}
      article {position:absolute;left:64px;top:53%;transform:translateY(-50%)}
      article div {display:flex;align-items:center;gap:14px;font-size:21px;font-weight:750;letter-spacing:2.5px;color:#59645f}
      article div::before {content:'';background:#ff5a19;border-radius:2px;width:34px;height:5px}
      strong {display:block;white-space:pre;margin:21px 0 19px;font:800 ${size}px/1.05 'Inter Variable';letter-spacing:-.063em}
      p {font-size:29px;font-weight:540;letter-spacing:-1.1px;color:#536059;margin:0}
      aside {position:absolute;bottom:48px;left:64px;right:64px;height:7px;border-radius:6px;background:linear-gradient(to right,#fc5717 68%,#d5dbd8 68%)}
      aside::after {content:'';display:block;position:absolute;left:68%;top:50%;transform:translate(-50%,-50%);width:23px;height:23px;border-radius:50%;border:3px solid white;background:#fc5717;box-shadow:0 3px 7px #1112}
    `,
    })
    await page.evaluate(async () => {
      await document.fonts.ready
      await document.querySelector('body>div:last-child header img').decode()
    })
    await page.waitForTimeout(500)
    if (errors.length) throw new Error(errors.join('\n'))
    await page.screenshot({
      path: 'public/social/' + id + '.jpg',
      type: 'jpeg',
      quality: 96,
      scale: 'css',
    })
    console.log(id)
  }
} finally {
  await browser.close()
}
