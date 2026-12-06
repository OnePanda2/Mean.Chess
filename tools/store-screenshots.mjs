// The store pictures (docs/MOBILE-STORES.md §4): the seven screenshots from the real app, each with
// its caption on a band above, at Google Play's phone, 7-inch and 10-inch tablet sizes, and the
// feature graphic. Toybox stays out of every picture (D-68). No device frames, nothing the app
// doesn't do.
//
// Usage: node tools/store-screenshots.mjs [phone] [tablet7] [tablet10] [feature]   (all by default)
//        STORE_SCENES=online,themes node tools/store-screenshots.mjs phone   (only those scenes)
// It starts its own app-mode site (port 4176) and game server (port 8791), and writes store/screenshots/
// <size>/<n>-<name>.png and store/feature-graphic.png (24-bit PNG, as Play asks).
// The functions given to page.evaluate run in the browser, where these exist.
/* global window, document */
import { chromium } from '@playwright/test'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SITE_PORT = 4176
const SERVER_PORT = 8791
const SITE = `http://localhost:${SITE_PORT}`
const OUT = 'store'
const asked = process.argv.slice(2)
const wanted = (name) => asked.length === 0 || asked.includes(name)
const only = process.env.STORE_SCENES?.split(',') ?? null

/** Google Play's sizes: the canvas, the caption band and where the app's screen sits under it. */
const SIZES = {
  phone: { width: 1080, height: 1920, band: 330, font: 84, shot: { x: 60, width: 960 }, dpr: 2.5, mobile: true },
  tablet7: { width: 1200, height: 1920, band: 330, font: 88, shot: { x: 60, width: 1080 }, dpr: 2, mobile: true },
  tablet10: { width: 2560, height: 1600, band: 250, font: 96, shot: { x: 160, width: 2240 }, dpr: 1.75, mobile: false },
}

// The press-kit game (media/recorder/shots.json): White's king on e3 slices through its own pawn on
// e4 into Black's king on e5, a Royal Slaughter.
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const PRESS_MOVES = JSON.parse(readFileSync('media/recorder/shots.json', 'utf8'))[0].moves
const VS_COMPUTER = { kind: 'computer', level: 'mean', human: 'white' }

const SCENES = [
  { name: 'kings-kill-kings', caption: 'Kings <em>kill</em> kings.', game: PRESS_MOVES, steps: [{ click: 'e3' }, { click: 'e5' }, { advance: 650 }] },
  { name: 'eat-to-live', caption: 'Checkmated? <em>Eat</em> your own piece and live.', url: '/tutorial/', tutorial: 0, press: /I know how chess works/ },
  { name: 'lessons', caption: 'Learn it in <em>16</em> hands-on lessons', url: '/tutorial/', tutorial: 3, press: /Continue where you left off/ },
  { name: 'computer', caption: 'Beat the computer: Nice, Mean, <em>Ruthless</em> or Auto', url: '/play/?new=computer' },
  { name: 'themes', caption: 'Pick a look. <em>Original</em> art.', themes: ['mean', 'sugar', 'arcade', 'picnic'] },
  { name: 'endings', caption: 'Every game ends with a <em>bang</em>', game: PRESS_MOVES, steps: [{ click: 'e3' }, { click: 'e5' }, { advance: 5200 }] },
  { name: 'online', caption: 'Play a friend online: just <em>send a link</em>', online: true },
]

const VIRTUAL_TIME = readFileSync('media/recorder/clip.mjs', 'utf8').match(/const VIRTUAL_TIME = `([\s\S]*?)`\r?\n/)[1]
const FONT = readFileSync('node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff2').toString('base64')
const CROWN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18 1.5 7.5l5.5 4.5L12 4l5 8 5.5-4.5L21 18z" fill="currentColor"/><rect x="3" y="19.5" width="18" height="2.5" rx="1" fill="currentColor"/></svg>`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function start(command, args, env = {}) {
  return spawn(process.execPath, [command, ...args], { env: { ...process.env, ...env }, stdio: 'ignore' })
}

async function waitFor(url) {
  for (let i = 0; i < 150; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return
    await sleep(400)
  }
  throw new Error(`${url} did not start`)
}

function stop(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else child.kill()
}

const state = mkdtempSync(join(tmpdir(), 'meanchess-store-'))
const server = start('node_modules/wrangler/bin/wrangler.js', ['dev', '-c', 'server/wrangler.jsonc', '--port', String(SERVER_PORT), '--persist-to', state, '--var', `ALLOWED_ORIGINS:${SITE}`])
const site = start('node_modules/vite/bin/vite.js', ['--mode', 'app', '--port', String(SITE_PORT), '--strictPort'], { VITE_ONLINE_URL: `http://localhost:${SERVER_PORT}` })
const browser = await chromium.launch({ channel: 'chrome' })

/** A fresh page of the app at the size's screen, with the given saved state. */
async function open(size, { theme = 'mean', game = null, tutorial = null, virtual = false, height = null } = {}) {
  const width = size.shot.width / size.dpr
  const context = await browser.newContext({
    viewport: { width: Math.round(width), height: Math.round((height ?? size.height - size.band) / size.dpr) },
    deviceScaleFactor: size.dpr,
    isMobile: size.mobile,
    hasTouch: size.mobile,
  })
  const page = await context.newPage()
  if (virtual) await page.addInitScript(VIRTUAL_TIME)
  await page.goto(`${SITE}/play/`)
  await page.evaluate(
    ({ theme, game, tutorial, opponent }) => {
      localStorage.clear()
      // The computer's lines (D-60) stay quiet: a bubble would cover the top bar.
      localStorage.setItem('mean-chess:appearance:v1', JSON.stringify({ theme, animations: true, chatter: false }))
      localStorage.setItem('mean-chess:tutorial:v1', JSON.stringify(tutorial === null ? { lesson: 0, finished: true } : { lesson: tutorial, finished: false }))
      if (game) {
        localStorage.setItem('mean-chess:game:v1', JSON.stringify({ format: 'mean-chess-game', version: 1, rules: '0.1', start: game.start, moves: game.moves, result: null }))
        localStorage.setItem('mean-chess:opponent:v1', JSON.stringify(opponent))
      }
    },
    { theme, game, tutorial, opponent: VS_COMPUTER },
  )
  return page
}

async function settle(page, virtual) {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await sleep(700)
  if (virtual) await page.evaluate(() => window.__clip.advance(2000))
}

async function act(page, steps) {
  for (const step of steps) {
    if (step.click) await page.evaluate((square) => window.__clip.act(() => document.querySelector(`[data-square="${square}"]`).click()), step.click)
    else if (step.advance !== undefined) await page.evaluate((ms) => window.__clip.advance(ms), step.advance)
  }
}

/** The app's screen for one scene, as a PNG, or for "themes" four board crops. */
async function capture(size, scene) {
  if (scene.themes) {
    const screens = []
    for (const theme of scene.themes) {
      const page = await open(size, { theme, game: { start: START, moves: PRESS_MOVES.slice(0, 44) } })
      await page.goto(`${SITE}/play/`)
      await settle(page, false)
      screens.push(await page.screenshot())
      await page.context().close()
    }
    return { screens }
  }
  if (scene.online) return { png: await onlineGame(size) }
  const virtual = Boolean(scene.steps)
  const page = await open(size, { game: scene.game ? { start: START, moves: scene.game } : null, tutorial: scene.tutorial ?? null, virtual })
  await page.goto(`${SITE}${scene.url ?? '/play/'}`)
  await settle(page, virtual)
  if (scene.press) {
    await page.getByRole('button', { name: scene.press }).click()
    await sleep(900)
    // A lesson's board sits under its text: show the board, with the task just above it.
    await page.locator('.board').evaluate((board) => {
      if (board.getBoundingClientRect().bottom <= window.innerHeight) return
      board.scrollIntoView({ block: 'end' })
      window.scrollBy(0, 24)
    })
    await sleep(400)
  }
  if (scene.steps) await act(page, scene.steps)
  else await sleep(600)
  const png = await page.screenshot()
  await page.context().close()
  return { png }
}

/** Two players on the local game server; the picture is White's screen a few moves in. */
async function onlineGame(size) {
  const alice = await open(size)
  const bob = await open(SIZES.phone)
  await alice.goto(`${SITE}/online/`)
  await alice.getByRole('radio', { name: 'White' }).check()
  await alice.getByRole('button', { name: 'Create invite' }).click()
  // The app's invite links point at the website; the second player opens the same invite locally.
  const link = new URL(await alice.getByRole('textbox', { name: 'Invite link' }).inputValue())
  await bob.goto(`${SITE}${link.pathname}${link.search}${link.hash}`)
  await bob.getByRole('button', { name: 'Join game' }).click()
  await alice.getByRole('status').waitFor()
  const square = (page, name) => page.locator(`.board__squares [data-square="${name}"]`)
  const moves = [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5'], ['b1', 'c3'], ['d5', 'a5'], ['g1', 'f3'], ['c8', 'g4']]
  for (const [index, [from, to]] of moves.entries()) {
    const page = index % 2 === 0 ? alice : bob
    await square(page, from).click()
    await sleep(150)
    await square(page, to).click()
    await sleep(900)
  }
  await sleep(2600)
  // Clicking a square scrolls it into view: back to the top, where the player's screen starts.
  await alice.evaluate(() => window.scrollTo(0, 0))
  await sleep(300)
  const png = await alice.screenshot()
  await alice.context().close()
  await bob.context().close()
  return png
}

const STYLE = `
  @font-face { font-family: 'Cormorant Garamond'; font-weight: 700; src: url(data:font/woff2;base64,${FONT}) format('woff2'); }
  html, body { margin: 0; background: #0b0b0d; }
  .canvas { position: relative; overflow: hidden; color: #ece7de;
    background: radial-gradient(circle at 20% 8%, rgb(215 38 63 / 0.22), transparent 45%),
      radial-gradient(circle at 88% 4%, rgb(208 171 82 / 0.14), transparent 35%), #0b0b0d; }
  .caption { position: absolute; inset: 0 0 auto; display: grid; place-items: center; padding: 0 70px; text-align: center;
    font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 700; line-height: 1.02; letter-spacing: -0.005em; text-wrap: balance; }
  em { color: #d7263f; font-style: normal; }
  .shot { position: absolute; overflow: hidden; border-radius: 40px 40px 0 0;
    box-shadow: 0 0 0 3px #2b2b34, 0 -16px 70px rgb(215 38 63 / 0.16); }
  .shot img { display: block; width: 100%; height: 100%; }
  .caption p { margin: 0; }
  .themes { display: grid; grid-template-columns: auto auto; gap: 24px; place-content: center; height: 100%; background: #0f0f12; }
  .themes img { border-radius: 18px; box-shadow: 0 0 0 2px #2b2b34, 0 14px 40px rgb(0 0 0 / 0.55); }
`

const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`

/** One finished screenshot: caption band, then the app's screen down to the bottom edge. */
async function compose(size, scene, captured) {
  const shotHeight = size.height - size.band
  // Four themes: the same screen four times, two by two, as large as the space allows.
  const gap = 24
  const aspect = size.shot.width / shotHeight
  const tile = Math.floor(Math.min((size.shot.width - 3 * gap) / 2, ((shotHeight - 3 * gap) / 2) * aspect))
  const inner = captured.screens
    ? `<div class="themes">${captured.screens.map((png) => `<img src="${dataUrl(png)}" alt="" style="width:${tile}px;height:${Math.round(tile / aspect)}px">`).join('')}</div>`
    : `<img src="${dataUrl(captured.png)}" alt="">`
  const html = `<!doctype html><meta charset="utf-8"><style>${STYLE}</style>
    <div class="canvas${size.mobile ? '' : ' wide'}" style="width:${size.width}px;height:${size.height}px">
      <div class="caption" style="height:${size.band}px;font-size:${size.font}px"><p>${scene.caption}</p></div>
      <div class="shot" style="left:${size.shot.x}px;top:${size.band}px;width:${size.shot.width}px;height:${shotHeight}px">${inner}</div>
    </div>`
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 })
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const png = await page.screenshot()
  await page.close()
  return png
}

/** Play's feature graphic, 1024×500: the Slaughter mid-slice beside the name and the line. */
async function featureGraphic() {
  const page = await open(SIZES.phone, { game: { start: START, moves: PRESS_MOVES }, virtual: true })
  await page.goto(`${SITE}/play/`)
  await settle(page, true)
  await act(page, [{ click: 'e3' }, { click: 'e5' }, { advance: 650 }])
  const board = await page.locator('.board').screenshot()
  await page.context().close()
  const html = `<!doctype html><meta charset="utf-8"><style>${STYLE}
    .card { display: grid; grid-template-columns: auto 1fr; gap: 44px; align-items: center; width: 1024px; height: 500px;
      padding: 40px 56px 40px 40px; box-sizing: border-box;
      background: radial-gradient(circle at 20% 50%, rgb(215 38 63 / 0.2), transparent 55%),
        radial-gradient(circle at 92% 10%, rgb(208 171 82 / 0.13), transparent 40%), #0b0b0d; color: #ece7de; }
    .card > img { width: 420px; height: 420px; border-radius: 8px; box-shadow: 0 0 0 2px #2b2b34, 0 18px 50px rgb(0 0 0 / 0.6); }
    .brand { display: flex; align-items: center; gap: 12px; color: #d0ab52; font: 700 30px/1 'Cormorant Garamond', Georgia, serif;
      letter-spacing: 0.12em; text-transform: uppercase; }
    .brand svg { width: 34px; height: 34px; color: #d7263f; }
    h1 { margin: 24px 0 18px; font: 700 80px/0.98 'Cormorant Garamond', Georgia, serif; }
    p { margin: 0; color: #c9c2b6; font: 500 25px/1.35 'Segoe UI', system-ui, sans-serif; }
    </style>
    <div class="card"><img src="${dataUrl(board)}" alt="">
      <div><div class="brand">${CROWN} Mean Chess</div><h1>Kings <em>kill</em> kings.</h1>
      <p>Chess with a deadlier king. Learn it in 16 lessons, then play the computer, a friend, or a friend online.</p></div>
    </div>`
  const card = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 })
  await card.setContent(html)
  await card.evaluate(() => document.fonts.ready.then(() => true))
  writeFileSync(join(OUT, 'feature-graphic.png'), await card.screenshot())
  await card.close()
  console.log('saved', join(OUT, 'feature-graphic.png'))
}

try {
  await Promise.all([waitFor(`http://localhost:${SERVER_PORT}/v1/health`), waitFor(`${SITE}/play/`)])
  for (const [name, size] of Object.entries(SIZES)) {
    if (!wanted(name)) continue
    const folder = join(OUT, 'screenshots', name)
    if (!only) rmSync(folder, { recursive: true, force: true })
    mkdirSync(folder, { recursive: true })
    for (const [index, scene] of SCENES.entries()) {
      if (only && !only.includes(scene.name)) continue
      const file = join(folder, `${String(index + 1)}-${scene.name}.png`)
      writeFileSync(file, await compose(size, scene, await capture(size, scene)))
      console.log('saved', file)
    }
  }
  if (wanted('feature')) await featureGraphic()
} finally {
  await browser.close()
  stop(site)
  stop(server)
  await sleep(500)
  try {
    rmSync(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  } catch {
    // The game server's storage sits in the temp folder anyway.
  }
}
