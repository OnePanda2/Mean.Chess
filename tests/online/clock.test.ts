import { describe, expect, it } from 'vitest'
import {
  INCREMENT_PRESETS,
  MINUTE_PRESETS,
  clockAfterMove,
  clockAfterUndo,
  flagAt,
  flagFallen,
  isTimeControl,
  newClock,
  runClock,
  sameTimeControl,
  stopClock,
  timeLeft,
} from '../../src/online/clock.ts'

describe('chess clocks (ONLINE-PROTOCOL §10, D-67)', () => {
  it('accepts 1 to 60 minutes and 0 to 30 seconds a move, in whole numbers', () => {
    for (const preset of [...MINUTE_PRESETS, ...INCREMENT_PRESETS]) expect(isTimeControl(preset)).toBe(true)
    expect(isTimeControl({ minutes: 60, increment: 30 })).toBe(true)
    expect(isTimeControl({ minutes: 0, increment: 5 })).toBe(false)
    expect(isTimeControl({ minutes: 61, increment: 0 })).toBe(false)
    expect(isTimeControl({ minutes: 10, increment: 31 })).toBe(false)
    expect(isTimeControl({ minutes: 2.5, increment: 0 })).toBe(false)
    expect(isTimeControl({ minutes: '10', increment: 0 })).toBe(false)
    expect(isTimeControl(null)).toBe(false)
    expect(sameTimeControl({ minutes: 10, increment: 5 }, { minutes: 10, increment: 5 })).toBe(true)
    expect(sameTimeControl({ minutes: 10, increment: 5 }, null)).toBe(false)
  })

  it('lets each side make its first move for free, then runs the clock of the side to move', () => {
    const start = newClock({ minutes: 10, increment: 5 }, 0)
    expect(start).toMatchObject({ white: 600_000, black: 600_000, running: null, ply: 0 })
    const afterWhite = clockAfterMove(start, 'white', 4_000)
    expect(afterWhite).toMatchObject({ white: 600_000, running: null, ply: 1 })
    const afterBlack = clockAfterMove(afterWhite, 'black', 9_000)
    expect(afterBlack).toMatchObject({ black: 600_000, running: 'white', since: 9_000, ply: 2 })
    expect(timeLeft(afterBlack, 'white', 19_000)).toBe(590_000)
    expect(timeLeft(afterBlack, 'black', 19_000)).toBe(600_000)
    // The mover is charged the time they took, and gets the increment.
    const second = clockAfterMove(afterBlack, 'white', 19_000)
    expect(second).toMatchObject({ white: 595_000, running: 'black', since: 19_000, ply: 3 })
  })

  it('knows when the flag falls, and never shows less than nothing', () => {
    const running = runClock({ ...newClock({ minutes: 1, increment: 0 }, 0), ply: 2 }, 'black', 1_000)
    expect(flagAt(running)).toBe(61_000)
    expect(flagFallen(running, 60_999)).toBeNull()
    expect(flagFallen(running, 61_000)).toBe('black')
    expect(timeLeft(running, 'black', 70_000)).toBe(0)
    expect(flagAt(stopClock(running, 2_000))).toBeNull()
  })

  it('stops and starts again, keeping the time used', () => {
    const running = runClock({ ...newClock({ minutes: 5, increment: 0 }, 0), ply: 2 }, 'white', 0)
    const paused = stopClock(running, 30_000)
    expect(paused).toMatchObject({ white: 270_000, running: null })
    expect(timeLeft(paused, 'white', 90_000)).toBe(270_000)
    const resumed = runClock(paused, 'white', 90_000)
    expect(timeLeft(resumed, 'white', 100_000)).toBe(260_000)
    // Taken back to the start, nobody's clock runs; the time used stays used.
    const undone = clockAfterUndo(resumed, 1, 'black', 100_000)
    expect(undone).toMatchObject({ white: 260_000, running: null, ply: 1 })
  })
})
