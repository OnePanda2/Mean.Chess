import { describe, expect, it } from 'vitest'
import { LINES, endEvent, lineFor, moveEvent, type ChatterEvent } from '../../src/app/chatter.ts'
import { LEVELS } from '../../src/ai/levels.ts'
import type { Color, Move, Outcome, Piece, PieceType } from '../../src/engine/index.ts'

const piece = (color: Color, type: PieceType): Piece => ({ id: `${color}-${type}`, color, type })

/** A move by `color`'s queen from a1 to a2, with whatever it took or ate. */
function move(color: Color, extra: Partial<Move> = {}): Move {
  return { kind: 'normal', from: 0, to: 8, piece: piece(color, 'queen'), ...extra }
}

const EVENTS: readonly ChatterEvent[] = [
  'start',
  'resume',
  'took',
  'lost-piece',
  'check',
  'checked',
  'ate',
  'you-ate',
  'undo',
  'hint',
  'won',
  'lost',
  'draw',
]

describe('what the computer says (D-60)', () => {
  it('reacts to big moments, its own and the player’s', () => {
    // The computer plays Black here.
    expect(moveEvent(move('black', { sacrificed: piece('black', 'pawn') }), 'black', true)).toBe('ate')
    expect(moveEvent(move('white', { sacrificed: piece('white', 'rook') }), 'black', false)).toBe('you-ate')
    expect(moveEvent(move('black'), 'black', true)).toBe('check')
    expect(moveEvent(move('white'), 'black', true)).toBe('checked')
    expect(moveEvent(move('black', { captured: piece('white', 'knight') }), 'black', false)).toBe('took')
    expect(moveEvent(move('white', { captured: piece('black', 'rook') }), 'black', false)).toBe('lost-piece')
  })

  it('lets quiet moves and pawn captures pass without a word', () => {
    expect(moveEvent(move('black'), 'black', false)).toBeNull()
    expect(moveEvent(move('white', { captured: piece('black', 'pawn') }), 'black', false)).toBeNull()
  })

  it('has its say when the game ends', () => {
    const win = { winner: 'black' } as unknown as Outcome
    const loss = { winner: 'white' } as unknown as Outcome
    const draw = { winner: null } as unknown as Outcome
    expect(endEvent(win, 'black')).toBe('won')
    expect(endEvent(loss, 'black')).toBe('lost')
    expect(endEvent(draw, 'black')).toBe('draw')
  })

  it('has a line for every moment at every level, and varies them', () => {
    for (const level of LEVELS) {
      for (const event of EVENTS) {
        expect(LINES[level][event].length, `${level} ${event}`).toBeGreaterThan(0)
        expect(LINES[level][event]).toContain(lineFor(level, event, 7))
      }
    }
    const said = new Set([0, 1, 2].map((turn) => lineFor('mean', 'took', turn)))
    expect(said.size).toBe(3)
  })

  it('keeps every line short enough for the bubble, and never mentions the Kill Zone', () => {
    for (const level of LEVELS) {
      for (const line of Object.values(LINES[level]).flat()) {
        expect(line.length, line).toBeLessThanOrEqual(42)
        expect(line.toLowerCase()).not.toContain('kill zone')
      }
    }
  })
})
