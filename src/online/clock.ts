/**
 * Chess clocks (ONLINE-PROTOCOL.md §10), shared by games on one device and the game server. Pure:
 * every function is given the time (`now`, in milliseconds) instead of reading a clock.
 */
import type { Seat } from './protocol.ts'

// Not protocol.ts's opponentOf: protocol.ts checks clocks with isClock, so a value import would loop.
const other = (seat: Seat): Seat => (seat === 'white' ? 'black' : 'white')

/** A Fischer time control: minutes for each player, plus seconds added after each of their moves. */
export interface TimeControl {
  readonly minutes: number
  readonly increment: number
}

/** Custom time controls allow 1 to 60 minutes and 0 to 30 seconds a move (§10). */
export const MAX_MINUTES = 60
export const MAX_INCREMENT = 30

/** The times offered first (D-67): minutes each, then minutes plus seconds after each move. */
export const MINUTE_PRESETS: readonly TimeControl[] = [5, 10, 15, 20, 30, 60].map((minutes) => ({
  minutes,
  increment: 0,
}))
export const INCREMENT_PRESETS: readonly TimeControl[] = [
  { minutes: 2, increment: 1 },
  { minutes: 3, increment: 2 },
  { minutes: 5, increment: 3 },
  { minutes: 10, increment: 5 },
  { minutes: 15, increment: 10 },
  { minutes: 30, increment: 20 },
]

export function isTimeControl(value: unknown): value is TimeControl {
  if (typeof value !== 'object' || value === null) return false
  const { minutes, increment } = value as Record<string, unknown>
  return (
    Number.isInteger(minutes) &&
    Number.isInteger(increment) &&
    (minutes as number) >= 1 &&
    (minutes as number) <= MAX_MINUTES &&
    (increment as number) >= 0 &&
    (increment as number) <= MAX_INCREMENT
  )
}

const isMs = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0

/** A clock as the game server sends it (ONLINE-PROTOCOL §10). */
export function isClock(value: unknown): value is Clock {
  if (typeof value !== 'object' || value === null) return false
  const { control, white, black, running, since, ply } = value as Record<string, unknown>
  return (
    isTimeControl(control) &&
    isMs(white) &&
    isMs(black) &&
    (running === null || running === 'white' || running === 'black') &&
    isMs(since) &&
    isMs(ply)
  )
}

export const sameTimeControl = (a: TimeControl | null, b: TimeControl | null): boolean =>
  a === b || (a !== null && b !== null && a.minutes === b.minutes && a.increment === b.increment)

/**
 * Both players' time. Each side's clock starts only after its own first move (§10), so the first two
 * moves are free; from then on the clock of the side to move runs from `since`.
 */
export interface Clock {
  readonly control: TimeControl
  /** Milliseconds left, as of `since` for the side whose clock runs. */
  readonly white: number
  readonly black: number
  /** Whose time is running: nobody before the first two moves, while paused, or after the end. */
  readonly running: Seat | null
  readonly since: number
  /** How many moves the clock has seen: it follows the game. */
  readonly ply: number
}

export function newClock(control: TimeControl, now: number): Clock {
  const full = control.minutes * 60_000
  return { control, white: full, black: full, running: null, since: now, ply: 0 }
}

const withTime = (clock: Clock, seat: Seat, ms: number): Clock =>
  seat === 'white' ? { ...clock, white: ms } : { ...clock, black: ms }

/** Time left for one side at `now`, never below zero. */
export function timeLeft(clock: Clock, seat: Seat, now: number): number {
  const left = clock.running === seat ? clock[seat] - (now - clock.since) : clock[seat]
  return Math.max(0, left)
}

/** When the running side's time runs out, or null if no clock is running. */
export function flagAt(clock: Clock): number | null {
  return clock.running === null ? null : clock.since + clock[clock.running]
}

/** The side whose time has run out at `now`, if any. */
export function flagFallen(clock: Clock, now: number): Seat | null {
  const at = flagAt(clock)
  return at !== null && now >= at ? clock.running : null
}

/** Stops the running clock at `now`, keeping the time used: a pause, or the end of the game. */
export function stopClock(clock: Clock, now: number): Clock {
  if (clock.running === null) return clock
  return { ...withTime(clock, clock.running, timeLeft(clock, clock.running, now)), running: null, since: now }
}

/** Starts the clock of the side to move, once both sides have made their first move. */
export function runClock(clock: Clock, sideToMove: Seat, now: number): Clock {
  return { ...clock, running: clock.ply >= 2 ? sideToMove : null, since: now }
}

/**
 * After a move by `mover` at `now`: their time is charged and the increment added (only if their
 * clock was running), and the other side's clock starts. Check `flagFallen` first: a move made after
 * the flag fell is not played (§10).
 */
export function clockAfterMove(clock: Clock, mover: Seat, now: number): Clock {
  const charged = clock.running === mover ? timeLeft(clock, mover, now) + clock.control.increment * 1000 : clock[mover]
  return runClock({ ...withTime(clock, mover, charged), ply: clock.ply + 1 }, other(mover), now)
}

/** After moves are taken back on one device: the time already used stays used. */
export function clockAfterUndo(clock: Clock, ply: number, sideToMove: Seat, now: number): Clock {
  return runClock({ ...stopClock(clock, now), ply }, sideToMove, now)
}
