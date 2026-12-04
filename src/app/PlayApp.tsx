import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  analyze,
  currentPosition,
  exportGame,
  legalMoves,
  newGame,
  parseMeanFen,
  toMeanFen,
  toUci,
  type Explanation,
  type GameRecord,
  type Outcome,
  type Square,
} from '../engine/index.ts'
import { Board, type BoardEnding } from '../components/Board.tsx'
import { Footer, TopBar } from '../components/Chrome.tsx'
import { Modal } from '../components/Modal.tsx'
import { PromotionDialog } from '../components/PromotionDialog.tsx'
import { RulesSummary } from '../components/RulesSummary.tsx'
import { ScenarioLab } from '../components/ScenarioLab.tsx'
import { NewGameDialog } from '../components/NewGameDialog.tsx'
import { ThemeDialog } from '../components/ThemeDialog.tsx'
import { PieceStyleContext } from '../components/pieces/pieceStyle.ts'
import { CapturedPieces, MoveList, StatusPanel } from '../components/SidePanel.tsx'
import { useAppearance } from './appearance.ts'
import { gameOverShown, newGameAfterFinished } from '../platform/ads.ts'
import { gameFinished } from '../platform/review.ts'
import { recordResult, resultFor, type Skill } from './autoLevel.ts'
import { useComputer } from './computer.ts'
import { endingBadges, endingTimeline } from './ending.ts'
import { canUndo, computerToMove, createState, gameReducer, type GameState } from './gameState.ts'
import { FRIEND, LEVEL_TEXT, computerColor, type Opponent } from './opponent.ts'
import { findScenario, type Scenario } from './scenarios.ts'
import {
  loadOpponent,
  loadPreferences,
  loadSavedGame,
  loadSkill,
  saveGameLocally,
  saveOpponent,
  savePreferences,
  saveSkill,
} from './storage.ts'
import { outcomeDetail, outcomeTitle, sideName } from './text.ts'
import { themeById } from './themes.ts'

type Dialog = 'none' | 'scenarios' | 'rules' | 'theme' | 'new-game' | 'resign' | 'draw'

/** What the New game dialog suggests for the computer the first time: the Auto difficulty (D-50). */
const DEFAULT_COMPUTER: Opponent = { kind: 'computer', level: 'nice', human: 'white', auto: true }

/**
 * The Auto record once the current game counts. Only a finished game against the computer counts,
 * and only when it is replaced by the next one, so Undo can still take a result back (D-50).
 */
function settledSkill(skill: Skill, game: GameRecord, opponent: Opponent): Skill {
  if (opponent.kind !== 'computer') return skill
  const result = resultFor(game.outcome, opponent.human)
  return result ? recordResult(skill, opponent.level, result) : skill
}

/**
 * /play/?new=computer|friend|choose (from the welcome page or the tutorial) opens the New game
 * dialog with that choice made; anything but "friend" suggests the computer.
 */
function requestedChoice(current: Opponent): Opponent | null {
  const value = new URLSearchParams(window.location.search).get('new')
  if (value === null) return null
  if (value === 'friend') return FRIEND
  return current.kind === 'computer' ? current : DEFAULT_COMPUTER
}

interface HoverHint {
  readonly selected: Square | null
  readonly ply: number
  readonly explanation: Explanation | null
}

/** matchMedia is missing in some environments (and in jsdom), whatever the DOM types say. */
function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** A deep link (/play/?scenario=id) wins over the saved game; otherwise resume or start fresh. */
function initialState(): GameState {
  const preferences = loadPreferences()
  const requested = new URLSearchParams(window.location.search).get('scenario')
  const scenario = requested ? findScenario(requested) : undefined
  if (scenario) {
    const parsed = parseMeanFen(scenario.fen)
    if (parsed.ok) return createState(newGame(parsed.position), { ...preferences, scenario })
  }
  return createState(loadSavedGame() ?? newGame(), { ...preferences, opponent: loadOpponent() })
}

export function PlayApp() {
  const [state, dispatch] = useReducer(gameReducer, undefined, initialState)
  const [appearance, setAppearance] = useAppearance()
  const [requested] = useState(() => requestedChoice(state.opponent))
  const [dialog, setDialog] = useState<Dialog>(requested ? 'new-game' : 'none')
  // The hovered target's explanation, tied to the selection and ply it was computed for.
  const [hover, setHover] = useState<HoverHint | null>(null)
  // The result dialog is derived: it shows for an ending until the player dismisses that ending.
  const [dismissedOutcome, setDismissedOutcome] = useState<Outcome | null>(null)
  // What the New game dialog preselects: the current opponent, or what the link asked for.
  const [newGameChoice, setNewGameChoice] = useState<Opponent>(requested ?? state.opponent)
  const [skill, setSkill] = useState(loadSkill)
  // A game that was already over when the page opened has no final move to watch (D-52).
  const [reopenedOutcome] = useState(() => state.game.outcome)
  // How far the ending has got: badges on the kings, then the result box (D-52).
  const [endingStage, setEndingStage] = useState<{ readonly outcome: Outcome; readonly stage: 'badges' | 'result' } | null>(
    null,
  )
  const playArea = useRef<HTMLElement>(null)
  const computer = useComputer()

  const { game, opponent } = state
  const settled = useMemo(() => settledSkill(skill, game, opponent), [skill, game, opponent])
  const motionOn = appearance.animations && !prefersReducedMotion()
  const lastPlayed = game.moves.at(-1) ?? null
  const timeline = useMemo(
    () =>
      game.outcome
        ? endingTimeline(game.outcome, lastPlayed, { animate: motionOn, live: game.outcome !== reopenedOutcome })
        : null,
    [game.outcome, lastPlayed, motionOn, reopenedOutcome],
  )
  const position = currentPosition(game)
  const analysis = useMemo(() => analyze(position), [position])
  const lastMove = game.moves.at(-1) ?? null
  const over = game.outcome !== null
  const thinking = computerToMove(state)
  const level = opponent.kind === 'computer' ? opponent.level : null
  const hint = hover?.selected === state.selected && hover.ply === game.moves.length ? hover.explanation : null
  const notice =
    !over && state.drawDeclinedAt === game.moves.length ? 'The computer declines your draw offer.' : null

  useEffect(() => {
    saveGameLocally(game)
  }, [game])
  // The final move plays out, then the badges, then the result box (D-52).
  useEffect(() => {
    const outcome = game.outcome
    if (!outcome || !timeline) return
    const timers = [
      setTimeout(() => setEndingStage({ outcome, stage: 'badges' }), timeline.badgesAt),
      setTimeout(() => setEndingStage({ outcome, stage: 'result' }), timeline.resultAt),
    ]
    return () => {
      timers.forEach(clearTimeout)
    }
  }, [game.outcome, timeline])
  useEffect(() => {
    savePreferences({ flipped: state.flipped })
  }, [state.flipped])
  useEffect(() => {
    saveOpponent(opponent)
  }, [opponent])

  // The computer's turn: ask it for a move (in a Web Worker) and play it, unless the game moved on.
  useEffect(() => {
    if (!thinking || level === null) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const ply = game.moves.length
    const started = performance.now()
    const deliver = (uci: string): void => {
      const wait = Math.max(0, computer.minimumThinkingTime - (performance.now() - started))
      timer = setTimeout(() => {
        if (active) dispatch({ type: 'computer-move', uci, ply })
      }, wait)
    }
    computer
      .move({
        start: toMeanFen(game.start),
        moves: game.moves.map(toUci),
        level,
        seed: Math.floor(Math.random() * 2 ** 31),
      })
      .then((reply) => {
        if (active) deliver(reply.move)
      })
      .catch((error: unknown) => {
        if (!active) return
        // Never leave the player waiting forever: play any legal move, and say why in the console.
        console.error('The computer could not choose a move.', error)
        const fallback = legalMoves(currentPosition(game))[0]
        if (fallback) deliver(toUci(fallback))
      })
    return () => {
      active = false
      if (timer !== undefined) clearTimeout(timer)
      computer.cancel()
    }
  }, [thinking, level, game, computer])
  useEffect(() => {
    // A deep link is consumed once; a reload then resumes the game being played.
    const params = new URLSearchParams(window.location.search)
    if (params.has('scenario') || params.has('new')) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  function showBoard(): void {
    const area = playArea.current
    if (!area) return
    if (typeof area.scrollIntoView === 'function') {
      area.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    }
    area.querySelector<HTMLButtonElement>('.square[tabindex="0"]')?.focus({ preventScroll: true })
  }

  /** The current game is being replaced: a finished game against the computer now counts for Auto. */
  function settleSkill(): void {
    if (settled === skill) return
    saveSkill(settled)
    setSkill(settled)
  }

  function load(next: GameRecord, scenario: Scenario | null): void {
    settleSkill()
    dispatch({ type: 'load', game: next, scenario })
    setDialog('none')
    setHover(null)
    showBoard()
  }

  function start(next: Opponent): void {
    settleSkill()
    // In the app, starting over after a finished game is the only moment a full-screen ad may show.
    if (game.outcome !== null) newGameAfterFinished()
    // An Auto game takes its level from the record, including the game just finished.
    const chosen = next.kind === 'computer' && next.auto === true ? { ...next, level: settled.level } : next
    dispatch({ type: 'start', opponent: chosen })
    setDialog('none')
    setHover(null)
    showBoard()
  }

  function openNewGame(choice: Opponent): void {
    setNewGameChoice(choice)
    setDialog('new-game')
  }

  /** Against the computer a draw is offered and may be declined; between friends it is agreed. */
  function drawGame(): void {
    setDialog('none')
    const color = computerColor(opponent)
    if (color === null) {
      dispatch({ type: 'agree-draw' })
      return
    }
    const ply = game.moves.length
    computer
      .acceptsDraw({ start: toMeanFen(game.start), moves: game.moves.map(toUci) }, color)
      .then((accept) => {
        dispatch({ type: 'draw-answer', accept, ply })
      })
      .catch(() => {
        dispatch({ type: 'draw-answer', accept: false, ply })
      })
  }

  const reached = game.outcome !== null && endingStage?.outcome === game.outcome ? endingStage.stage : null
  const showResult =
    game.outcome !== null && reached === 'result' && game.outcome !== dismissedOutcome && dialog === 'none'
  // In the app: the result box has opened on an ending the player just watched. The moment for the
  // rate-us prompt (MOBILE-BLUEPRINT §5.13), and to load the full-screen ad the next game may show.
  const reported = useRef<Outcome | null>(reopenedOutcome)
  useEffect(() => {
    const outcome = game.outcome
    if (!showResult || !outcome || reported.current === outcome) return
    reported.current = outcome
    gameOverShown()
    gameFinished(opponent.kind === 'computer' && resultFor(outcome, opponent.human) === 'win')
  }, [showResult, game.outcome, opponent])
  const ending: BoardEnding | null =
    game.outcome && timeline
      ? {
          key: `${game.moves.length}-${game.outcome.kind}`,
          badges: endingBadges(game.outcome, position, lastPlayed),
          delayMs: timeline.badgesAt,
        }
      : null
  const lastNotation = state.notation.at(-1) ?? ''
  const announcement = game.outcome
    ? `${outcomeTitle(game.outcome, opponent)}.`
    : opponent.kind === 'friend'
      ? `${lastMove ? `${lastNotation}. ` : ''}${sideName(position.sideToMove)} to move.`
      : thinking
        ? `${lastMove ? `${lastNotation}. ` : ''}The computer is thinking.`
        : `${lastMove ? `The computer played ${lastNotation}. ` : ''}Your move.`

  return (
    <PieceStyleContext value={themeById(appearance.theme).pieceStyle}>
      <TopBar current="play" onTheme={() => setDialog('theme')} />
      <main id="main">
        <h1 className="sr-only">Play Mean Chess</h1>
        <section className="play" aria-label="Game" ref={playArea}>
          <div className="play__board">
            {state.scenario && (
              <div className="card scenario-card">
                <p className="card__eyebrow">Scenario · {state.scenario.group}</p>
                <h2 className="card__title">{state.scenario.title}</h2>
                <p>{state.scenario.prompt}</p>
              </div>
            )}
            <Board
              position={position}
              analysis={analysis}
              selected={state.selected}
              lastMove={lastMove}
              flipped={state.flipped}
              interactive={!over && !thinking}
              transition={state.transition}
              animate={appearance.animations}
              ending={ending}
              onSquare={(square) => {
                dispatch({ type: 'square', square })
              }}
              onDeselect={() => {
                dispatch({ type: 'deselect' })
              }}
              onHint={(explanation) => {
                setHover({ selected: state.selected, ply: game.moves.length, explanation })
              }}
            />
            <p className="sr-only" aria-live="polite">
              {announcement}
            </p>
          </div>

          <aside className="play__panel" aria-label="Game panel">
            <StatusPanel
              game={game}
              analysis={analysis}
              sideToMove={position.sideToMove}
              hint={hint}
              opponent={opponent}
              thinking={thinking}
              notice={notice}
              resultShown={reached !== null}
            />
            <div className="card controls" role="group" aria-label="Game controls">
              <button type="button" className="button" onClick={() => openNewGame(opponent)}>
                New game
              </button>
              <button
                type="button"
                className="button"
                disabled={!canUndo(state)}
                onClick={() => {
                  dispatch({ type: 'undo' })
                }}
              >
                Undo
              </button>
              <button type="button" className="button" onClick={() => dispatch({ type: 'flip' })}>
                Flip board
              </button>
              <button type="button" className="button" disabled={over || thinking} onClick={() => setDialog('draw')}>
                Draw
              </button>
              <button type="button" className="button" disabled={over} onClick={() => setDialog('resign')}>
                Resign
              </button>
              <button type="button" className="button" onClick={() => setDialog('scenarios')}>
                Scenarios
              </button>
              <button type="button" className="button" onClick={() => setDialog('rules')}>
                Rules
              </button>
            </div>
            <MoveList game={game} notation={state.notation} />
            <CapturedPieces game={game} />
          </aside>
        </section>
      </main>
      <Footer />

      {state.promotion && (
        <PromotionDialog
          color={position.sideToMove}
          onChoose={(piece) => dispatch({ type: 'promote', piece })}
          onCancel={() => dispatch({ type: 'cancel-promotion' })}
        />
      )}
      {dialog === 'scenarios' && (
        <ScenarioLab
          currentFen={toMeanFen(position)}
          savedGame={exportGame(game)}
          onLoad={load}
          onClose={() => setDialog('none')}
        />
      )}
      {dialog === 'rules' && <RulesSummary onClose={() => setDialog('none')} />}
      {dialog === 'theme' && (
        <ThemeDialog appearance={appearance} onChange={setAppearance} onClose={() => setDialog('none')} />
      )}
      {dialog === 'new-game' && (
        <NewGameDialog
          initial={newGameChoice}
          autoLevel={settled.level}
          replacing={game.moves.length > 0 && !over}
          onStart={start}
          onClose={() => setDialog('none')}
        />
      )}
      {dialog === 'resign' && (
        <Confirm
          title={opponent.kind === 'computer' ? 'Resign this game?' : `Resign as ${sideName(position.sideToMove)}?`}
          text={`${
            opponent.kind === 'computer'
              ? 'The computer'
              : sideName(position.sideToMove === 'white' ? 'black' : 'white')
          } will be declared the winner. Undo can take it back.`}
          confirm="Resign"
          onConfirm={() => {
            dispatch({ type: 'resign' })
            setDialog('none')
          }}
          onCancel={() => setDialog('none')}
        />
      )}
      {dialog === 'draw' && (
        <Confirm
          title={opponent.kind === 'computer' ? 'Offer a draw?' : 'Agree to a draw?'}
          text={
            opponent.kind === 'computer'
              ? 'The computer accepts only when it thinks it is losing.'
              : 'Both players agree to end the game as a draw. Undo can take it back.'
          }
          confirm={opponent.kind === 'computer' ? 'Offer a draw' : 'Agree to a draw'}
          onConfirm={drawGame}
          onCancel={() => setDialog('none')}
        />
      )}
      {showResult && (
        <Modal title={outcomeTitle(game.outcome, opponent)} onClose={() => setDismissedOutcome(game.outcome)}>
          <p>{outcomeDetail(game.outcome, opponent)}</p>
          {opponent.kind === 'computer' && opponent.auto === true && settled.level !== opponent.level && (
            <p className="muted">Auto difficulty: your next game is {LEVEL_TEXT[settled.level].name}.</p>
          )}
          <div className="row">
            <button type="button" className="button button--primary" onClick={() => start(opponent)}>
              Play again
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                dispatch({ type: 'undo' })
              }}
            >
              Undo last move
            </button>
            <button type="button" className="button" onClick={() => setDismissedOutcome(game.outcome)}>
              View the board
            </button>
          </div>
        </Modal>
      )}
    </PieceStyleContext>
  )
}

function Confirm({
  title,
  text,
  confirm,
  onConfirm,
  onCancel,
}: {
  readonly title: string
  readonly text: string
  readonly confirm: string
  readonly onConfirm: () => void
  readonly onCancel: () => void
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{text}</p>
      <div className="row">
        <button type="button" className="button button--primary" onClick={onConfirm}>
          {confirm}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Modal>
  )
}
