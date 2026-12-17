import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 740 } })
  const picker = page.locator('#buildPicker')
  const search = picker.getByRole('searchbox')
  const links = picker.getByRole('link')
  const button = page.locator('#library')
  const url = process.env.APP_URL || 'http://localhost:5173/'
  // Exercise the cutoff without adding builds to the installed library.
  await page.route('**/sets/sample-*/thumb/*.webp', (route) =>
    route.fulfill({ path: 'public/thumb/finished.webp' }),
  )
  for (const count of [10, 11]) {
    await page.route(
      '**/library.json',
      async (route) => {
        const response = await route.fetch()
        const books = (await response.json()).slice(0, 3)
        while (books.length < count) {
          const id = 'sample-' + books.length
          books.push({ ...books[0], id, title: 'Sample build ' + id })
        }
        await route.fulfill({ response, json: books })
      },
      { times: 1 },
    )
    await page.goto(url)
    await button.click()
    assert.equal(await links.count(), count)
    assert.equal(await search.isVisible(), count > 10)
  }
  await page.keyboard.type('jEeP Wr')
  assert.equal(await links.count(), 1)
  assert.match(await links.innerText(), /Jeep Wrangler/)
  assert.equal(await page.getAttribute('#play', 'data-playing'), 'false')
  await search.fill('missing')
  assert(await picker.getByRole('status').isVisible())
  await page.keyboard.press('Escape')
  assert(await picker.isHidden())
  await button.click()
  assert.equal(await search.inputValue(), '')
  await search.fill('75419')
  assert.equal(await links.count(), 1)
  await page.keyboard.press('Enter')
  await page.waitForSelector('#library:not(:disabled) #buildTitle:text("Death Star")')
  console.log('Library search cutoff, filtering, keyboard access and build selection passed')
} finally {
  await browser.close()
}
