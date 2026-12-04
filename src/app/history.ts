import { useState } from 'react'
import { currentPosition, type GameRecord, type Move, type Position } from '../engine/index.ts'
import type { Transition } from './gameState.ts'

/**
 * Looking back through the game with ‹ and › (D-59), as in other chess apps. The game itself never
 * changes: this only chooses which of its positions the board shows.
 */
export interface HistoryState {
  /** The position shown, as a number of moves from the start; null shows the game as it stands. */
  readonly ply: number | null
  /** How the board gets to the position shown; null uses the game's own last change. */
  readonly transition: Transition | null
  /** The game change this view was made on. Any later change (a move, Undo) returns to the game. */
  readonly base: number
  /** The next id for a transition made here: negative, so it never meets one of the game's. */
  readonly serial: number
}

export const startHistory = (base: number): HistoryState => ({ ply: null, transition: null, base, serial: -1 })

/** The view as it stands after the game changed (or not) since it was made. */
export function currentView(history: HistoryState, game: GameRecord, base: number): HistoryState {
  if (history.base !== base) return { ...history, ply: null, transition: null, base }
  if (history.ply !== null && history.ply >= game.moves.length) return { ...history, ply: null }
  return history
}

/** The number of moves behind the position shown. */
export const shownPly = (history: HistoryState, game: GameRecord): number => history.ply ?? game.moves.length

/**
 * Shows the position after `target` moves. One step forward replays that move (with its sound), one
 * step back slides it back; a jump just shows the position.
 */
export function showPly(history: HistoryState, game: GameRecord, target: number): HistoryState {
  const total = game.moves.length
  const to = Math.min(total, Math.max(0, Math.trunc(target)))
  const from = shownPly(history, game)
  if (to === from) return history
  const before = game.positions[from] ?? currentPosition(game)
  const kind: Transition['kind'] = to === from + 1 ? 'move' : to === from - 1 ? 'undo' : 'reset'
  const move = kind === 'move' ? (game.moves[from] ?? null) : null
  return {
    ...history,
    ply: to === total ? null : to,
    transition: { id: history.serial, kind, from: before, move },
    serial: history.serial - 1,
  }
}

export interface HistoryView {
  /** The board shows the game as it stands. */
  readonly live: boolean
  /** The number of moves behind the position shown. */
  readonly ply: number
  readonly position: Position
  readonly lastMove: Move | null
  readonly transition: Transition
  readonly canBack: boolean
  readonly canForward: boolean
  readonly back: () => void
  readonly forward: () => void
  readonly goTo: (ply: number) => void
  readonly toLive: () => void
}

/** The history view for a game whose latest change is `transition` (gameState.ts). */
export function useHistory(game: GameRecord, transition: Transition): HistoryView {
  const [stored, setStored] = useState(() => startHistory(transition.id))
  const history = currentView(stored, game, transition.id)
  const ply = shownPly(history, game)
  const goTo = (target: number): void => {
    setStored(showPly(history, game, target))
  }
  return {
    live: history.ply === null,
    ply,
    position: game.positions[ply] ?? currentPosition(game),
    lastMove: ply > 0 ? (game.moves[ply - 1] ?? null) : null,
    transition: history.transition ?? transition,
    canBack: ply > 0,
    canForward: history.ply !== null,
    back: () => {
      goTo(ply - 1)
    },
    forward: () => {
      goTo(ply + 1)
    },
    goTo,
    toLive: () => {
      goTo(game.moves.length)
    },
  }
}
