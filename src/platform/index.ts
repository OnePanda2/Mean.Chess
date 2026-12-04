/**
 * The phone side of the Android app (docs/MOBILE-BLUEPRINT.md §5.2): vibration, the share sheet, the
 * system bars and the back button.
 *
 * On the website every function here does nothing, or falls back to what the browser offers, and the
 * Capacitor code is never loaded: `IN_APP` is a build-time constant, so the web bundle drops the
 * import. A failure on the native side never reaches the player.
 */
import { IN_APP } from '../app/pages.ts'

export type Vibration = 'light' | 'medium' | 'heavy'

export interface ShareData {
  readonly title: string
  readonly text: string
  readonly url: string
}

type NativeModule = typeof import('./native.ts')

let loaded: Promise<NativeModule> | null = null

function native(): Promise<NativeModule> | null {
  // Written out (not IN_APP) so the website build can see the import is dead and leave it out.
  if (import.meta.env.MODE !== 'app') return null
  loaded ??= import('./native.ts')
  return loaded
}

function run(task: (module: NativeModule) => Promise<unknown>): void {
  void native()
    ?.then(task)
    .catch(() => undefined)
}

/** A short buzz. Only in the app (and only if the player hasn't switched vibration off). */
export function vibrate(strength: Vibration): void {
  run((module) => module.vibrate(strength))
}

/** Whether a Share button makes sense: always in the app, and on the web where the browser can share. */
export function canShare(): boolean {
  return IN_APP || (typeof navigator !== 'undefined' && 'share' in navigator)
}

/** Opens the system share sheet. Resolves false if sharing isn't possible or the player cancelled. */
export async function share(data: ShareData): Promise<boolean> {
  try {
    const module = native()
    if (module) await (await module).share(data)
    else if ('share' in navigator) await navigator.share(data)
    else return false
    return true
  } catch {
    return false
  }
}

/** Chromium's major version from a user agent, or null. */
export function chromeMajor(userAgent: string): number | null {
  const match = /Chrome\/(\d+)/.exec(userAgent)
  return match ? Number(match[1]) : null
}

/**
 * From this WebView version, Capacitor lets the page draw behind the status and navigation bars
 * (viewport-fit=cover). Older WebViews keep the page between the bars, on the window's dark background.
 */
export const EDGE_TO_EDGE_FROM_CHROME = 140

/**
 * The icons in the system bars: dark icons only when a light page shows behind the bars; otherwise
 * light icons (dark themes, and older WebViews, where the bars sit on the app's dark window).
 */
export function barIconsFor(lightPage: boolean, chrome: number | null): 'dark-icons' | 'light-icons' {
  return lightPage && chrome !== null && chrome >= EDGE_TO_EDGE_FROM_CHROME ? 'dark-icons' : 'light-icons'
}

/** Matches the system bars to the theme. */
export function styleSystemBars(lightPage: boolean): void {
  if (!IN_APP) return
  const icons = barIconsFor(lightPage, chromeMajor(navigator.userAgent))
  run((module) => module.setBarIcons(icons))
}

export type BackAction = 'close-dialog' | 'back' | 'home' | 'exit'

/** What Android's back button does: close a dialog, else leave the welcome page, else go back a page. */
export function backAction(state: {
  readonly dialogOpen: boolean
  readonly onWelcome: boolean
  readonly canGoBack: boolean
}): BackAction {
  if (state.dialogOpen) return 'close-dialog'
  if (state.onWelcome) return 'exit'
  return state.canGoBack ? 'back' : 'home'
}

function onBack(canGoBack: boolean): void {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
  const onWelcome = window.location.pathname === '/' || window.location.pathname === '/index.html'
  switch (backAction({ dialogOpen: dialog !== null, onWelcome, canGoBack })) {
    case 'close-dialog':
      // Every dialog closes on Escape (components/Modal.tsx).
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      break
    case 'exit':
      run((module) => module.exit())
      break
    case 'back':
      window.history.back()
      break
    case 'home':
      window.location.assign('/')
      break
  }
}

/** Call once per page, before rendering. Marks the page as the app's and wires the back button. */
export function startPlatform(): void {
  if (!IN_APP) return
  document.documentElement.dataset.platform = 'app'
  run((module) => module.listenForBack(onBack))
}
