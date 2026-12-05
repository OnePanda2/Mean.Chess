import { describe, expect, it } from 'vitest'
import { canUndo, createState, gameReducer, type GameState } from '../../src/app/gameState.ts'
import { loadClock, loadTimeControl, saveClock, saveTimeControl } from '../../src/app/storage.ts'
import { clockText, spokenControl, spokenTime, timeControlText } from '../../src/app/timeText.ts'
import { newGame, parseSquare } from '../../src/engine/index.ts'
import { newClock, timeLeft, type TimeControl } from '../../src/online/clock.ts'

const TEN_FIVE: TimeControl = { minutes: 10, increment: 5 }
const FRIEND = { kind: 'friend' } as const
const at = (name: string): number => {
  const square = parseSquare(name)
  if (square === null) throw new Error(name)
  return square
}

/** Two clicks at `now`: a piece, then where it goes. */
function move(state: GameState, from: string, to: string, now: number): GameState {
  return gameReducer(gameReducer(state, { type: 'square', square: at(from), now }), {
    type: 'square',
    square: at(to),
    now,
  })
}

/** A timed game between friends, both first moves played: White's clock runs from 9 s. */
function underway(): GameState {
  const started = gameReducer(createState(newGame()), {
    type: 'start',
    opponent: FRIEND,
    timeControl: TEN_FIVE,
    now: 0,
  })
  return move(move(started, 'e2', 'e4', 4_000), 'e7', 'e5', 9_000)
}

describe('a timed game between friends (D-67)', () => {
  it('starts a clock only for friends who chose a time', () => {
    const fresh = createState(newGame())
    expect(gameReducer(fresh, { type: 'start', opponent: FRIEND, timeControl: TEN_FIVE, now: 0 }).clock).toEqual(
      newClock(TEN_FIVE, 0),
    )
    expect(gameReducer(fresh, { type: 'start', opponent: FRIEND, now: 0 }).clock).toBeNull()
    const computer = { kind: 'computer', level: 'mean', human: 'white' } as const
    expect(gameReducer(fresh, { type: 'start', opponent: computer, timeControl: TEN_FIVE, now: 0 }).clock).toBeNull()
  })

  it('charges each move to the player who made it, and adds their seconds', () => {
    const state = underway()
    expect(state.clock).toMatchObject({ white: 600_000, black: 600_000, running: 'white', since: 9_000 })
    const next = move(state, 'g1', 'f3', 19_000)
    expect(next.clock).toMatchObject({ white: 595_000, running: 'black', since: 19_000 })
  })

  it('does not play a move made after the flag fell: that player has lost on time', () => {
    const late = move(underway(), 'g1', 'f3', 609_000)
    expect(late.game.moves).toHaveLength(2)
    expect(late.game.outcome).toEqual({ kind: 'timeout', winner: 'black' })
    expect(late.clock).toMatchObject({ white: 0, running: null })
    // Time that ran out can't be given back.
    expect(canUndo(late)).toBe(false)
    expect(gameReducer(late, { type: 'undo', now: 610_000 })).toBe(late)
  })

  it('ends the game when the time runs out with nobody moving, not a moment before', () => {
    const state = underway()
    expect(gameReducer(state, { type: 'timeout', now: 608_999 })).toBe(state)
    expect(gameReducer(state, { type: 'timeout', now: 609_000 }).game.outcome).toEqual({
      kind: 'timeout',
      winner: 'black',
    })
    // Resigning after the flag fell is too late too.
    expect(gameReducer(state, { type: 'resign', now: 700_000 }).game.outcome?.kind).toBe('timeout')
  })

  it('waits while the page is hidden', () => {
    const paused = gameReducer(underway(), { type: 'pause-clock', now: 20_000 })
    expect(paused.clock).toMatchObject({ white: 589_000, running: null })
    const resumed = gameReducer(paused, { type: 'resume-clock', now: 80_000 })
    expect(resumed.clock && timeLeft(resumed.clock, 'white', 81_000)).toBe(588_000)
  })

  it('keeps the time used when a move is taken back, and stops at the end of a game', () => {
    const state = move(underway(), 'g1', 'f3', 19_000)
    const undone = gameReducer(state, { type: 'undo', now: 25_000 })
    expect(undone.clock).toMatchObject({ white: 595_000, black: 594_000, running: 'white', since: 25_000, ply: 2 })
    const resigned = gameReducer(undone, { type: 'resign', now: 30_000 })
    expect(resigned.clock).toMatchObject({ white: 590_000, running: null })
  })

  it('saves the time left with the game, and the time chosen for the next one', () => {
    expect(loadTimeControl()).toEqual({ minutes: 10, increment: 0 })
    saveTimeControl(TEN_FIVE)
    expect(loadTimeControl()).toEqual(TEN_FIVE)
    const { clock } = move(underway(), 'g1', 'f3', 19_000)
    saveClock(clock)
    // Reopened, it waits for the page; it belongs only to the game it was saved with.
    expect(loadClock(3)).toEqual({ control: TEN_FIVE, white: 595_000, black: 600_000, running: null, since: 0, ply: 3 })
    expect(loadClock(4)).toBeNull()
    saveClock(null)
    expect(loadClock(3)).toBeNull()
  })

  it('reads the time the way a chess clock shows it', () => {
    expect(clockText(600_000)).toBe('10:00')
    expect(clockText(65_001)).toBe('1:06')
    expect(clockText(10_000)).toBe('0:10')
    expect(clockText(9_960)).toBe('0:09.9')
    expect(clockText(0)).toBe('0:00.0')
    expect(spokenTime(65_000)).toBe('1 minute 5 seconds')
    expect(spokenTime(120_000)).toBe('2 minutes')
    expect(spokenTime(1_000)).toBe('1 second')
    expect(timeControlText({ minutes: 15, increment: 0 })).toBe('15 min')
    expect(timeControlText(TEN_FIVE)).toBe('10 + 5')
    expect(spokenControl(TEN_FIVE)).toBe('10 minutes each, plus 5 seconds a move')
    expect(spokenControl({ minutes: 1, increment: 1 })).toBe('1 minute each, plus 1 second a move')
  })
})
