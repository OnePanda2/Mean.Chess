import type { Color, GameRecord, Piece, PieceType, Position } from '../engine/index.ts'

/** The usual piece values, for the "+3" beside the player who is ahead. Kings count nothing. */
const VALUE: Readonly<Record<PieceType, number>> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 }

/** The order pieces line up in beside a player's name: pawns first, as in other chess apps. */
const ORDER: Readonly<Record<PieceType, number>> = { pawn: 0, knight: 1, bishop: 2, rook: 3, queen: 4, king: 5 }

const byType = (a: Piece, b: Piece): number => ORDER[a.type] - ORDER[b.type]

export interface Spoils {
  /** Enemy pieces this side has taken. */
  readonly taken: readonly Piece[]
  /** This side's own pieces, eaten by its own king (Royal Cannibalism and Slaughter). */
  readonly eaten: readonly Piece[]
}

/** What each side has taken and eaten in the first `ply` moves of the game. */
export function spoilsOf(game: GameRecord, ply = game.moves.length): Readonly<Record<Color, Spoils>> {
  const taken: Record<Color, Piece[]> = { white: [], black: [] }
  const eaten: Record<Color, Piece[]> = { white: [], black: [] }
  for (const move of game.moves.slice(0, ply)) {
    const side = move.piece.color
    if (move.captured) taken[side].push(move.captured)
    if (move.sacrificed) eaten[side].push(move.sacrificed)
  }
  return {
    white: { taken: taken.white.sort(byType), eaten: eaten.white.sort(byType) },
    black: { taken: taken.black.sort(byType), eaten: eaten.black.sort(byType) },
  }
}

/** How far ahead in material `color` is on this board (negative when behind). */
export function materialLead(position: Position, color: Color): number {
  let lead = 0
  for (const piece of position.board) {
    if (piece) lead += piece.color === color ? VALUE[piece.type] : -VALUE[piece.type]
  }
  return lead
}
