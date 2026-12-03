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

const adb = (...args: string[]): string => execFileSync(ADB, args, { encoding: 'utf8' })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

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
      const args = (params.args as { value?: unknown; description?: string }[] | undefined) ?? []
      const text = args.map((a) => (a.description ?? JSON.stringify(a.value)) || '').join(' ')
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

/** Starts the app (or brings it up again) and attaches to its WebView. */
async function launch(): Promise<void> {
  if (cdp !== null) {
    problems.push(...cdp.problems)
    cdp.close()
    cdp = null
  }
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`)
  const pid = await waitFor('the app process', () => adb('shell', 'pidof', PACKAGE).trim() || null)
  const socketName = `webview_devtools_remote_${pid}`
  await waitFor('the WebView debugging socket', () => (adb('shell', 'cat', '/proc/net/unix').includes(socketName) ? true : null))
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

await step('launch: the welcome page', async () => {
  await launch()
  const title = await waitFor('the welcome heading', () => page().evaluate<string | null>(`document.querySelector('h1')?.textContent ?? null`))
  await sleep(1_000)
  await shot('01-welcome')
  return `${await pathOf()} "${title}"; ${await page().evaluate<string>('navigator.userAgent')}`
})

await step('links: welcome card → play', async () => {
  await follow('a.welcome-card', 'Play', '/play/index.html')
  await shot('02-play-new-game-dialog')
  return pathOf()
})

await step('computer opponent (worker)', async () => {
  const detail = await playComputerOpening()
  await shot('03-computer-replied')
  const worker = await page().evaluate<string>(`typeof Worker`)
  return `${detail}; Worker is ${worker}`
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

await step('online page renders', async () => {
  await navigate('/online/index.html', '/online/index.html')
  const heading = await page().evaluate<string | null>(`document.querySelector('h1')?.textContent ?? null`)
  await shot('07-online')
  return `"${heading}"`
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
  }
})

const last = cdp as Cdp | null
if (last) {
  problems.push(...last.problems)
  last.close()
}
results.push({ step: 'no console errors', ok: problems.length === 0, detail: problems.join(' | ') })
console.log(problems.length === 0 ? 'ok   no console errors' : `FAIL console errors:\n  ${problems.join('\n  ')}`)
writeFileSync(join(out, 'report.json'), `${JSON.stringify(results, null, 2)}\n`)
const failed = results.filter((r) => !r.ok).length
console.log(failed === 0 ? '\nAll smoke checks passed.' : `\n${String(failed)} smoke check(s) failed.`)
process.exit(failed === 0 ? 0 : 1)
