import { describe, expect, it } from 'vitest'
import {
  afterFinishedGame,
  afterInterstitial,
  GAMES_PER_INTERSTITIAL,
  INTERSTITIAL_GAP_MS,
  interstitialDue,
  NO_ADS_YET,
  parseAdCounter,
  type AdCounter,
} from '../../src/platform/adRules.ts'
import { AD_UNITS, gameOverShown, newGameAfterFinished, showBanner, startAds } from '../../src/platform/ads.ts'
import { gameFinished, markSession } from '../../src/platform/review.ts'
import {
  afterAsking,
  NEVER_ASKED,
  parseReviewRecord,
  recordGame,
  REVIEW_GAP_MS,
  reviewDue,
  type ReviewRecord,
} from '../../src/platform/reviewRules.ts'

const MINUTE = 60_000
const finish = (counter: AdCounter, games: number) =>
  Array.from({ length: games }).reduce<AdCounter>((c) => afterFinishedGame(c), counter)

describe('full-screen ads (MOBILE-BLUEPRINT §5.11)', () => {
  it('come after every 3rd finished game, not before', () => {
    expect(GAMES_PER_INTERSTITIAL).toBe(3)
    expect(interstitialDue(finish(NO_ADS_YET, 2), 0)).toBe(false)
    expect(interstitialDue(finish(NO_ADS_YET, 3), 0)).toBe(true)
  })

  it('are at least 3 minutes apart, however fast the games', () => {
    const shown = afterInterstitial(10 * MINUTE)
    const threeQuickGames = finish(shown, 3)
    expect(interstitialDue(threeQuickGames, 12 * MINUTE)).toBe(false)
    expect(interstitialDue(threeQuickGames, 10 * MINUTE + INTERSTITIAL_GAP_MS)).toBe(true)
    // The games keep counting while the ad waits; it shows at the first new game allowed.
    expect(interstitialDue(finish(shown, 5), 14 * MINUTE)).toBe(true)
  })

  it('start counting again after one is shown', () => {
    expect(afterInterstitial(5)).toEqual({ finishedSinceAd: 0, lastAdAt: 5 })
  })

  it('survive a damaged counter by starting from zero', () => {
    expect(parseAdCounter(null)).toEqual(NO_ADS_YET)
    expect(parseAdCounter({ finishedSinceAd: -2, lastAdAt: 'yesterday' })).toEqual(NO_ADS_YET)
    expect(parseAdCounter({ finishedSinceAd: 4, lastAdAt: 99 })).toEqual({ finishedSinceAd: 4, lastAdAt: 99 })
  })

  it('use test ad units unless real ones are configured', () => {
    expect(AD_UNITS.testing).toBe(true)
    expect(AD_UNITS.banner).toMatch(/^ca-app-pub-3940256099942544\//)
    expect(AD_UNITS.interstitial).toMatch(/^ca-app-pub-3940256099942544\//)
  })
})

describe('the rate-us prompt (MOBILE-BLUEPRINT §5.13)', () => {
  const moment = { now: 1_000_000, version: '1.0.0', firstSession: false }
  const played = (wins: number, losses: number): ReviewRecord => {
    let record = NEVER_ASKED
    for (let i = 0; i < wins; i++) record = recordGame(record, true)
    for (let i = 0; i < losses; i++) record = recordGame(record, false)
    return record
  }

  it('waits for the 3rd win against the computer, or the 5th finished game', () => {
    expect(reviewDue(played(2, 2), moment)).toBe(false)
    expect(reviewDue(played(3, 0), moment)).toBe(true)
    expect(reviewDue(played(0, 5), moment)).toBe(true)
  })

  it('never asks in the first session', () => {
    expect(reviewDue(played(5, 5), { ...moment, firstSession: true })).toBe(false)
  })

  it('asks at most once per app version, and 90 days apart', () => {
    const asked = afterAsking(played(3, 0), moment.now, '1.0.0')
    expect(reviewDue(recordGame(asked, true), { ...moment, now: moment.now + REVIEW_GAP_MS })).toBe(false)
    expect(reviewDue(asked, { ...moment, version: '1.1.0', now: moment.now + REVIEW_GAP_MS - 1 })).toBe(false)
    expect(reviewDue(asked, { ...moment, version: '1.1.0', now: moment.now + REVIEW_GAP_MS })).toBe(true)
  })

  it('survives a damaged record by starting from zero', () => {
    expect(parseReviewRecord('nonsense')).toEqual(NEVER_ASKED)
    expect(parseReviewRecord({ wins: 2.5, finished: 3, askedAt: null, askedVersion: 7 })).toEqual({
      ...NEVER_ASKED,
      finished: 3,
    })
  })
})

describe('on the website', () => {
  it('there are no ads and no prompt, and nothing is stored', () => {
    expect(() => {
      startAds()
      markSession()
      showBanner()
      gameOverShown()
      newGameAfterFinished()
      gameFinished(true)
    }).not.toThrow()
    expect(Object.keys(localStorage).filter((key) => /ads|review|session/.test(key))).toEqual([])
  })
})
