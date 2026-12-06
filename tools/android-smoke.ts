/**
 * The Android app's smoke test (docs/MOBILE-BLUEPRINT.md §6, A0): installs the debug APK in a running
 * emulator, drives the app's WebView over the Chrome DevTools protocol, and saves screenshots.
 *
 *   node tools/android-smoke.ts <app-debug.apk> [out-dir]
 *
 * It answers the spike's questions: do page links work, does the computer's worker start, does saved
 * data survive a restart and an update, does the game work offline, and are there console errors.
 * Needs `adb` on the PATH (or ADB=...) and one emulator or device. Exits non-zero on any failure.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PACKAGE = 'com.siddheshthapa.meanchess'
const ADB = process.env.ADB ?? 'adb'
const PORT = 9222
const [apk, out = 'android-smoke'] = process.argv.slice(2)
if (apk === undefined) {
  console.error('usage: node tools/android-smoke.ts <app-debug.apk> [out-dir]')
  process.exit(2)
}
mkdirSync(out, { recursive: true })

const adb = (...args: string[]): string => execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/**
 * Whether the device reaches the internet again (the emulator doesn't answer pings, so ask Android).
 * A network appears seconds before Android has checked that it works ("validated").
 */
const networkUp = (): boolean => {
  const state = adb('shell', 'dumpsys', 'connectivity')
  const id = /Active default network: (\d+)/.exec(state)?.[1]
  if (id === undefined) return false
  // That network's own entry, not the history of earlier ones further down.
  return state.split('\n').some((line) => line.includes(`network{${id}}`) && /Capabilities: [^\]]*\bVALIDATED\b/.test(line))
}

async function waitFor<T>(what: string, probe: () => Promise<T | null> | T | null, timeoutMs = 45_000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let last = ''
  for (;;) {
    try {
      const value = await probe()
      if (value !== null) return value
    } catch (error) {
      last = error instanceof Error ? error.message : JSON.stringify(error)
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}${last ? ` (${last})` : ''}`)
    await sleep(400)
  }
}

interface Pending {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
}

/** A minimal Chrome DevTools protocol client over Node's built-in WebSocket. */
class Cdp {
  readonly problems: string[] = []
  private readonly socket: WebSocket
  private readonly pending = new Map<number, Pending>()
  private nextId = 1

  constructor(socket: WebSocket) {
    this.socket = socket
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number
        result?: unknown
        error?: { message: string }
        method?: string
        params?: Record<string, unknown>
      }
      if (message.id !== undefined) {
        const waiting = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) waiting?.reject(new Error(message.error.message))
        else waiting?.resolve(message.result)
        return
      }
      this.note(message.method, message.params ?? {})
    })
  }

  static async connect(url: string): Promise<Cdp> {
    const socket = new WebSocket(url)
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true })
      socket.addEventListener('error', () => reject(new Error(`cannot connect to ${url}`)), { once: true })
    })
    return new Cdp(socket)
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = this.nextId++
    this.socket.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${method} timed out`))
      }, 20_000)
    })
  }

  /** Evaluates an expression in the page and returns its JSON value. */
  async evaluate<T>(expression: string): Promise<T> {
    const reply = (await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })) as {
      result: { value?: T }
      exceptionDetails?: { text: string; exception?: { description?: string } }
    }
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text)
    }
    return reply.result.value as T
  }

  close(): void {
    this.socket.close()
  }

  private note(method: string | undefined, params: Record<string, unknown>): void {
    if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert')) {
      const args = (params.args as ConsoleArg[] | undefined) ?? []
      const text = args.map(describeArg).join(' ')
      this.problems.push(`console.${params.type}: ${text}`)
    } else if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails as { text: string; exception?: { description?: string } }
      this.problems.push(`exception: ${details.exception?.description ?? details.text}`)
    } else if (method === 'Log.entryAdded') {
      const entry = params.entry as { level: string; text: string; url?: string }
      if (entry.level === 'error') this.problems.push(`log: ${entry.text} ${entry.url ?? ''}`.trim())
    }
  }
}

interface ConsoleArg {
  readonly value?: unknown
  readonly description?: string
  readonly preview?: { readonly properties?: readonly { readonly name: string; readonly value?: string }[] }
}

/** A console argument as text; objects (such as Capacitor's plugin errors) by their properties. */
function describeArg(arg: ConsoleArg): string {
  const properties = arg.preview?.properties
  if (properties !== undefined && properties.length > 0) {
    return `{ ${properties.map((p) => `${p.name}: ${p.value ?? ''}`).join(', ')} }`
  }
  if (arg.description !== undefined) return arg.description
  return arg.value === undefined ? 'undefined' : JSON.stringify(arg.value)
}

const results: { step: string; ok: boolean; detail: string }[] = []
const problems: string[] = []
let cdp: Cdp | null = null

async function step(name: string, run: () => Promise<string | undefined>): Promise<void> {
  const started = Date.now()
  try {
    const detail = (await run()) ?? ''
    results.push({ step: name, ok: true, detail })
    console.log(`ok   ${name} (${String(Date.now() - started)} ms) ${detail}`)
  } catch (error) {
    results.push({ step: name, ok: false, detail: String(error) })
    console.log(`FAIL ${name}: ${String(error)}`)
    await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => undefined)
  }
}

function page(): Cdp {
  if (cdp === null) throw new Error('the app is not running')
  return cdp
}

function shot(name: string): Promise<void> {
  const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 })
  writeFileSync(join(out, `${name}.png`), png)
  return Promise.resolve()
}

/**
 * Starts the app and returns its WebView's debugging socket. Right after an update Android may start
 * the app in the background (a process, but no page and no WebView), and a start sent while the
 * system is still busy installing can be lost; then the start is sent again.
 */
async function startApp(): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`)
    const pid = await waitFor('the app process', () => adb('shell', 'pidof', PACKAGE).trim() || null)
    const socketName = `webview_devtools_remote_${pid}`
    try {
      await waitFor('the WebView debugging socket', () => (adb('shell', 'cat', '/proc/net/unix').includes(socketName) ? true : null), 15_000)
      return socketName
    } catch (error) {
      if (attempt === 3) throw error
    }
  }
}

/** Starts the app (or brings it up again) and attaches to its WebView. */
async function launch(): Promise<void> {
  if (cdp !== null) {
    problems.push(...cdp.problems)
    cdp.close()
    cdp = null
  }
  const socketName = await startApp()
  adb('forward', `tcp:${String(PORT)}`, `localabstract:${socketName}`)
  const target = await waitFor('the app page', async () => {
    const response = await fetch(`http://127.0.0.1:${String(PORT)}/json`)
    const targets = (await response.json()) as { type: string; url: string; webSocketDebuggerUrl: string }[]
    return targets.find((t) => t.type === 'page' && t.url.startsWith('https://localhost')) ?? null
  })
  const client = await Cdp.connect(target.webSocketDebuggerUrl)
  await client.send('Runtime.enable')
  await client.send('Log.enable')
  cdp = client
  await waitFor('the page to load', async () => ((await client.evaluate<string>('document.readyState')) === 'complete' ? true : null))
}

const pathOf = () => page().evaluate<string>('location.pathname')
/** Presses Android's back button once the page listens for it (src/platform/index.ts marks that). */
async function pressBack(): Promise<void> {
  await waitFor('the page to listen for back', async () =>
    (await page().evaluate<boolean>(`document.documentElement.dataset.back === 'ready'`)) ? true : null,
  )
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
}
const dialogOpen = () => page().evaluate<boolean>(`document.querySelector('[role="dialog"]') !== null`)

/** Loads a page and waits until the new document (not the one being left) is ready. */
async function navigate(url: string, path: string): Promise<string> {
  await page().evaluate(`window.__smokeLeaving = true; location.assign(${JSON.stringify(url)})`)
  await waitFor(`the page ${path}`, async () =>
    (await page().evaluate<boolean>(
      `window.__smokeLeaving !== true && location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`,
    ))
      ? true
      : null,
  )
  await sleep(500)
  return path
}


/** Clicks a link and waits until the page it leads to has loaded. */
async function follow(selector: string, text: string, path: string): Promise<string> {
  await page().evaluate('window.__smokeLeaving = true')
  await click(selector, text)
  await waitFor(`the page ${path}`, async () =>
    (await page().evaluate<boolean>(
      `window.__smokeLeaving !== true && location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`,
    ))
      ? true
      : null,
  )
  await sleep(500)
  return path
}

/** Taps Play on the welcome page and returns what its dialog offers (D-61): "Play online / …". */
async function choosePlay(): Promise<string> {
  await click('button.welcome-card', 'Play')
  return waitFor('the Play choices', () =>
    page().evaluate<string | null>(`(() => {
      const dialog = [...document.querySelectorAll('[role="dialog"]')].find((d) => d.querySelector('h2')?.textContent === 'Play')
      return dialog ? [...dialog.querySelectorAll('.choice-button__title')].map((e) => e.textContent).join(' / ') : null
    })()`),
  )
}

/** Clicks the first element matching the selector whose text includes `text`. */
async function click(selector: string, text = ''): Promise<void> {
  const clicked = await page().evaluate<boolean>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}))
    if (!el) return false
    el.click()
    return true
  })()`)
  if (!clicked) throw new Error(`nothing to click: ${selector} "${text}"`)
}

const squareLabels = () =>
  page().evaluate<string[]>(`[...document.querySelectorAll('.board__squares [aria-label]')].map((e) => e.getAttribute('aria-label'))`)

async function move(from: string, to: string): Promise<void> {
  for (const square of [from, to]) {
    await waitFor(`square ${square}`, async () => {
      const ok = await page().evaluate<boolean>(`(() => {
        const el = [...document.querySelectorAll('.board__squares [aria-label]')].find((e) => e.getAttribute('aria-label').startsWith('${square},'))
        if (!el) return false
        el.click()
        return true
      })()`)
      return ok ? true : null
    })
    await sleep(150)
  }
}

/** Starts a game against the computer as White, plays e2-e4 and waits for the computer's reply. */
async function playComputerOpening(): Promise<string> {
  await navigate('/play/index.html?new=computer', '/play/index.html')
  await waitFor('the New game dialog', () => page().evaluate<boolean>(`!!document.querySelector('form') && document.body.textContent.includes('Start game')`).then((v) => v || null))
  await click('label.choice__option', 'White')
  await click('button[type=submit]', 'Start game')
  await sleep(600)
  // The computer may answer within milliseconds, so compare with the board before White's move: any
  // square other than e2 and e4 that changed was the computer's reply.
  const before = await squareLabels()
  const started = Date.now()
  await move('e2', 'e4')
  await waitFor('the computer to reply', async () => {
    const now = await squareLabels()
    return now.some((label, i) => label !== before[i] && !/^e[24],/.test(label)) ? true : null
  }, 60_000)
  return `the computer replied in ${String(Date.now() - started)} ms`
}

const savedKeys = () => page().evaluate<string[]>('Object.keys(localStorage).sort()')

// ---------------------------------------------------------------------------------------------

await step('install', () => {
  try {
    adb('uninstall', PACKAGE)
  } catch {
    // not installed yet
  }
  adb('install', apk)
  return Promise.resolve(/versionName=\S+/.exec(adb('shell', 'dumpsys', 'package', PACKAGE))?.[0])
})

await step('the app icon (App info) and the splash screen', async () => {
  // Android's own App info page shows the launcher icon, the same on every phone (launchers differ).
  adb('shell', 'am', 'start', '-a', 'android.settings.APPLICATION_DETAILS_SETTINGS', '-d', `package:${PACKAGE}`)
  // Settings starts slowly the first time on an emulator.
  await sleep(10_000)
  await shot('00-app-info')
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  await sleep(1_500)
  // The splash lasts only until the page can draw: a burst of pictures from the moment of the start.
  adb('shell', 'am', 'start', '-n', `${PACKAGE}/.MainActivity`)
  for (let frame = 1; frame <= 5; frame++) await shot(`00-splash-${String(frame)}`)
  return 'screenshots 00-app-info and 00-splash-1 to 5'
})

await step('launch: the welcome page', async () => {
  await launch()
  const title = await waitFor('the welcome heading', () => page().evaluate<string | null>(`document.querySelector('h1')?.textContent ?? null`))
  await sleep(1_000)
  await shot('01-welcome')
  return `${await pathOf()} "${title}"; ${await page().evaluate<string>('navigator.userAgent')}`
})

await step('links: welcome card → Play → the computer', async () => {
  // Play offers its choices as buttons of one size (D-61, D-65); no game yet, so nothing to continue.
  const offered = await choosePlay()
  if (offered !== 'Play online / Play the computer / Play a friend here') throw new Error(`offered: ${offered}`)
  await sleep(500)
  await shot('01b-play-choices')
  await follow('[role="dialog"] a', 'Play the computer', '/play/index.html')
  await shot('02-play-new-game-dialog')
  return `${offered}; ${await pathOf()}`
})

await step('computer opponent (worker)', async () => {
  const detail = await playComputerOpening()
  await shot('03-computer-replied')
  const worker = await page().evaluate<string>(`typeof Worker`)
  return `${detail}; Worker is ${worker}`
})

// The game screen (D-59): one screen, bars above and below the board, ‹ ›, the Options sheet, and
// the back button asking before it resigns.
await step('game screen: fits the phone, nothing scrolls', async () => {
  const layout = await page().evaluate<{ scroll: number; height: number; board: number; width: number; toolbar: number; bars: number }>(`(() => {
    const box = (selector) => document.querySelector(selector)?.getBoundingClientRect()
    return {
      scroll: document.documentElement.scrollHeight,
      height: innerHeight,
      board: box('.board')?.width ?? 0,
      width: innerWidth,
      toolbar: box('.play__toolbar')?.bottom ?? 0,
      bars: document.querySelectorAll('.player-bar').length,
    }
  })()`)
  await shot('03a-game-screen')
  if (layout.scroll > layout.height + 1) throw new Error(`the page scrolls: ${JSON.stringify(layout)}`)
  if (layout.toolbar > layout.height + 1) throw new Error(`the toolbar is off the screen: ${JSON.stringify(layout)}`)
  if (layout.bars !== 2 || layout.board < layout.width * 0.85) throw new Error(`layout: ${JSON.stringify(layout)}`)
  return `board ${String(Math.round(layout.board))} of ${String(layout.width)} px wide; page ${String(layout.scroll)} of ${String(layout.height)} px high`
})

await step('game screen: Options, Resign, Hint, Undo, ‹ › under the board', async () => {
  const labels = await page().evaluate<string[]>(
    `[...document.querySelectorAll('.play__toolbar button')].map((b) => b.getAttribute('aria-label') ?? b.textContent.trim())`,
  )
  const expected = ['Options', 'Resign', 'Hint', 'Undo', 'Previous move', 'Next move']
  if (labels.join() !== expected.join()) throw new Error(`the bar holds ${labels.join(', ')}`)
  return labels.join(', ')
})

await step('game screen: ‹ shows the position before, › returns', async () => {
  await click('button[aria-label="Previous move"]')
  // No move count on a phone (D-60): the gold › says the board is behind; screen readers hear where.
  const line = await waitFor('the gold ›', () =>
    page().evaluate<string | null>(
      `document.querySelector('.toolbar-button--behind') ? [...document.querySelectorAll('[aria-live]')].map((e) => e.textContent).find((t) => t.startsWith('Looking back')) ?? null : null`,
    ),
  )
  // The CI emulator draws slowly (software graphics): give the screen time to catch up.
  await sleep(1_500)
  await shot('03b-looking-back')
  await click('button[aria-label="Next move"]')
  await waitFor('the game again', async () => ((await page().evaluate<boolean>(`!document.querySelector('.toolbar-button--behind')`)) ? true : null))
  return line
})

await step('game screen: Hint marks a move, and the computer says something', async () => {
  await click('.play__toolbar button', 'Hint')
  const marked = await waitFor('the hint', async () => {
    const count = await page().evaluate<number>(`document.querySelectorAll('.square--suggested').length`)
    return count === 2 ? count : null
  }, 30_000)
  await sleep(1_000)
  // A thought bubble above the computer's bar, clear of its name and taken pieces (D-61).
  const bubble = await page().evaluate<{ said: string; bottom: number; barTop: number; top: number }>(`(() => {
    const speech = document.querySelector('.player-bar__speech')
    const box = speech?.getBoundingClientRect()
    return { said: speech?.textContent ?? '', bottom: box?.bottom ?? 0, top: box?.top ?? 0, barTop: speech?.closest('.player-bar')?.getBoundingClientRect().top ?? 0 }
  })()`)
  await shot('03e-hint')
  if (!bubble.said || bubble.bottom > bubble.barTop || bubble.top < 0) throw new Error(`the bubble: ${JSON.stringify(bubble)}`)
  return `${String(marked)} squares marked; the computer said "${bubble.said}" ${String(Math.round(bubble.barTop - bubble.bottom))} px above its bar`
})

await step('game screen: the Options sheet, closed by back', async () => {
  await click('button.play__options')
  await waitFor('the sheet', async () => ((await page().evaluate<boolean>(`document.querySelector('[role="dialog"]')?.getAttribute('aria-label') === 'Options'`)) ? true : null))
  await sleep(2_000)
  // On screen, fully drawn, and holding the buttons and the moves.
  const sheet = await page().evaluate<{ top: number; height: number; screen: number; opacity: string; transform: string; buttons: number }>(`(() => {
    const sheet = document.querySelector('[role="dialog"]')
    const box = sheet.getBoundingClientRect()
    const style = getComputedStyle(sheet)
    return { top: box.top, height: box.height, screen: innerHeight, opacity: style.opacity, transform: style.transform, buttons: sheet.querySelectorAll('.controls button').length }
  })()`)
  await shot('03c-options-sheet')
  // New game, Flip board, Draw, Scenarios, Rules: Undo and Resign are in the bar (D-60).
  if (sheet.opacity !== '1' || sheet.top < 0 || sheet.top > sheet.screen - 200 || sheet.buttons !== 5) {
    throw new Error(`the sheet is not on screen: ${JSON.stringify(sheet)}`)
  }
  await pressBack()
  await waitFor('the sheet to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  const path = await pathOf()
  if (path !== '/play/index.html') throw new Error(`left the page instead: ${path}`)
  return `opened (top ${String(Math.round(sheet.top))} of ${String(sheet.screen)} px, ${String(Math.round(sheet.height))} px high), then closed by back`
})

await step('game screen: back during a game asks before resigning', async () => {
  await pressBack()
  const title = await waitFor('the resign question', () => page().evaluate<string | null>(`document.querySelector('[role="dialog"] h2')?.textContent ?? null`), 10_000)
  if (!title.includes('Resign')) throw new Error(`asked: ${title}`)
  await sleep(400)
  await shot('03d-back-asks-to-resign')
  // Back again keeps playing: the question closes and the game goes on.
  await pressBack()
  await waitFor('the question to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  const over = await page().evaluate<boolean>(`document.querySelectorAll('.end-badge').length > 0`)
  if (over) throw new Error('the game ended')
  return `"${title}", then back to the game`
})

await step('game screen: ← goes home, which asks Welcome back', async () => {
  // The phone header has no site menu (D-60): ← leads home, and the menu links run from there.
  await follow('header a[aria-label="Home"]', '', '/')
  const asked = await waitFor('the Welcome back question', () =>
    page().evaluate<string | null>(`document.querySelector('[role="dialog"] h2')?.textContent ?? null`),
  )
  if (asked !== 'Welcome back') throw new Error(`asked: ${asked}`)
  // Back closes the question and stays on the welcome page.
  await pressBack()
  await waitFor('the question to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  // Play now offers the unfinished game too, last (D-61); back closes that as well.
  const offered = await choosePlay()
  if (offered !== 'Play online / Play the computer / Play a friend here / Continue your game') {
    throw new Error(`offered: ${offered}`)
  }
  await sleep(500)
  await shot('03f-play-choices')
  await pressBack()
  await waitFor('the choices to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  return `home; "${asked}", closed by back on ${await pathOf()}; Play offers ${offered}`
})

await step('a friend on this device: only the time, then every piece turns to face each player (D-67)', async () => {
  await choosePlay()
  await follow('[role="dialog"] a', 'Play a friend here', '/play/index.html')
  await waitFor('the Play a friend dialog', async () => ((await page().evaluate<boolean>(`document.body.textContent.includes('Custom time')`)) ? true : null))
  // Only the time is asked: no opponent, no seating.
  const offered = await page().evaluate<string>(`[...document.querySelectorAll('[role="dialog"] .time-choice')].map((b) => b.textContent).join(', ')`)
  const radios = await page().evaluate<number>(`document.querySelectorAll('[role="dialog"] input[type=radio]').length`)
  if (radios !== 0) throw new Error(`Play a friend asks ${String(radios)} more questions`)
  await sleep(500)
  await shot('03g-friend-time')
  await click('[role="dialog"] .time-choice', '10 + 5')
  await click('button[type=submit]', 'Start game')
  await waitFor('the dialog to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  const clocks = () => page().evaluate<string>(`[...document.querySelectorAll('[role="timer"]')].map((t) => t.textContent).join(' / ')`)
  const facing = () =>
    page().evaluate<{ top: boolean; rotate: string; corner: string }>(`({
      top: document.querySelector('.board')?.classList.contains('board--facing-top') ?? false,
      rotate: getComputedStyle(document.querySelector('.board__piece .board__art')).rotate,
      corner: document.querySelector('.board__squares button')?.getAttribute('data-square') ?? '',
    })`)
  const started = await clocks()
  if (started !== '10:00 / 10:00') throw new Error(`the clocks start at ${started}`)
  await move('e2', 'e4')
  await sleep(1_500)
  // The board stays where it is; the pieces have turned round for Black, across the table.
  const forBlack = await facing()
  await shot('03h-friend-black-to-move')
  if (!forBlack.top || forBlack.rotate !== '180deg' || forBlack.corner !== 'a8') {
    throw new Error(`Black to move: ${JSON.stringify(forBlack)}`)
  }
  await move('e7', 'e5')
  await sleep(1_500)
  const forWhite = await facing()
  if (forWhite.top || !['none', '0deg'].includes(forWhite.rotate) || forWhite.corner !== 'a8') {
    throw new Error(`White to move: ${JSON.stringify(forWhite)}`)
  }
  // From the second move on, the clock of the side to move runs.
  await move('g1', 'f3')
  const before = await clocks()
  await sleep(1_500)
  const after = await clocks()
  await shot('03i-friend-clocks')
  if (before === after) throw new Error(`the clocks stand still: ${after}`)
  // The steps after this one expect a game against the computer, and the welcome page.
  await playComputerOpening()
  await follow('header a[aria-label="Home"]', '', '/')
  if (await dialogOpen()) {
    await pressBack()
    await waitFor('the dialog to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  }
  return `offered ${offered}; ${started}; pieces turned for Black (${forBlack.rotate}) and back; board still at ${forWhite.corner}; clocks ${before} → ${after}`
})

for (const [label, path, name] of [
  ['Tutorial', '/tutorial/index.html', '04-tutorial'],
  ['Rules', '/rules/index.html', '05-rules'],
] as const) {
  await step(`links: top bar → ${label}`, async () => {
    await follow('.topbar a', label, path)
    await shot(name)
    return path
  })
}

await step('links: footer → privacy', async () => {
  await follow('footer a', 'Privacy', '/privacy/index.html')
  await shot('06-privacy')
  return pathOf()
})

await step('links: footer → support', async () => {
  await follow('footer a', 'Support', '/support/index.html')
  await shot('06a-support')
  return pathOf()
})

await step('online page renders', async () => {
  await navigate('/online/index.html', '/online/index.html')
  const heading = await page().evaluate<string | null>(`document.querySelector('h1')?.textContent ?? null`)
  // The one who invites chooses each player's time, with the same buttons as on one device (D-67).
  const times = await page().evaluate<number>(`document.querySelectorAll('.online__create .time-choice').length`)
  await shot('07-online')
  if (heading === 'Play a friend online' && times !== 13) throw new Error(`${String(times)} time buttons, not 13`)
  return `"${heading}"; ${String(times)} time buttons`
})

let keysBefore: string[] = []
await step('storage survives closing the app', async () => {
  keysBefore = await savedKeys()
  if (!keysBefore.some((k) => k.startsWith('mean-chess:'))) throw new Error(`no saved game: ${keysBefore.join(', ')}`)
  adb('shell', 'am', 'force-stop', PACKAGE)
  await sleep(1_000)
  await launch()
  const after = await savedKeys()
  if (after.join() !== keysBefore.join()) throw new Error(`before ${keysBefore.join()} after ${after.join()}`)
  // The game was left unfinished: the welcome page offers to continue it or start a new one (D-60).
  const asked = await waitFor('the Welcome back question', () =>
    page().evaluate<string | null>(
      `[...document.querySelectorAll('[role="dialog"] a')].map((a) => a.textContent).join(' / ') || null`,
    ),
  )
  // A freshly launched app on the software-drawn emulator paints late: wait before the picture.
  await sleep(3_000)
  await shot('08a-welcome-back')
  if (asked !== 'New game / Continue game') throw new Error(`asked: ${asked}`)
  await navigate('/play/index.html', '/play/index.html')
  const e4 = await page().evaluate<string>(`[...document.querySelectorAll('.board__squares [aria-label]')].map((e) => e.getAttribute('aria-label')).find((l) => l.startsWith('e4,')) ?? ''`)
  if (!/white/i.test(e4)) throw new Error(`the saved game is gone: e4 is "${e4}"`)
  await shot('08-reopened')
  return `${after.join(', ')}; ${e4}`
})

await step('storage survives an update', async () => {
  adb('install', '-r', apk)
  await launch()
  const after = await savedKeys()
  if (after.join() !== keysBefore.join()) throw new Error(`before ${keysBefore.join()} after ${after.join()}`)
  return after.join(', ')
})

await step('offline: airplane mode', async () => {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable')
  try {
    adb('shell', 'am', 'force-stop', PACKAGE)
    await sleep(1_000)
    await launch()
    const detail = await playComputerOpening()
    await shot('09-offline')
    return detail
  } finally {
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable')
    // Later steps talk to Google (ads, consent): wait for the network to come back.
    await waitFor('the network', () => (networkUp() ? true : null), 30_000).catch(() => undefined)
    await sleep(2_000)
  }
})

const WELCOME = ['/', '/index.html']
const APPEARANCE_KEY = 'mean-chess:appearance:v1'

/** Waits until the page shows one of these paths (history navigation may restore a page from cache). */
function waitForPath(paths: readonly string[]): Promise<string> {
  return waitFor(
    `one of ${paths.join(', ')}`,
    async () => {
      const [path, ready] = await page().evaluate<[string, string]>('[location.pathname, document.readyState]')
      return paths.includes(path) && ready === 'complete' ? path : null
    },
    15_000,
  )
}

/** Whether the app's window has the focus (and not the launcher or another app). */
function appInFront(): boolean {
  const focus = /mCurrentFocus=.*/.exec(adb('shell', 'dumpsys', 'window'))?.[0] ?? ''
  return focus.includes(PACKAGE)
}

await step('app shell: edge to edge, safe areas', async () => {
  await navigate('/play/index.html', '/play/index.html')
  const shell = await page().evaluate<{ platform?: string; viewport: string; topbarTop: string; bodyBottom: string }>(`({
    platform: document.documentElement.dataset.platform,
    viewport: document.querySelector('meta[name=viewport]')?.content ?? '',
    topbarTop: getComputedStyle(document.querySelector('.topbar')).paddingTop,
    bodyBottom: getComputedStyle(document.body).paddingBottom,
  })`)
  if (shell.platform !== 'app') throw new Error(`the page is not marked as the app's: ${JSON.stringify(shell)}`)
  if (!shell.viewport.includes('viewport-fit=cover')) throw new Error(`viewport: ${shell.viewport}`)
  return `top bar padding ${shell.topbarTop}, body bottom padding ${shell.bodyBottom}`
})

await step('settings: sound and vibration switches', async () => {
  // The game screen's short header (D-60): ← home, the name, settings.
  await click('header button[aria-label="Settings"]')
  await waitFor('the Themes dialog', async () => ((await dialogOpen()) ? true : null), 10_000)
  const text = await page().evaluate<string>(`document.querySelector('[role="dialog"]').textContent`)
  await sleep(400)
  await shot('10-settings-dialog')
  for (const label of ['Sound effects', 'Vibrate on moves', 'The computer talks']) if (!text.includes(label)) throw new Error(`no "${label}" switch`)
  // About (docs/MOBILE-BLUEPRINT.md §5.7): the version with Android's build number, and the three links.
  const version = /Version \d+\.\d+\.\d+ \(build \d+\)/.exec(text)?.[0]
  if (!version) throw new Error('no version with a build number in About')
  for (const label of ['Privacy policy', 'Help and support', 'Open-source licences']) if (!text.includes(label)) throw new Error(`no "${label}" link in About`)
  return `all three switches shown; About: ${version}`
})

await step('back button: closes the dialog first', async () => {
  await pressBack()
  await waitFor('the dialog to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  const path = await pathOf()
  if (path !== '/play/index.html') throw new Error(`left the page instead: ${path}`)
  return path
})

const savedAppearance = await page().evaluate<string | null>(`localStorage.getItem('${APPEARANCE_KEY}')`).catch(() => null)
const THEME_SHOTS = [
  ['mean', '11'],
  ['sugar', '12'],
  ['arcade', '13'],
  ['picnic', '14'],
  // The five Toybox colours (D-63).
  ['toybox', '14a'],
  ['toybox-sky', '14b'],
  ['toybox-mint', '14c'],
  ['toybox-mango', '14d'],
  ['toybox-lavender', '14e'],
] as const
for (const [theme, n] of THEME_SHOTS) {
  await step(`theme behind the system bars: ${theme}`, async () => {
    await page().evaluate(`localStorage.setItem('${APPEARANCE_KEY}', JSON.stringify({ theme: '${theme}', animations: true, sound: true, vibration: true }))`)
    await navigate('/play/index.html', '/play/index.html')
    const applied = await page().evaluate<string>(`document.documentElement.dataset.theme ?? ''`)
    if (applied !== theme) throw new Error(`the page shows ${applied}`)
    await sleep(600)
    await shot(`${n}-theme-${theme}`)
    return applied
  })
}
await page()
  .evaluate(
    savedAppearance === null
      ? `localStorage.removeItem('${APPEARANCE_KEY}')`
      : `localStorage.setItem('${APPEARANCE_KEY}', ${JSON.stringify(savedAppearance)})`,
  )
  .catch(() => undefined)

await step('external links open outside the app', async () => {
  await navigate('/privacy/index.html', '/privacy/index.html')
  await click('a[href^="https://www.cloudflare.com"]')
  await sleep(2_500)
  const path = await pathOf()
  const origin = await page().evaluate<string>('location.origin')
  const inFront = appInFront()
  // Bring the app back whether or not a browser opened.
  adb('shell', 'am', 'start', '-n', `${PACKAGE}/.MainActivity`)
  await sleep(1_000)
  if (origin !== 'https://localhost' || path !== '/privacy/index.html') throw new Error(`the app itself went to ${origin}${path}`)
  return inFront ? 'the app kept its page (no browser in this emulator)' : 'opened in another app; the app kept its page'
})

/** The activity on top: the app's, or Google's ad activity while a full-screen ad shows. */
function resumedActivity(): string {
  return /(?:topResumedActivity|mResumedActivity|ResumedActivity)[:=].*/.exec(adb('shell', 'dumpsys', 'activity', 'activities'))?.[0] ?? ''
}

/** Recent log lines from the Google Mobile Ads SDK and the plugin, for a failure's details. */
function adLog(): string {
  return adb('logcat', '-d', '-t', '4000')
    .split('\n')
    .filter((line) => /\bAds\b|AdMob|Interstitial|UserMessagingPlatform/i.test(line))
    .slice(-25)
    .join('\n')
}

const bannerSpace = () =>
  page().evaluate<string>(`getComputedStyle(document.documentElement).getPropertyValue('--ad-banner').trim()`)

/**
 * Whether Google's banner view is in the app's window. The banner is a native view over the page, so
 * the page itself can't tell (its --ad-banner space only says what it made room for).
 */
const nativeBanner = () => adb('shell', 'dumpsys', 'activity', 'top').includes('com.google.android.gms.ads.AdView')

await step('ads: a test banner at the bottom of the welcome page', async () => {
  await navigate('/', '/')
  const space = await waitFor(
    'the banner to load',
    async () => {
      const value = await bannerSpace()
      return Number.parseFloat(value) > 0 ? value : null
    },
    40_000,
  )
  await sleep(1_500)
  await shot('15-welcome-banner')
  // Proves the native check below can see a banner at all.
  if (!nativeBanner()) throw new Error('the page made room for a banner, but no banner view is in the window')
  const padding = await page().evaluate<string>('getComputedStyle(document.body).paddingBottom')
  return `banner ${space} high; the page keeps ${padding} free at the bottom`
})

await step('ads: no banner while a game is on screen', async () => {
  await navigate('/play/index.html', '/play/index.html')
  await sleep(2_500)
  await shot('16-play-no-banner')
  const space = await bannerSpace()
  if (Number.parseFloat(space) > 0) throw new Error(`the play page made room for a banner: ${space}`)
  if (nativeBanner()) throw new Error('a banner view is still in the window over the game')
  return 'no banner view and no banner space on the play page'
})

await step('ads: a banner arriving late over a game is taken away', async () => {
  // What a page left mid-request does: its banner shows up after the next page has opened.
  await page().evaluate(`window.Capacitor.nativePromise('AdMob', 'showBanner', {
    adId: 'ca-app-pub-3940256099942544/9214589741', adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER',
    margin: 0, isTesting: true }).catch(() => undefined)`)
  const appeared = await waitFor('the late banner view', () => (nativeBanner() ? true : null), 5_000).catch(() => false)
  const started = Date.now()
  await waitFor('the late banner to be taken away', () => (nativeBanner() ? null : true), 30_000)
  await shot('16b-late-banner-removed')
  const space = await bannerSpace()
  if (Number.parseFloat(space) > 0) throw new Error(`the play page made room for the late banner: ${space}`)
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  return appeared ? `the banner view appeared and was gone ${seconds} s later` : 'no banner view appeared'
})

await step('ads: a full-screen ad only when the next game starts', async () => {
  // Two finished games so far: the one about to end is the 3rd.
  await page().evaluate(`localStorage.setItem('mean-chess:ads:v1', JSON.stringify({ finishedSinceAd: 2, lastAdAt: null }))`)
  await click('button', 'Resign')
  await click('[role="dialog"] button', 'Resign')
  await waitFor('the result box', async () => ((await page().evaluate<boolean>(`[...document.querySelectorAll('[role="dialog"] button')].some((b) => b.textContent.includes('Play again'))`)) ? true : null), 20_000)
  // The ad loads now, behind the result box, and must not cover it.
  await sleep(4_000)
  await shot('17-result-no-ad')
  if (resumedActivity().includes('AdActivity')) throw new Error(`an ad covered the result: ${resumedActivity()}`)
  await click('[role="dialog"] button', 'Play again')
  const ad = await waitFor('the full-screen ad', () => (resumedActivity().includes('AdActivity') ? resumedActivity() : null), 15_000).catch(
    async (error: unknown) => {
      // Google sometimes has no test ad to give ("No fill"). Then the new game must simply start.
      if (!page().problems.some((p) => p.includes('No fill'))) throw new Error(`${String(error)}\n${adLog()}`, { cause: error })
      const fresh = await page().evaluate<boolean>(`!document.querySelector('[role="dialog"]') && document.body.textContent.includes('No moves yet')`)
      if (!fresh) throw new Error('no ad to show, and the new game did not start either', { cause: error })
      return null
    },
  )
  if (ad === null) {
    await shot('18-no-fill-new-game')
    return 'Google had no test ad to show (No fill); the new game started without one'
  }
  await sleep(2_000)
  await shot('18-interstitial')
  const counter = await page().evaluate<string>(`localStorage.getItem('mean-chess:ads:v1') ?? ''`)
  // Leave the ad and restart the app for the next steps.
  adb('shell', 'am', 'force-stop', PACKAGE)
  await sleep(1_000)
  await launch()
  return `${ad}; counter ${counter}`
})

await step('back button: back a page, then out of the app from the welcome page', async () => {
  adb('shell', 'am', 'force-stop', PACKAGE)
  await sleep(1_000)
  await launch()
  await waitForPath(WELCOME)
  await choosePlay()
  await follow('[role="dialog"] a', 'Play the computer', '/play/index.html')
  // A first visit opens the New game dialog; back closes it before leaving the page.
  if (await dialogOpen()) {
    await pressBack()
    await waitFor('the dialog to close', async () => ((await dialogOpen()) ? null : true), 10_000)
  }
  await pressBack()
  const welcome = await waitForPath(WELCOME)
  await pressBack()
  await waitFor('the app to close', () => (appInFront() ? null : true), 10_000)
  return `play → ${welcome} → closed`
})

const last = cdp as Cdp | null
if (last) {
  problems.push(...last.problems)
  last.close()
}
// Debug builds log every failed plugin call. These are conditions the app handles by showing no ad:
// Google having no ad to give ("No fill"); Google's consent server not answering the emulator
// ("Error making request."); and a banner asked for as the app closes ("Activity unavailable": the
// last step leaves the app from the welcome page just after it loads). The banner step proves
// consent and ads work when Google answers.
const EXPECTED = ['No fill', 'Error making request.', 'Activity unavailable']
const expected = problems.filter((p) => EXPECTED.some((e) => p.includes(e)))
const unexpected = problems.filter((p) => !expected.includes(p))
results.push({
  step: 'no console errors',
  ok: unexpected.length === 0,
  detail: [...unexpected, ...expected.map((p) => `expected: ${p}`)].join(' | '),
})
console.log(unexpected.length === 0 ? 'ok   no console errors' : `FAIL console errors:\n  ${unexpected.join('\n  ')}`)
writeFileSync(join(out, 'report.json'), `${JSON.stringify(results, null, 2)}\n`)
try {
  writeFileSync(join(out, 'logcat.txt'), adb('logcat', '-d', '-t', '20000'))
} catch {
  // The device log only helps with debugging.
}
const failed = results.filter((r) => !r.ok).length
console.log(failed === 0 ? '\nAll smoke checks passed.' : `\n${String(failed)} smoke check(s) failed.`)
process.exit(failed === 0 ? 0 : 1)
