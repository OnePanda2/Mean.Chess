/**
 * Anonymous usage counters (docs/MOBILE-BLUEPRINT.md §5.14; P2-34): how many tutorials are started and
 * finished, and how many games of each kind begin. Nothing identifies anyone: no ids, no cookies, nothing
 * stored. One page visit in four takes part, chosen when the page opens; its counts leave together in one
 * request when the page is hidden or closed. The other three visits send nothing at all.
 */
import type { AnalyticsEvent, CounterPlatform } from '../online/index.ts'
import { ONLINE_URL } from './online/api.ts'
import { IN_APP } from './pages.ts'

/** The share of page visits that send their counts (P2-34). */
export const SAMPLE_RATE = 0.25

/** The most counts one request may carry (the server refuses more). */
export const MAX_COUNTS = 20

export interface Counters {
  readonly count: (event: AnalyticsEvent) => void
  /** Sends what has been counted, if anything. Called when the page is hidden or closed. */
  readonly flush: () => void
}

/** The counters for one page visit. `send` gets the request body, and must never throw. */
export function createCounters(options: {
  readonly sampled: boolean
  readonly platform: CounterPlatform
  readonly send: (body: string) => void
}): Counters {
  let pending: AnalyticsEvent[] = []
  return {
    count(event) {
      if (options.sampled && pending.length < MAX_COUNTS) pending.push(event)
    },
    flush() {
      if (pending.length === 0) return
      const body = JSON.stringify({ e: pending, p: options.platform })
      pending = []
      options.send(body)
    },
  }
}

/** The app says which phone system it runs on; the website is always 'web'. */
export function platformFor(inApp: boolean, userAgent: string): CounterPlatform {
  if (!inApp) return 'web'
  return /Android/i.test(userAgent) ? 'app-android' : 'app-ios'
}

/** Fire and forget: `keepalive` lets the request finish after the page has gone. */
function send(body: string): void {
  try {
    // text/plain keeps it a simple request, so the browser sends it without asking the server first.
    void fetch(`${ONLINE_URL}/v1/events`, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(
      () => undefined,
    )
  } catch {
    // Counting must never disturb the game.
  }
}

let visit: Counters | null = null

function counters(): Counters | null {
  if (!ONLINE_URL || typeof window === 'undefined') return null
  if (!visit) {
    const created = createCounters({ sampled: Math.random() < SAMPLE_RATE, platform: platformFor(IN_APP, navigator.userAgent), send })
    visit = created
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') created.flush()
    })
    window.addEventListener('pagehide', () => created.flush())
  }
  return visit
}

/** Counts one event for this page visit (or does nothing, in three visits out of four). */
export function count(event: AnalyticsEvent): void {
  counters()?.count(event)
}
