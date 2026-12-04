/**
 * Ads in the Android app (docs/MOBILE-BLUEPRINT.md §5.11). Pages only say what they are; the rules
 * live in adRules.ts. On the website every function here does nothing. Ads never block the game:
 * offline, without consent or with no ad to show, the space simply stays empty.
 */
import { IN_APP } from '../app/pages.ts'
import { afterFinishedGame, afterInterstitial, interstitialDue, NO_ADS_YET, parseAdCounter, type AdCounter } from './adRules.ts'
import { native, run } from './bridge.ts'

/** Google's test ad units, which debug builds always use. Release builds get the real ones. */
const TEST_UNITS = {
  banner: 'ca-app-pub-3940256099942544/9214589741',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
} as const

const liveBanner = import.meta.env.VITE_ADMOB_BANNER as string | undefined
const liveInterstitial = import.meta.env.VITE_ADMOB_INTERSTITIAL as string | undefined

export interface AdUnits {
  readonly banner: string
  readonly interstitial: string
  readonly testing: boolean
}

/** Real units only when both are configured; otherwise test ads, which earn nothing but are safe. */
export const AD_UNITS: AdUnits =
  liveBanner && liveInterstitial
    ? { banner: liveBanner, interstitial: liveInterstitial, testing: false }
    : { ...TEST_UNITS, testing: true }

const COUNTER_KEY = 'mean-chess:ads:v1'

function loadCounter(): AdCounter {
  try {
    return parseAdCounter(JSON.parse(window.localStorage.getItem(COUNTER_KEY) ?? 'null'))
  } catch {
    return NO_ADS_YET
  }
}

function saveCounter(counter: AdCounter): void {
  try {
    window.localStorage.setItem(COUNTER_KEY, JSON.stringify(counter))
  } catch {
    // Storage full or blocked: the next ad may come a game early or late. Never an error.
  }
}

/** Whether this page shows a banner now (the welcome page, the rules, the tutorial's last page). */
let pageBanner = false

/**
 * Called once per page by startPlatform: no banner until the page asks for one. A banner left over
 * from the previous page is removed here, even one that page never heard was shown (native.ts).
 */
export function startAds(): void {
  if (!IN_APP) return
  run((module) => module.removeBanner())
  // Gone the moment the player leaves, so it never shows over the next page while that loads.
  window.addEventListener('pagehide', () => {
    run((module) => module.removeBanner())
  })
  // A page brought back from the browser's memory (not reloaded) asks for its banner again.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && pageBanner) run((module) => module.showBanner(AD_UNITS))
  })
}

/** The welcome page, the rules page and the tutorial's last page show a banner at the bottom. */
export function showBanner(): void {
  if (!IN_APP) return
  pageBanner = true
  run((module) => module.showBanner(AD_UNITS))
}

/** The page no longer shows a banner (the tutorial moving from its last page back to a lesson). */
export function removeBanner(): void {
  if (!IN_APP) return
  pageBanner = false
  run((module) => module.removeBanner())
}

/** The result box is open: load the full-screen ad now if starting the next game will show one. */
export function gameOverShown(): void {
  if (!IN_APP) return
  if (!interstitialDue(afterFinishedGame(loadCounter()), Date.now())) return
  run((module) => module.prepareInterstitial(AD_UNITS))
}

/** A new game replaces a finished one: count that game, and show a full-screen ad if one is due. */
export function newGameAfterFinished(): void {
  if (!IN_APP) return
  const counter = afterFinishedGame(loadCounter())
  saveCounter(counter)
  if (!interstitialDue(counter, Date.now())) return
  run(async (module) => {
    if (await module.showInterstitial(AD_UNITS)) saveCounter(afterInterstitial(Date.now()))
  })
}

/** Whether the law where the player lives requires a "Privacy choices for ads" button. */
export async function adPrivacyChoicesNeeded(): Promise<boolean> {
  try {
    const module = native()
    return module ? await (await module).privacyChoicesNeeded() : false
  } catch {
    return false
  }
}

/** Google's form for changing ad consent. */
export function openAdPrivacyChoices(): void {
  run((module) => module.showPrivacyChoices())
}
