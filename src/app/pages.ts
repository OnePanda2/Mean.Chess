/**
 * Links between the site's pages, for the website and the Android app (docs/MOBILE-BLUEPRINT.md §5.2).
 *
 * The website serves `/play/` from `play/index.html`. Inside the app, Capacitor's local server answers
 * every extension-less path with the welcome page, so app links name the file: `/play/index.html`.
 */
export type Page = '/' | '/play/' | '/tutorial/' | '/rules/' | '/online/' | '/privacy/' | '/support/'

/** True in the app build (`vite build --mode app`). */
export const IN_APP: boolean = import.meta.env.MODE === 'app'

/** The public website. Links that leave the device (online invites) always point here from the app. */
export const SITE_URL = 'https://meanchess.siddheshthapa.com'

/** The link to a page, with an optional query such as `?new=computer`. */
export function hrefFor(page: Page, query: string, inApp: boolean): string {
  const path = inApp && page !== '/' ? `${page}index.html` : page
  return `${path}${query}`
}

export function pageHref(page: Page, query = ''): string {
  return hrefFor(page, query, IN_APP)
}

/** An online game's invite link, which a friend opens on another device. */
export function inviteLinkFor(gameId: string, origin: string, inApp: boolean): string {
  return `${inApp ? SITE_URL : origin}/online/?g=${gameId}`
}

export function inviteLink(gameId: string): string {
  return inviteLinkFor(gameId, window.location.origin, IN_APP)
}
