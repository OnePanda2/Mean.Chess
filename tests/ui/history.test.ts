import { describe, expect, it } from 'vitest'
import { currentView, showPly, shownPly, startHistory } from '../../src/app/history.ts'
import { materialLead, spoilsOf } from '../../src/app/material.ts'
import { analyze, currentPosition, findMove, newGame, parseMeanFen, play, type GameRecord } from '../../src/engine/index.ts'

/** Plays moves given as UCI (e2e4) from the standard start, or from `fen`. */
function gameOf(moves: readonly string[], fen?: string): GameRecord {
  let game = newGame()
  if (fen) {
    const parsed = parseMeanFen(fen)
    if (!parsed.ok) throw new Error(parsed.error)
    game = newGame(parsed.position)
  }
  for (const uci of moves) {
    const move = findMove(analyze(currentPosition(game)).legal, uci)
    if (!move) throw new Error(`illegal: ${uci}`)
    game = play(game, move)
  }
  return game
}

describe('looking back through the game (D-59)', () => {
  const game = gameOf(['e2e4', 'd7d5', 'e4d5', 'd8d5'])

  it('starts on the game as it stands', () => {
    const history = startHistory(7)
    expect(history.ply).toBeNull()
    expect(shownPly(history, game)).toBe(4)
  })

  it('steps back by sliding the last move back, and forward by replaying it', () => {
    const back = showPly(startHistory(7), game, 3)
    expect(back.ply).toBe(3)
    expect(back.transition).toMatchObject({ kind: 'undo', from: game.positions[4], move: null })
    const forward = showPly(back, game, 4)
    // The last step forward returns to the game, with the move replayed (and its sound).
    expect(forward.ply).toBeNull()
    expect(forward.transition).toMatchObject({ kind: 'move', from: game.positions[3], move: game.moves[3] })
  })

  it('jumps to any position, and stays within the game', () => {
    const start = showPly(startHistory(7), game, -5)
    expect(start.ply).toBe(0)
    expect(start.transition?.kind).toBe('reset')
    expect(showPly(start, game, 99).ply).toBeNull()
    expect(showPly(start, game, 0)).toBe(start)
  })

  it("gives its own changes ids the game's never use", () => {
    let history = startHistory(3)
    const ids: number[] = []
    for (const target of [3, 2, 1, 4]) {
      history = showPly(history, game, target)
      ids.push(history.transition?.id ?? 0)
    }
    expect(ids).toEqual([-1, -2, -3, -4])
  })

  it('returns to the game when the game changes', () => {
    const back = showPly(startHistory(7), game, 1)
    expect(currentView(back, game, 7)).toBe(back)
    const moved = currentView(back, game, 8)
    expect(moved.ply).toBeNull()
    expect(moved.transition).toBeNull()
    expect(moved.serial).toBe(back.serial)
  })
})

describe('the pieces beside each player (D-59)', () => {
  it('lists what each side took, pawns first, and who is ahead', () => {
    // 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxa2 4. Rxa2
    const game = gameOf(['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a2', 'a1a2'])
    const spoils = spoilsOf(game)
    expect(spoils.white.taken.map((piece) => piece.type)).toEqual(['pawn', 'queen'])
    expect(spoils.black.taken.map((piece) => piece.type)).toEqual(['pawn', 'pawn'])
    expect(materialLead(currentPosition(game), 'white')).toBe(8)
    expect(materialLead(currentPosition(game), 'black')).toBe(-8)
    // Looking back three moves: the queen is still on the board.
    expect(spoilsOf(game, 4).white.taken.map((piece) => piece.type)).toEqual(['pawn'])
    expect(materialLead(game.positions[4] ?? game.start, 'white')).toBe(0)
  })

  it("keeps the pieces a king ate apart from the ones it took", () => {
    // Back-rank mate in standard chess; the White king eats its own f2 pawn to escape (Rules §2.2).
    const game = gameOf(['g1f2'], 'k7/8/8/8/8/8/5PPP/4r1K1 w - - 0 1')
    const spoils = spoilsOf(game)
    expect(spoils.white.eaten.map((piece) => `${piece.color} ${piece.type}`)).toEqual(['white pawn'])
    expect(spoils.white.taken).toEqual([])
    expect(spoils.black).toEqual({ taken: [], eaten: [] })
  })
})
