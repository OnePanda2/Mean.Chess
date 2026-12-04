/**
 * When the app shows ads (docs/MOBILE-BLUEPRINT.md §5.11, founder's decision M7). Pure functions, so
 * the rules are unit tested; src/platform/ads.ts applies them. The website never shows ads.
 *
 * - A banner at the bottom of the welcome page, the rules page and the tutorial's last page. Never
 *   while a game is on screen.
 * - A full-screen ad at most once per 3 finished games and at most once every 3 minutes, only when
 *   the player starts a new game after a finished one. Never during a game, a lesson, the ending or
 *   the result box.
 */

export const GAMES_PER_INTERSTITIAL = 3
export const INTERSTITIAL_GAP_MS = 3 * 60_000

/** Finished games since the last full-screen ad, and when that ad was shown. */
export interface AdCounter {
  readonly finishedSinceAd: number
  readonly lastAdAt: number | null
}

export const NO_ADS_YET: AdCounter = { finishedSinceAd: 0, lastAdAt: null }

/** A finished game is counted when the next game starts, so Undo can still take it back. */
export function afterFinishedGame(counter: AdCounter): AdCounter {
  return { ...counter, finishedSinceAd: counter.finishedSinceAd + 1 }
}

/** Whether starting a new game now should show a full-screen ad. */
export function interstitialDue(counter: AdCounter, now: number): boolean {
  if (counter.finishedSinceAd < GAMES_PER_INTERSTITIAL) return false
  return counter.lastAdAt === null || now - counter.lastAdAt >= INTERSTITIAL_GAP_MS
}

/** The ad was shown: start counting again. */
export function afterInterstitial(now: number): AdCounter {
  return { finishedSinceAd: 0, lastAdAt: now }
}

/** Reads a stored counter; anything unexpected starts from zero. */
export function parseAdCounter(value: unknown): AdCounter {
  if (typeof value !== 'object' || value === null) return NO_ADS_YET
  const record = value as Record<string, unknown>
  const finished = record.finishedSinceAd
  const last = record.lastAdAt
  return {
    finishedSinceAd: Number.isInteger(finished) && (finished as number) >= 0 ? (finished as number) : 0,
    lastAdAt: typeof last === 'number' && Number.isFinite(last) ? last : null,
  }
}
