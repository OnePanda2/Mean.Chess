import { useEffect, useRef } from 'react'
import {
  TIER_NAMES,
  type Color,
  type Explanation,
  type GameRecord,
  type PositionAnalysis,
} from '../engine/index.ts'
import { LEVEL_TEXT, type Opponent } from '../app/opponent.ts'
import { outcomeDetail, outcomeTitle, sideName, statusOf } from '../app/text.ts'

const tierText = (tier: PositionAnalysis['activeTiers'][Color]): string => (tier === null ? 'nothing' : TIER_NAMES[tier])

/** Whose turn it is, and what the player should know about their own king. */
function turnAndStatus(game: GameRecord, analysis: PositionAnalysis, sideToMove: Color, opponent: Opponent) {
  const yourTurn = opponent.kind === 'friend' || opponent.human === sideToMove
  // Status messages speak to the player about their own king, so only on their turn.
  const status = game.outcome || !yourTurn ? null : statusOf(analysis)
  const turn = game.outcome
    ? 'Game over'
    : opponent.kind === 'friend'
      ? `${sideName(sideToMove)} to move`
      : yourTurn
        ? 'Your move'
        : 'The computer is thinking'
  return { turn, status }
}

/**
 * The phone's one line under the board (D-59): a warning about the player's king, a message from the
 * computer or the hovered move's explanation when there is one. Whose turn it is shows on the player
 * bars, as in other chess apps, so otherwise the line stays empty (D-60).
 */
export function StatusLine({
  game,
  analysis,
  sideToMove,
  hint,
  opponent,
  notice,
}: {
  readonly game: GameRecord
  readonly analysis: PositionAnalysis
  readonly sideToMove: Color
  readonly hint: Explanation | null
  readonly opponent: Opponent
  readonly notice: string | null
}) {
  const { status } = turnAndStatus(game, analysis, sideToMove, opponent)
  const message = status ?? (hint ? { tone: 'hint', title: hint.title, detail: hint.detail } : null)
  if (message) {
    return (
      <div className={`banner banner--${message.tone} status-line`}>
        <strong>{message.title}</strong>
        <span>{message.detail}</span>
      </div>
    )
  }
  return notice ? <p className="status-line status-line--turn">{notice}</p> : null
}

export function StatusPanel({
  game,
  analysis,
  sideToMove,
  hint,
  opponent,
  thinking,
  notice,
  resultShown = true,
}: {
  readonly game: GameRecord
  readonly analysis: PositionAnalysis
  readonly sideToMove: Color
  readonly hint: Explanation | null
  readonly opponent: Opponent
  /** The computer is choosing its move. */
  readonly thinking: boolean
  /** The result banner waits until the final move has played out (D-52). */
  readonly resultShown?: boolean
  /** A short message from the computer, such as a declined draw offer. */
  readonly notice: string | null
}) {
  const { turn, status } = turnAndStatus(game, analysis, sideToMove, opponent)
  return (
    <section className="card status-card" aria-label="Game status">
      <p className="turn">
        <span className={`turn__disc turn__disc--${game.outcome ? 'over' : sideToMove}`} aria-hidden="true" />
        {turn}
        {thinking && (
          <span className="thinking" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        )}
      </p>
      {opponent.kind === 'computer' && (
        <p className="matchup">
          You play {sideName(opponent.human)} against the computer: <strong>{LEVEL_TEXT[opponent.level].name}</strong>
          {opponent.auto === true && ' (Auto)'}
        </p>
      )}
      {game.outcome && resultShown && (
        <div className="banner banner--result">
          <strong>{outcomeTitle(game.outcome, opponent)}</strong>
          <span>{outcomeDetail(game.outcome, opponent)}</span>
        </div>
      )}
      {notice && (
        <div className="banner">
          <span>{notice}</span>
        </div>
      )}
      {status && (
        <div className={`banner banner--${status.tone}`}>
          <strong>{status.title}</strong>
          <span>{status.detail}</span>
        </div>
      )}
      {hint && (
        <div className="banner banner--hint">
          <strong>{hint.title}</strong>
          <span>{hint.detail}</span>
        </div>
      )}
      <dl className="tiers">
        <div>
          <dt>White may sacrifice</dt>
          <dd>{tierText(analysis.activeTiers.white)}</dd>
        </div>
        <div>
          <dt>Black may sacrifice</dt>
          <dd>{tierText(analysis.activeTiers.black)}</dd>
        </div>
      </dl>
    </section>
  )
}

interface MoveCell {
  readonly text: string
  /** The number of moves played once this one is: the position it leads to. */
  readonly ply: number
}

/**
 * Moves in Mean Chess Notation, two per row, numbered from the game's start. With `onSelect`, each
 * move is a button that shows the position after it, and `shown` marks the one on the board (D-59).
 */
export function MoveList({
  game,
  notation,
  shown,
  onSelect,
}: {
  readonly game: GameRecord
  readonly notation: readonly string[]
  readonly shown?: number
  readonly onSelect?: (ply: number) => void
}) {
  const rows: { number: number; white: MoveCell | null; black: MoveCell | null }[] = []
  const cell = (index: number): MoveCell | null => {
    const text = notation[index]
    return text === undefined ? null : { text, ply: index + 1 }
  }
  let number = game.start.fullmoveNumber
  let index = 0
  if (game.start.sideToMove === 'black' && notation.length > 0) {
    rows.push({ number, white: null, black: cell(0) })
    number++
    index = 1
  }
  for (; index < notation.length; index += 2) {
    rows.push({ number, white: cell(index), black: cell(index + 1) })
    number++
  }
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    // Keep the move on the board in view as the game goes on, or as the player steps through it.
    // Only the list scrolls (scrollIntoView would scroll the page too).
    const box = list.current
    const current = box?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!box || !current) return
    const top = current.offsetTop
    const bottom = top + current.offsetHeight
    if (top < box.scrollTop) box.scrollTop = top
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
  }, [shown, notation.length])
  const move = (item: MoveCell | null, empty: string) => {
    if (!item) return <span className="move-list__move">{empty}</span>
    const current = item.ply === shown
    if (!onSelect) {
      return (
        <span className={`move-list__move${current ? ' move-list__move--shown' : ''}`} aria-current={current ? 'step' : undefined}>
          {item.text}
        </span>
      )
    }
    return (
      <button
        type="button"
        className={`move-list__move move-list__move--button${current ? ' move-list__move--shown' : ''}`}
        aria-current={current ? 'step' : undefined}
        onClick={() => {
          onSelect(item.ply)
        }}
      >
        {item.text}
      </button>
    )
  }
  return (
    <section className="card moves-card" aria-label="Moves">
      <h2 className="card__title">
        Moves <span className="card__subtitle">Mean Chess notation</span>
      </h2>
      {rows.length === 0 ? (
        <p className="muted">No moves yet.</p>
      ) : (
        <ol className="move-list" ref={list}>
          {rows.map((row) => (
            <li key={row.number}>
              <span className="move-list__number">{row.number}.</span>
              {move(row.white, '…')}
              {move(row.black, '')}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
