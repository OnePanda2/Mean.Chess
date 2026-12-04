/**
 * When the app asks for a store rating (docs/MOBILE-BLUEPRINT.md §5.13). Pure functions, unit tested;
 * src/platform/review.ts applies them. The store decides whether its dialog actually appears, and the
 * app never asks for a number of stars.
 *
 * After the player's 3rd win against the computer, or 5th finished game, when the result box opens.
 * At most once per app version and once every 90 days. Never in the player's first session.
 */

export const REVIEW_AFTER_WINS = 3
export const REVIEW_AFTER_GAMES = 5
export const REVIEW_GAP_MS = 90 * 24 * 60 * 60 * 1000

export interface ReviewRecord {
  /** Games won against the computer. */
  readonly wins: number
  /** Games finished, against anyone. */
  readonly finished: number
  readonly askedAt: number | null
  readonly askedVersion: string | null
}

export const NEVER_ASKED: ReviewRecord = { wins: 0, finished: 0, askedAt: null, askedVersion: null }

export function recordGame(record: ReviewRecord, wonAgainstComputer: boolean): ReviewRecord {
  return { ...record, wins: record.wins + (wonAgainstComputer ? 1 : 0), finished: record.finished + 1 }
}

export interface ReviewMoment {
  readonly now: number
  readonly version: string
  readonly firstSession: boolean
}

export function reviewDue(record: ReviewRecord, moment: ReviewMoment): boolean {
  if (moment.firstSession) return false
  if (record.wins < REVIEW_AFTER_WINS && record.finished < REVIEW_AFTER_GAMES) return false
  if (record.askedVersion === moment.version) return false
  return record.askedAt === null || moment.now - record.askedAt >= REVIEW_GAP_MS
}

export function afterAsking(record: ReviewRecord, now: number, version: string): ReviewRecord {
  return { ...record, askedAt: now, askedVersion: version }
}

/** Reads a stored record; anything unexpected starts from zero. */
export function parseReviewRecord(value: unknown): ReviewRecord {
  if (typeof value !== 'object' || value === null) return NEVER_ASKED
  const record = value as Record<string, unknown>
  const count = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0)
  return {
    wins: count(record.wins),
    finished: count(record.finished),
    askedAt: typeof record.askedAt === 'number' && Number.isFinite(record.askedAt) ? record.askedAt : null,
    askedVersion: typeof record.askedVersion === 'string' ? record.askedVersion : null,
  }
}
