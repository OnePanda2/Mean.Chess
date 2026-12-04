import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  backAction,
  barIconsFor,
  canShare,
  chromeMajor,
  EDGE_TO_EDGE_FROM_CHROME,
  pageTookBack,
  setBackHandler,
  share,
  startPlatform,
  styleSystemBars,
  vibrate,
} from '../../src/platform/index.ts'

const LINK = { title: 'Mean Chess', text: "Let's play Mean Chess", url: 'https://meanchess.siddheshthapa.com/online/?g=abc' }

describe('the system bars', () => {
  it('reads the WebView version from the user agent', () => {
    expect(chromeMajor('Mozilla/5.0 (Linux; Android 16; wv) AppleWebKit/537.36 Chrome/133.0.6943.137 Mobile Safari/537.36')).toBe(133)
    expect(chromeMajor('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Safari/604.1')).toBeNull()
  })

  it('uses dark icons only on a light theme drawn behind the bars', () => {
    expect(barIconsFor(true, EDGE_TO_EDGE_FROM_CHROME)).toBe('dark-icons')
    expect(barIconsFor(false, EDGE_TO_EDGE_FROM_CHROME)).toBe('light-icons')
    // Older WebViews keep the bars on the app's dark window, whatever the theme.
    expect(barIconsFor(true, EDGE_TO_EDGE_FROM_CHROME - 1)).toBe('light-icons')
    expect(barIconsFor(true, null)).toBe('light-icons')
  })
})

describe("Android's back button", () => {
  it('closes an open dialog first', () => {
    expect(backAction({ dialogOpen: true, onWelcome: true, canGoBack: true })).toBe('close-dialog')
  })

  it('leaves the app from the welcome page', () => {
    expect(backAction({ dialogOpen: false, onWelcome: true, canGoBack: true })).toBe('exit')
  })

  it('goes back a page, or home when there is no page to go back to', () => {
    expect(backAction({ dialogOpen: false, onWelcome: false, canGoBack: true })).toBe('back')
    expect(backAction({ dialogOpen: false, onWelcome: false, canGoBack: false })).toBe('home')
  })

  it('lets the page answer it first, and only while the page wants to', () => {
    expect(pageTookBack()).toBe(false)
    const handler = vi.fn(() => true)
    setBackHandler(handler)
    expect(pageTookBack()).toBe(true)
    handler.mockReturnValue(false)
    expect(pageTookBack()).toBe(false)
    setBackHandler(null)
    expect(pageTookBack()).toBe(false)
    expect(handler).toHaveBeenCalledTimes(2)
  })
})

describe('on the website', () => {
  function browserShare(implementation: () => Promise<void>) {
    const fake = vi.fn(implementation)
    Object.defineProperty(navigator, 'share', { value: fake, configurable: true })
    return fake
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share')
  })

  it('does nothing native, and never throws', () => {
    expect(() => {
      startPlatform()
      vibrate('heavy')
      styleSystemBars(true)
    }).not.toThrow()
    expect(document.documentElement.dataset.platform).toBeUndefined()
  })

  it("shares with the browser's share sheet when there is one", async () => {
    const fake = browserShare(() => Promise.resolve())
    expect(canShare()).toBe(true)
    await expect(share(LINK)).resolves.toBe(true)
    expect(fake).toHaveBeenCalledWith(LINK)
  })

  it('reports false when the player cancels the share sheet', async () => {
    browserShare(() => Promise.reject(new DOMException('cancelled', 'AbortError')))
    await expect(share(LINK)).resolves.toBe(false)
  })

  it('reports false when the browser cannot share at all', async () => {
    expect('share' in navigator).toBe(false)
    expect(canShare()).toBe(false)
    await expect(share(LINK)).resolves.toBe(false)
  })
})
