/**
 * The "rate us" prompt in the Android app (docs/MOBILE-BLUEPRINT.md §5.13): Google Play's own review
 * dialog, at most rarely. The rules live in reviewRules.ts. Does nothing on the website.
 */
import { IN_APP } from '../app/pages.ts'
import { run } from './bridge.ts'
import { afterAsking, NEVER_ASKED, parseReviewRecord, recordGame, reviewDue, type ReviewRecord } from './reviewRules.ts'

const RECORD_KEY = 'mean-chess:review:v1'
const FIRST_SESSION_KEY = 'mean-chess:first-session:v1'
const SESSION_KEY = 'mean-chess:session:v1'
/** Let the player read the result before the store's sheet slides up. */
const DELAY_MS = 1_500

let firstSession = true

/**
 * Called once per page by startPlatform. A session lasts until Android closes the app: session
 * storage survives moving between pages, but not a restart.
 */
export function markSession(): void {
  if (!IN_APP) return
  try {
    let session = window.sessionStorage.getItem(SESSION_KEY)
    if (session === null) {
      session = `${String(Date.now())}-${String(Math.random()).slice(2)}`
      window.sessionStorage.setItem(SESSION_KEY, session)
    }
    if (window.localStorage.getItem(FIRST_SESSION_KEY) === null) window.localStorage.setItem(FIRST_SESSION_KEY, session)
    firstSession = window.localStorage.getItem(FIRST_SESSION_KEY) === session
  } catch {
    firstSession = true
  }
}

function load(): ReviewRecord {
  try {
    return parseReviewRecord(JSON.parse(window.localStorage.getItem(RECORD_KEY) ?? 'null'))
  } catch {
    return NEVER_ASKED
  }
}

function save(record: ReviewRecord): void {
  try {
    window.localStorage.setItem(RECORD_KEY, JSON.stringify(record))
  } catch {
    // Without storage the prompt simply never comes.
  }
}

/** A game's result box has just opened. */
export function gameFinished(wonAgainstComputer: boolean): void {
  if (!IN_APP) return
  const record = recordGame(load(), wonAgainstComputer)
  save(record)
  run(async (module) => {
    const version = await module.appVersion()
    const now = Date.now()
    if (!reviewDue(record, { now, version, firstSession })) return
    save(afterAsking(record, now, version))
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
    await module.requestReview()
  })
}
