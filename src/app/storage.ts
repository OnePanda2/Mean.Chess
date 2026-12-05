import { exportGame, importGame, type GameRecord } from '../engine/index.ts'
import { NEW_SKILL, isSkill, type Skill } from './autoLevel.ts'
import { isTimeControl, type Clock, type TimeControl } from '../online/clock.ts'
import { FRIEND, isOpponent, type Opponent } from './opponent.ts'

const GAME_KEY = 'mean-chess:game:v1'
const PREFERENCES_KEY = 'mean-chess:preferences:v1'
const OPPONENT_KEY = 'mean-chess:opponent:v1'
const SKILL_KEY = 'mean-chess:skill:v1'
const CLOCK_KEY = 'mean-chess:clock:v1'
const TIME_CONTROL_KEY = 'mean-chess:time-control:v1'

export interface Preferences {
  readonly flipped: boolean
}

const DEFAULT_PREFERENCES: Preferences = { flipped: false }

/**
 * Browser storage is a convenience only: it can be missing or throw (private windows, blocked
 * site data). Every access is wrapped, and a saved game is replayed and validated before use.
 */
export function loadSavedGame(): GameRecord | null {
  try {
    const text = window.localStorage.getItem(GAME_KEY)
    if (!text) return null
    const loaded = importGame(text)
    return loaded.ok ? loaded.game : null
  } catch {
    return null
  }
}

export function saveGameLocally(game: GameRecord): void {
  try {
    window.localStorage.setItem(GAME_KEY, exportGame(game))
  } catch {
    // Storage unavailable: the game simply is not remembered.
  }
}

export function loadPreferences(): Preferences {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_PREFERENCES
    // Older saves may also hold `showKillZones` (the overlay was removed, D-39); it is ignored.
    const record = parsed as Record<string, unknown>
    return { flipped: record.flipped === true }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(preferences: Preferences): void {
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
  } catch {
    // Ignore: preferences are optional.
  }
}

/** Who the saved game is against, so a reload resumes a game against the computer. */
export function loadOpponent(): Opponent {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(OPPONENT_KEY) ?? 'null')
    return isOpponent(parsed) ? parsed : FRIEND
  } catch {
    return FRIEND
  }
}

export function saveOpponent(opponent: Opponent): void {
  try {
    window.localStorage.setItem(OPPONENT_KEY, JSON.stringify(opponent))
  } catch {
    // Ignore: the next visit simply starts a game between friends.
  }
}

/** The player's record for the Auto difficulty (D-50). It stays on this device. */
export function loadSkill(): Skill {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(SKILL_KEY) ?? 'null')
    return isSkill(parsed) ? parsed : NEW_SKILL
  } catch {
    return NEW_SKILL
  }
}

export function saveSkill(skill: Skill): void {
  try {
    window.localStorage.setItem(SKILL_KEY, JSON.stringify(skill))
  } catch {
    // Ignore: Auto simply starts again from Nice next time.
  }
}

/** What a game between friends last used (D-67): ten minutes each until they choose. */
export const DEFAULT_TIME_CONTROL: TimeControl = { minutes: 10, increment: 0 }

/** The time the friends chose last, or null for no timer. */
export function loadTimeControl(): TimeControl | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(TIME_CONTROL_KEY) ?? 'undefined')
    return parsed === null ? null : isTimeControl(parsed) ? parsed : DEFAULT_TIME_CONTROL
  } catch {
    return DEFAULT_TIME_CONTROL
  }
}

export function saveTimeControl(control: TimeControl | null): void {
  try {
    window.localStorage.setItem(TIME_CONTROL_KEY, JSON.stringify(control))
  } catch {
    // Ignore: the next game offers ten minutes again.
  }
}

/**
 * The clock of the saved game, stopped: it runs again when the page shows the game. Only a clock
 * that has seen exactly the saved game's moves belongs to it.
 */
export function loadClock(ply: number): Clock | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CLOCK_KEY) ?? 'null')
    if (typeof parsed !== 'object' || parsed === null) return null
    const { control, white, black } = parsed as Record<string, unknown>
    const saved = (parsed as Record<string, unknown>).ply
    if (!isTimeControl(control) || saved !== ply || !isTime(white) || !isTime(black)) return null
    return { control, white, black, running: null, since: 0, ply }
  } catch {
    return null
  }
}

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

/** Saves the time left as of the clock's last stop or move; null forgets it (an untimed game). */
export function saveClock(clock: Clock | null): void {
  try {
    if (clock === null) window.localStorage.removeItem(CLOCK_KEY)
    else {
      const { control, white, black, ply } = clock
      window.localStorage.setItem(CLOCK_KEY, JSON.stringify({ control, white, black, ply }))
    }
  } catch {
    // Storage unavailable: a reopened game simply has no clock.
  }
}
