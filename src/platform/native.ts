/**
 * Capacitor calls for the Android app. Loaded only by the app build, through src/platform/bridge.ts;
 * the website never imports this file.
 */
import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  MaxAdContentRating,
} from '@capacitor-community/admob'
import { InAppReview } from '@capacitor-community/in-app-review'
import { App } from '@capacitor/app'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Share } from '@capacitor/share'
import type { AdUnits } from './ads.ts'
import type { ShareData, Vibration } from './index.ts'

const IMPACT: Record<Vibration, ImpactStyle> = {
  light: ImpactStyle.Light,
  medium: ImpactStyle.Medium,
  heavy: ImpactStyle.Heavy,
}

export function vibrate(strength: Vibration): Promise<void> {
  return Haptics.impact({ style: IMPACT[strength] })
}

export async function share(data: ShareData): Promise<void> {
  await Share.share({ ...data, dialogTitle: data.title })
}

/** SystemBarsStyle.Dark means light icons, for a dark background. */
export function setBarIcons(icons: 'dark-icons' | 'light-icons'): Promise<void> {
  return SystemBars.setStyle({ style: icons === 'dark-icons' ? SystemBarsStyle.Light : SystemBarsStyle.Dark })
}

export async function listenForBack(handler: (canGoBack: boolean) => void): Promise<void> {
  await App.addListener('backButton', ({ canGoBack }) => {
    handler(canGoBack)
  })
}

export function exit(): Promise<void> {
  return App.exitApp()
}

// --- Ads (docs/MOBILE-BLUEPRINT.md §5.11) ---------------------------------------------------------

let adsReady: Promise<boolean> | null = null

/**
 * Google's consent check (UMP), once per page: where the law requires it, the consent form shows
 * first. No ad is requested until consent is settled, and none if the player can't be shown ads.
 */
function ready(units: AdUnits): Promise<boolean> {
  // Offline there is nothing to ask Google; a later page (or call) tries again.
  if (!navigator.onLine) return Promise.resolve(false)
  adsReady ??= (async () => {
    let info = await AdMob.requestConsentInfo()
    if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable === true) {
      info = await AdMob.showConsentForm()
    }
    if (!info.canRequestAds) return false
    await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.Teen, initializeForTesting: units.testing })
    return true
  })().catch(() => false)
  return adsReady
}

/** Room for the banner at the bottom of the page (CSS variable --ad-banner, in CSS pixels). */
function bannerSpace(height: number): void {
  document.documentElement.style.setProperty('--ad-banner', `${String(Math.max(0, Math.round(height)))}px`)
}

/**
 * The banner is a native view: it outlives the page that asked for it. A page can be left while its
 * banner request is still on its way (Google's consent check and setup take a second or two), and
 * then the answer that the banner was shown never reaches it. So nothing here trusts what an earlier
 * page knew: every page that shows no banner removes whatever banner there is (removing none is
 * harmless), and removes again any banner that appears after it opened.
 */
let wanted = 0
let request = 0
let watching: Promise<unknown> | null = null

function watchBanner(): Promise<unknown> {
  watching ??= AdMob.addListener(BannerAdPluginEvents.SizeChanged, (size) => {
    if (wanted !== 0) {
      bannerSpace(size.height)
    } else if (size.height > 0) {
      // A banner this page never asked for, from a request the previous page sent as it closed.
      void AdMob.removeBanner().catch(() => undefined)
    }
  })
  return watching
}

export async function showBanner(units: AdUnits): Promise<void> {
  const mine = ++request
  wanted = mine
  if (!(await ready(units))) return
  await watchBanner()
  // The page stopped wanting a banner while Google was getting ready (the tutorial's last page left).
  if (wanted !== mine) return
  await AdMob.showBanner({
    adId: units.banner,
    adSize: BannerAdSize.ADAPTIVE_BANNER,
    position: BannerAdPosition.BOTTOM_CENTER,
    margin: 0,
    isTesting: units.testing,
  })
}

/** No banner on this page: takes away any banner there is, now and if one turns up later. */
export async function removeBanner(): Promise<void> {
  wanted = 0
  bannerSpace(0)
  // Sent before anything is awaited: a page that is closing still gets the call out.
  const removed = AdMob.removeBanner()
  await watchBanner()
  await removed
}

let interstitial: Promise<boolean> | null = null

/** Loads a full-screen ad in advance, so it is ready the moment the next game starts. */
export function prepareInterstitial(units: AdUnits): Promise<boolean> {
  interstitial ??= ready(units)
    .then(async (ok) => {
      if (ok) await AdMob.prepareInterstitial({ adId: units.interstitial, isTesting: units.testing })
      return ok
    })
    .catch(() => false)
  return interstitial
}

/** How long the new game waits for an ad that is still loading. Later, it would interrupt the game. */
const READY_WITHIN_MS = 1_500

/** Shows a full-screen ad. True if it was shown; false offline, without consent or with no ad ready. */
export async function showInterstitial(units: AdUnits): Promise<boolean> {
  const tooLate = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), READY_WITHIN_MS))
  const loaded = await Promise.race([prepareInterstitial(units), tooLate])
  interstitial = null
  if (!loaded) return false
  await AdMob.showInterstitial()
  return true
}

export async function privacyChoicesNeeded(): Promise<boolean> {
  if (!navigator.onLine) return false
  const info = await AdMob.requestConsentInfo()
  // The plugin doesn't export its PrivacyOptionsRequirementStatus enum; its values are strings.
  const status: string = info.privacyOptionsRequirementStatus
  return status === 'REQUIRED'
}

export function showPrivacyChoices(): Promise<void> {
  return AdMob.showPrivacyOptionsForm()
}

// --- The rate-us prompt (docs/MOBILE-BLUEPRINT.md §5.13) ------------------------------------------

export async function appVersion(): Promise<string> {
  const info = await App.getInfo()
  return info.version
}

/** The installed app's build number (Android's versionCode), for Settings → About. */
export async function appBuild(): Promise<string> {
  const info = await App.getInfo()
  return info.build
}

export function requestReview(): Promise<void> {
  return InAppReview.requestReview()
}
