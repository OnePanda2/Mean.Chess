import {
  agreeDraw,
  analyze,
  currentPosition,
  findMove,
  newGame,
  play,
  resign,
  timeOut,
  toMcn,
  undo,
  type GameRecord,
  type Move,
  type Position,
  type PromotionType,
  type Square,
} from '../engine/index.ts'
import {
  clockAfterMove,
  clockAfterUndo,
  flagFallen,
  newClock,
  runClock,
  stopClock,
  type Clock,
  type TimeControl,
} from '../online/clock.ts'
import { FRIEND, computerColor, type Opponent } from './opponent.ts'
import type { Scenario } from './scenarios.ts'

/** A pawn has reached the last rank and the player is choosing what it becomes. */
export interface PendingPromotion {
  readonly from: Square
  readonly to: Square
}

/**
 * What just changed on the board, so it can animate the right thing: a move (slide, capture,
 * sacrifice), an undo (pieces slide back, taken pieces reappear) or a reset (a new position).
 */
export interface Transition {
  /** Increases with every change; animations are keyed by it so they play once. */
  readonly id: number
  readonly kind: 'move' | 'undo' | 'reset'
  /** The position shown before the change; null when the page first loads. */
  readonly from: Position | null
  /** The move played (kind 'move' only). */
  readonly move: Move | null
}

/** Everything the play page remembers. The engine stays the only authority on rules. */
export interface GameState {
  readonly game: GameRecord
  /** Mean Chess Notation for each of game.moves, kept in step with it. */
  readonly notation: readonly string[]
  readonly selected: Square | null
  readonly promotion: PendingPromotion | null
  readonly flipped: boolean
  /** The Scenario Lab position being played, if any. */
  readonly scenario: Scenario | null
  readonly transition: Transition
  /** A friend on this device, or the computer (docs/AI.md). */
  readonly opponent: Opponent
  /** How many moves had been played when the computer declined a draw; the notice lasts until the next move. */
  readonly drawDeclinedAt: number | null
  /** Both players' time, in a timed game between friends (D-67); null when untimed. */
  readonly clock: Clock | null
}

/**
 * `now` (milliseconds) is when the player acted: a timed game charges each move to the clock. Without
 * it, a clock counts no time for the action.
 */
export type GameAction =
  | { readonly type: 'square'; readonly square: Square; readonly now?: number }
  | { readonly type: 'promote'; readonly piece: PromotionType; readonly now?: number }
  | { readonly type: 'cancel-promotion' }
  | { readonly type: 'deselect' }
  | { readonly type: 'undo'; readonly now?: number }
  /** `timeControl`: the friends' clock, if they chose one (D-67). */
  | {
      readonly type: 'start'
      readonly opponent: Opponent
      readonly timeControl?: TimeControl | null
      readonly now?: number
    }
  /** `keepOpponent`: the online page reloads the server's game but keeps who plays which side. */
  | { readonly type: 'load'; readonly game: GameRecord; readonly scenario: Scenario | null; readonly keepOpponent?: boolean }
  | { readonly type: 'resign'; readonly now?: number }
  | { readonly type: 'agree-draw'; readonly now?: number }
  | { readonly type: 'flip' }
  /** The clock of the side to move has run out (checked again here). */
  | { readonly type: 'timeout'; readonly now: number }
  /** The page was hidden: the clock waits until it comes back. */
  | { readonly type: 'pause-clock'; readonly now: number }
  | { readonly type: 'resume-clock'; readonly now: number }
  /** The computer's chosen move, for the position after `ply` moves (stale answers are ignored). */
  | { readonly type: 'computer-move'; readonly uci: string; readonly ply: number }
  /** The computer's answer to a draw offered after `ply` moves. */
  | { readonly type: 'draw-answer'; readonly accept: boolean; readonly ply: number }

export function notationFor(game: GameRecord): string[] {
  return game.moves.map((move, index) => toMcn(game.positions[index] ?? game.start, move))
}

export function createState(game: GameRecord, options: Partial<GameState> = {}): GameState {
  return {
    game,
    notation: notationFor(game),
    selected: null,
    promotion: null,
    flipped: false,
    scenario: null,
    transition: { id: 0, kind: 'reset', from: null, move: null },
    opponent: FRIEND,
    drawDeclinedAt: null,
    clock: null,
    ...options,
  }
}

/** Whether the computer is to move now: the game goes on and no promotion is being chosen. */
export function computerToMove(state: GameState): boolean {
  const color = computerColor(state.opponent)
  return color !== null && !state.game.outcome && currentPosition(state.game).sideToMove === color
}

/** Whether Undo has something to take back: a move of the player's, or a resignation or agreed draw. */
export function canUndo(state: GameState): boolean {
  const { game, opponent } = state
  // Time that has run out can't be given back.
  if (game.outcome?.kind === 'timeout') return false
  if (game.outcome?.kind === 'resignation' || game.outcome?.kind === 'agreement') return true
  if (opponent.kind === 'friend') return game.moves.length > 0
  return game.moves.some((move) => move.piece.color === opponent.human)
}

function next(state: GameState, kind: Transition['kind'], move: Move | null = null): Transition {
  return { id: state.transition.id + 1, kind, from: currentPosition(state.game), move }
}

/** The game is over: the clock stops where it is. */
const stopped = (clock: Clock | null, now: number | undefined): Clock | null =>
  clock && stopClock(clock, now ?? clock.since)

/** The side to move ran out of time: they lose, and their clock shows nothing left (R7). */
function timedOut(state: GameState, now: number): GameState {
  const loser = state.clock ? flagFallen(state.clock, now) : null
  if (!state.clock || loser === null || state.game.outcome) return state
  return {
    ...state,
    game: timeOut(state.game, loser),
    clock: stopClock(state.clock, now),
    selected: null,
    promotion: null,
  }
}

/** Whether the time of the side to move had run out by `now`: too late to resign or agree a draw. */
const lateAt = (state: GameState, now: number | undefined): now is number =>
  state.clock !== null && now !== undefined && flagFallen(state.clock, now) !== null

function withMove(state: GameState, move: Move, now?: number): GameState {
  const before = currentPosition(state.game)
  let { clock } = state
  if (clock) {
    const at = now ?? clock.since
    // A move made after the mover's time ran out is not played (ONLINE-PROTOCOL §10).
    if (flagFallen(clock, at) === before.sideToMove) return timedOut(state, at)
    clock = clockAfterMove(clock, before.sideToMove, at)
  }
  const game = play(state.game, move)
  return {
    ...state,
    game,
    notation: [...state.notation, toMcn(before, move)],
    selected: null,
    promotion: null,
    transition: next(state, 'move', move),
    clock: game.outcome ? stopped(clock, now) : clock,
  }
}

/** Click or tap on a square: select a piece, play a move, or open the promotion choice. */
function clickSquare(state: GameState, square: Square, now?: number): GameState {
  if (state.game.outcome || state.promotion || computerToMove(state)) return state
  const position = currentPosition(state.game)
  const { legal } = analyze(position)
  if (state.selected !== null) {
    const from = state.selected
    const moves = legal.filter((move) => move.from === from && move.to === square)
    if (moves.length > 1) return { ...state, promotion: { from, to: square } } // only promotions share from/to
    const [move] = moves
    if (move) return withMove(state, move, now)
  }
  const piece = position.board[square]
  const selectable = piece?.color === position.sideToMove && legal.some((move) => move.from === square)
  return { ...state, selected: selectable && state.selected !== square ? square : null }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'square':
      return clickSquare(state, action.square, action.now)
    case 'promote': {
      if (!state.promotion) return state
      const { from, to } = state.promotion
      const move = analyze(currentPosition(state.game)).legal.find(
        (candidate) => candidate.from === from && candidate.to === to && candidate.promotion === action.piece,
      )
      return move ? withMove(state, move, action.now) : { ...state, promotion: null }
    }
    case 'cancel-promotion':
      return { ...state, promotion: null }
    case 'deselect':
      return { ...state, selected: null }
    case 'undo': {
      if (!canUndo(state)) return state
      let game = undo(state.game)
      // Against the computer, take back its reply too: Undo returns to the player's own turn.
      const human = state.opponent.kind === 'computer' ? state.opponent.human : null
      while (human && !game.outcome && game.moves.length > 0 && currentPosition(game).sideToMove !== human) {
        game = undo(game)
      }
      const { clock } = state
      const at = action.now ?? clock?.since ?? 0
      return {
        ...state,
        game,
        notation: state.notation.slice(0, game.moves.length),
        selected: null,
        promotion: null,
        drawDeclinedAt: null,
        transition: game.moves.length === state.game.moves.length ? state.transition : next(state, 'undo'),
        clock: clock && clockAfterUndo(clock, game.moves.length, currentPosition(game).sideToMove, at),
      }
    }
    case 'start':
      return {
        ...state,
        game: newGame(),
        notation: [],
        selected: null,
        promotion: null,
        scenario: null,
        opponent: action.opponent,
        // Against the computer the player's own side is at the bottom; between friends White starts there.
        flipped: action.opponent.kind === 'computer' && action.opponent.human === 'black',
        drawDeclinedAt: null,
        transition: next(state, 'reset'),
        clock:
          action.opponent.kind === 'friend' && action.timeControl
            ? newClock(action.timeControl, action.now ?? 0)
            : null,
      }
    case 'load':
      // A loaded position or scenario is explored by one person playing both sides (not online).
      return {
        ...state,
        game: action.game,
        notation: notationFor(action.game),
        selected: null,
        promotion: null,
        scenario: action.scenario,
        opponent: action.keepOpponent === true ? state.opponent : FRIEND,
        drawDeclinedAt: null,
        transition: next(state, 'reset'),
        clock: null,
      }
    case 'computer-move': {
      if (!computerToMove(state) || state.game.moves.length !== action.ply) return state
      const move = findMove(analyze(currentPosition(state.game)).legal, action.uci)
      return move ? withMove(state, move) : state
    }
    case 'draw-answer':
      if (state.game.outcome || state.game.moves.length !== action.ply) return state
      return action.accept
        ? { ...state, game: agreeDraw(state.game), selected: null }
        : { ...state, drawDeclinedAt: action.ply }
    case 'resign': {
      // Against the computer it is always the player who resigns, even while the computer thinks.
      const loser = state.opponent.kind === 'computer' ? state.opponent.human : currentPosition(state.game).sideToMove
      if (lateAt(state, action.now)) return timedOut(state, action.now)
      return { ...state, game: resign(state.game, loser), selected: null, clock: stopped(state.clock, action.now) }
    }
    case 'agree-draw':
      if (lateAt(state, action.now)) return timedOut(state, action.now)
      return { ...state, game: agreeDraw(state.game), selected: null, clock: stopped(state.clock, action.now) }
    case 'flip':
      return { ...state, flipped: !state.flipped }
    case 'timeout':
      return timedOut(state, action.now)
    case 'pause-clock':
      return state.clock?.running ? { ...state, clock: stopClock(state.clock, action.now) } : state
    case 'resume-clock':
      if (!state.clock || state.clock.running || state.game.outcome) return state
      return { ...state, clock: runClock(state.clock, currentPosition(state.game).sideToMove, action.now) }
  }
}
