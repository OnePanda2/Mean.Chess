import type { TimeControl } from '../online/clock.ts'

/** Under this much time a clock shows tenths of a second, and turns red (D-67). */
export const LOW_MS = 10_000

/** "9:05", or "0:07.4" when little is left. */
export function clockText(ms: number): string {
  if (ms < LOW_MS) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`
  const seconds = Math.ceil(ms / 1000)
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`
}

const count = (n: number, unit: string): string => `${String(n)} ${unit}${n === 1 ? '' : 's'}`

/** "9 minutes 5 seconds", for screen readers. */
export function spokenTime(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes === 0) return count(rest, 'second')
  return rest === 0 ? count(minutes, 'minute') : `${count(minutes, 'minute')} ${count(rest, 'second')}`
}

/** "10 min", or "10 + 5" with seconds added after each move. */
export function timeControlText({ minutes, increment }: TimeControl): string {
  return increment === 0 ? `${String(minutes)} min` : `${String(minutes)} + ${String(increment)}`
}

/** "10 minutes each, plus 5 seconds a move", for screen readers. */
export function spokenControl({ minutes, increment }: TimeControl): string {
  const each = `${count(minutes, 'minute')} each`
  return increment === 0 ? each : `${each}, plus ${count(increment, 'second')} a move`
}
