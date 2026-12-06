import {
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  analyze,
  currentPosition,
  endedByMove,
  exportGame,
  findMove,
  legalMoves,
  newGame,
  parseMeanFen,
  pieceName,
  squareName,
  toMeanFen,
  toUci,
  type Color,
  type Explanation,
  type GameRecord,
  type Move,
  type Outcome,
  type Square,
} from '../engine/index.ts'
import { Board, type BoardEnding } from '../components/Board.tsx'
import { Footer, TopBar } from '../components/Chrome.tsx'
import { Modal } from '../components/Modal.tsx'
import { PromotionDialog } from '../components/PromotionDialog.tsx'
import { RulesSummary } from '../components/RulesSummary.tsx'
import { ScenarioLab } from '../components/ScenarioLab.tsx'
import { FriendGameDialog } from '../components/FriendGameDialog.tsx'
import { NewGameDialog } from '../components/NewGameDialog.tsx'
import { ThemeDialog } from '../components/ThemeDialog.tsx'
import { PieceStyleContext } from '../components/pieces/pieceStyle.ts'
import { BulbIcon, ChevronIcon, FlagIcon, MenuIcon, PlusIcon, UndoIcon } from '../components/Icons.tsx'
import { PlayerBar } from '../components/PlayerBar.tsx'
import { MoveList, StatusLine, StatusPanel } from '../components/SidePanel.tsx'
import { useAppearance } from './appearance.ts'
import { count } from './counters.ts'
import { endEvent, lineFor, moveEvent, type ChatterEvent } from './chatter.ts'
import { gameOverShown, newGameAfterFinished } from '../platform/ads.ts'
import { setBackHandler } from '../platform/index.ts'
import { gameFinished } from '../platform/review.ts'
import { recordResult, resultFor, type Skill } from './autoLevel.ts'
import { useComputer } from './computer.ts'
import { endingBadges, endingTimeline } from './ending.ts'
import { canUndo, computerToMove, createState, gameReducer, type GameState, type Transition } from './gameState.ts'
import { useHistory } from './history.ts'
import { materialLead, spoilsOf } from './material.ts'
import { FRIEND, LEVEL_TEXT, computerColor, type Opponent } from './opponent.ts'
import type { Level } from '../ai/levels.ts'
import { flagAt, stopClock, type TimeControl } from '../online/clock.ts'
import { findScenario, type Scenario } from './scenarios.ts'
import {
  DEFAULT_TIME_CONTROL,
  loadClock,
  loadOpponent,
  loadPreferences,
  loadSavedGame,
  loadSkill,
  loadTimeControl,
  saveClock,
  saveGameLocally,
  saveOpponent,
  savePreferences,
  saveSkill,
  saveTimeControl,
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

/** How long the computer's speech bubble stays (D-60). */
const SPEECH_MS = 4_000

/** A hint asked for in one position of the game, and the move it found (null while it looks). */
interface HintAsk {
  readonly game: GameRecord
  readonly move: Move | null
}

/** Below this width the game fills one screen and the panel becomes the Options sheet (D-59). */
const COMPACT = '(max-width: 999.98px)'

function matches(query: string): boolean {
  try {
    return window.matchMedia(query).matches
  } catch {
    return false
  }
}

/** Whether the page is laid out for a phone (layout.css uses the same width). */
function useCompact(): boolean {
  const [compact, setCompact] = useState(() => matches(COMPACT))
  useEffect(() => {
    let list: MediaQueryList
    try {
      list = window.matchMedia(COMPACT)
    } catch {
      return
    }
    const update = (): void => {
      setCompact(list.matches)
    }
    list.addEventListener('change', update)
    return () => {
      list.removeEventListener('change', update)
    }
  }, [])
  return compact
}

/** Who sits behind each side of the board, as the bars above and below it name them. */
function seat(color: Color, opponent: Opponent): { readonly name: string; readonly detail: string | null } {
  if (opponent.kind !== 'computer') return { name: sideName(color), detail: null }
  if (color === opponent.human) return { name: 'You', detail: null }
  return { name: 'Computer', detail: `${LEVEL_TEXT[opponent.level].name}${opponent.auto === true ? ' · Auto' : ''}` }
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
  const game = loadSavedGame() ?? newGame()
  const opponent = loadOpponent()
  // A timed game between friends: its clock waits until the page shows the game (D-67).
  const clock = opponent.kind === 'friend' ? loadClock(game.moves.length) : null
  return createState(game, { ...preferences, opponent, clock })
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
  const optionsButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const computer = useComputer()
  const compact = useCompact()
  // The Options sheet: the side panel, opened over the game on phones (D-59).
  const [sheet, setSheet] = useState(false)
  const sheetOpen = compact && sheet
  // A hint (D-60): asked for in one position, shown on the board until the game moves on.
  const [hintAsk, setHintAsk] = useState<HintAsk | null>(null)
  // What the computer last said (D-60).
  const [speech, setSpeech] = useState<{ readonly key: number; readonly text: string } | null>(null)
  const spoken = useRef(0)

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
  // ‹ and › look back through the game; the game itself goes on unchanged (D-59).
  const history = useHistory(game, state.transition)
  const shown = history.position
  const shownAnalysis = useMemo(() => (shown === position ? analysis : analyze(shown)), [shown, position, analysis])
  const spoils = useMemo(() => spoilsOf(game, history.ply), [game, history.ply])
  const lastMove = game.moves.at(-1) ?? null
  const over = game.outcome !== null
  const thinking = computerToMove(state)
  const level = opponent.kind === 'computer' ? opponent.level : null
  const hint = hover?.selected === state.selected && hover.ply === game.moves.length ? hover.explanation : null
  const notice =
    !over && state.drawDeclinedAt === game.moves.length ? 'The computer declines your draw offer.' : null
  const hinting = hintAsk !== null && hintAsk.game === game && hintAsk.move === null
  const suggestion = hintAsk !== null && hintAsk.game === game ? hintAsk.move : null
  const yourTurn = opponent.kind === 'computer' && position.sideToMove === opponent.human
  const canHint = yourTurn && !over && !thinking && !hinting && suggestion === null
  // Two friends face to face, the device between them (D-67): the board stays still and the pieces
  // turn to face whoever moves next. Once a move ends the game they stay facing the one who made it.
  // Not for scenarios, which one person explores from a fixed side.
  const sharing = opponent.kind === 'friend' && state.scenario === null
  const endingMove = game.outcome && endedByMove(game.outcome) ? lastPlayed : null
  const facing: Color | null = sharing ? (endingMove?.piece.color ?? position.sideToMove) : null
  const { flipped, clock } = state
  // The time the friends chose last, offered again.
  const [timeControl, setTimeControl] = useState(() => loadTimeControl() ?? DEFAULT_TIME_CONTROL)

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
  useEffect(() => {
    saveClock(clock)
  }, [clock])
  // The time of the side to move runs out: the game ends there, even if nobody touches the board.
  useEffect(() => {
    const at = clock && flagAt(clock)
    if (at === null) return
    const timer = setTimeout(() => {
      // A timer never fires early; the time is up.
      dispatch({ type: 'timeout', now: Math.max(Date.now(), at) })
    }, at - Date.now())
    return () => {
      clearTimeout(timer)
    }
  }, [clock])
  // The clock stops while the page is hidden or closed, and runs again when the game is in view.
  const onVisibility = useEffectEvent((hidden: boolean): void => {
    const now = Date.now()
    // Saved at once: the page may be on its way out before React saves it.
    if (hidden && clock) saveClock(stopClock(clock, now))
    dispatch({ type: hidden ? 'pause-clock' : 'resume-clock', now })
  })
  useEffect(() => {
    const update = (): void => {
      onVisibility(document.visibilityState === 'hidden')
    }
    const leave = (): void => {
      onVisibility(true)
    }
    update()
    document.addEventListener('visibilitychange', update)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pagehide', leave)
    }
  }, [])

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
  // The computer's speech bubble fades after a few seconds (D-60).
  useEffect(() => {
    if (!speech) return
    const timer = setTimeout(() => {
      setSpeech(null)
    }, SPEECH_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [speech])
  // It reacts to the big moments of the game: checks, kings eating their own, pieces taken, undo.
  const heard = useRef(state.transition.id)
  const onTransition = useEffectEvent((transition: Transition): void => {
    if (transition.id === heard.current) return
    heard.current = transition.id
    const color = computerColor(opponent)
    if (color === null || game.outcome) return
    if (transition.kind === 'undo') speak('undo')
    else if (transition.kind === 'move' && transition.move) {
      const event = moveEvent(transition.move, color, analysis.inCheck)
      if (event) speak(event)
    }
  })
  useEffect(() => {
    onTransition(state.transition)
  }, [state.transition])
  // A game left unfinished and opened again: the computer notices.
  const onOpen = useEffectEvent((): void => {
    if (requested || state.scenario || game.outcome || game.moves.length === 0) return
    speak('resume')
  })
  useEffect(() => {
    const timer = setTimeout(() => {
      onOpen()
    }, 600)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  // Phones: the game fills the screen and never scrolls away (layout.css, D-59).
  useEffect(() => {
    document.documentElement.classList.add('game-screen')
    return () => {
      document.documentElement.classList.remove('game-screen')
    }
  }, [])
  // Android's back button during a game is an attempt to resign: it asks first (D-59).
  const onBack = useEffectEvent((): boolean => {
    if (sheetOpen) {
      setSheet(false)
      return true
    }
    if (dialog !== 'none' || game.outcome !== null || game.moves.length === 0) return false
    setDialog('resign')
    return true
  })
  useEffect(() => {
    setBackHandler(() => onBack())
    return () => {
      setBackHandler(null)
    }
  }, [])
  // The arrow keys step through the game too, unless a field or a dialog needs them.
  const onArrow = useEffectEvent((event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    // The board takes them when the keyboard brought the focus there (Board.tsx).
    const target = event.target
    if (target instanceof Element && target.closest('input, textarea, select')) return
    if (document.querySelector('[role="dialog"]')) return
    event.preventDefault()
    if (event.key === 'ArrowLeft') stepBack()
    else history.forward()
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      onArrow(event)
    }
    document.addEventListener('keydown', listener)
    return () => {
      document.removeEventListener('keydown', listener)
    }
  }, [])
  // The sheet takes the focus while open and gives it back to the Options button.
  useEffect(() => {
    if (!sheetOpen) return
    const button = optionsButton.current
    panel.current?.querySelector<HTMLElement>('button, [href]')?.focus({ preventScroll: true })
    return () => {
      button?.focus({ preventScroll: true })
    }
  }, [sheetOpen])
  useEffect(() => {
    // A deep link is consumed once; a reload then resumes the game being played.
    const params = new URLSearchParams(window.location.search)
    if (params.has('scenario') || params.has('new')) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  /** The computer says a line (D-60), unless the player turned that off or plays a friend. */
  function speak(
    event: ChatterEvent,
    level: Level | null = opponent.kind === 'computer' ? opponent.level : null,
  ): void {
    if (level === null || !appearance.chatter) return
    spoken.current += 1
    setSpeech({ key: spoken.current, text: lineFor(level, event, Math.floor(Math.random() * 1_000)) })
  }

  /** The computer suggests a move for the player (D-60): its two squares are marked on the board. */
  function askHint(): void {
    if (!canHint) return
    history.toLive()
    if (state.selected !== null) dispatch({ type: 'deselect' })
    const asked = game
    setHintAsk({ game: asked, move: null })
    const forget = (): void => {
      setHintAsk((current) => (current?.game === asked ? null : current))
    }
    computer
      .move({ start: toMeanFen(asked.start), moves: asked.moves.map(toUci), level: 'ruthless', seed: 1 })
      .then((reply) => {
        const move = findMove(legalMoves(currentPosition(asked)), reply.move)
        if (!move) {
          forget()
          return
        }
        setHintAsk((current) => (current?.game === asked ? { game: asked, move } : current))
        speak('hint')
      })
      .catch(forget)
  }

  function undoMove(): void {
    dispatch({ type: 'undo', now: Date.now() })
  }

  /** One move back. A piece picked up in the game is put down first. */
  function stepBack(): void {
    if (state.selected !== null) dispatch({ type: 'deselect' })
    history.back()
  }

  function closeSheetOnEscape(event: ReactKeyboardEvent): void {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    setSheet(false)
  }

  /** A choice in the Options sheet closes it, so the board is in view again. */
  function fromSheet(action: () => void): () => void {
    return () => {
      setSheet(false)
      action()
    }
  }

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

  /** A new game. Between friends, `control` is the time each player has (D-67); null for none. */
  function start(next: Opponent, control: TimeControl | null = null): void {
    if (next.kind === 'friend' && control) {
      saveTimeControl(control)
      setTimeControl(control)
    }
    settleSkill()
    // In the app, starting over after a finished game is the only moment a full-screen ad may show.
    if (game.outcome !== null) newGameAfterFinished()
    // An Auto game takes its level from the record, including the game just finished.
    const chosen = next.kind === 'computer' && next.auto === true ? { ...next, level: settled.level } : next
    dispatch({ type: 'start', opponent: chosen, timeControl: control, now: Date.now() })
    count(chosen.kind === 'computer' ? 'computer-game-started' : 'friend-game-started')
    speak('start', chosen.kind === 'computer' ? chosen.level : null)
    setDialog('none')
    setHover(null)
    showBoard()
  }

  /** The same again: the same opponent and, between friends, the same time. */
  function playAgain(): void {
    start(opponent, clock?.control ?? null)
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
      dispatch({ type: 'agree-draw', now: Date.now() })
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
  const endSaid = useRef<Outcome | null>(reopenedOutcome)
  const onEnding = useEffectEvent((outcome: Outcome): void => {
    if (endSaid.current === outcome) return
    endSaid.current = outcome
    const color = computerColor(opponent)
    if (color !== null) speak(endEvent(outcome, color))
  })
  useEffect(() => {
    if (game.outcome && reached !== null) onEnding(game.outcome)
  }, [game.outcome, reached])
  const ending: BoardEnding | null =
    game.outcome && timeline
      ? {
          key: `${game.moves.length}-${game.outcome.kind}`,
          badges: endingBadges(game.outcome, position, lastPlayed),
          delayMs: timeline.badgesAt,
        }
      : null
  const lastNotation = state.notation.at(-1) ?? ''
  const looking =
    history.ply === 0 ? 'the starting position' : `after move ${String(history.ply)} of ${String(game.moves.length)}`
  const played = lastMove ? `${lastNotation}. ` : ''
  const announcement = !history.live
    ? `Looking back: ${looking}.`
    : suggestion
      ? `Hint: the ${pieceName(suggestion.piece)} from ${squareName(suggestion.from)} to ${squareName(suggestion.to)}.`
      : game.outcome
        ? `${outcomeTitle(game.outcome, opponent)}.`
        : opponent.kind === 'friend'
          ? `${played}${sideName(position.sideToMove)} to move.`
          : thinking
            ? `${played}The computer is thinking.`
            : `${lastMove ? `The computer played ${lastNotation}. ` : ''}Your move.`

  const topColor: Color = flipped ? 'white' : 'black'
  const bottomColor: Color = flipped ? 'black' : 'white'
  const thinkingColor = thinking ? computerColor(opponent) : null
  const bar = (color: Color, place: 'top' | 'bottom') => {
    const { name, detail } = seat(color, opponent)
    return (
      <PlayerBar
        color={color}
        place={place}
        name={name}
        detail={detail}
        spoils={spoils[color]}
        lead={materialLead(shown, color)}
        toMove={!over && position.sideToMove === color}
        thinking={thinkingColor === color}
        speech={appearance.chatter && color === computerColor(opponent) ? speech : null}
        across={sharing && place === 'top'}
        clock={clock}
      />
    )
  }

  return (
    <PieceStyleContext value={themeById(appearance.theme).pieceStyle}>
      <div className="play-page">
        <TopBar current="play" onTheme={() => setDialog('theme')} game={compact} />
        <main id="main" className="play-main">
          <h1 className="sr-only">Play Mean Chess</h1>
          <section className="play" aria-label="Game" ref={playArea}>
            <div className="play__board">
              {bar(topColor, 'top')}
              {/* While looking back, a tap on the board returns to the game. */}
              <div className="play__frame" onClick={history.live ? undefined : history.toLive}>
                <Board
                  position={shown}
                  analysis={shownAnalysis}
                  selected={history.live ? state.selected : null}
                  lastMove={history.lastMove}
                  flipped={flipped}
                  facing={facing}
                  interactive={history.live && !over && !thinking && !hinting}
                  transition={history.transition}
                  animate={appearance.animations}
                  ending={history.live ? ending : null}
                  suggestion={history.live ? suggestion : null}
                  onSquare={(square) => {
                    dispatch({ type: 'square', square, now: Date.now() })
                  }}
                  onDeselect={() => {
                    dispatch({ type: 'deselect' })
                  }}
                  onHint={(explanation) => {
                    setHover({ selected: state.selected, ply: game.moves.length, explanation })
                  }}
                />
              </div>
              {bar(bottomColor, 'bottom')}
              <div className="play__info">
                {!history.live ? (
                  // Phones show no move count (D-60): the gold › is the way back, and a tap on the board.
                  !compact && (
                    <p className="status-line status-line--history">
                      {history.ply === 0
                        ? 'The starting position'
                        : `After move ${String(history.ply)} of ${String(game.moves.length)}`}
                      <button type="button" className="link-button" onClick={history.toLive}>
                        Back to the game
                      </button>
                    </p>
                  )
                ) : over && reached === 'result' ? (
                  <div className="play__after">
                    <p className="play__result">{outcomeTitle(game.outcome, opponent)}</p>
                    <div className="row">
                      <button type="button" className="button button--primary" onClick={playAgain}>
                        Play again
                      </button>
                      <button type="button" className="button" onClick={() => openNewGame(opponent)}>
                        New game
                      </button>
                    </div>
                  </div>
                ) : (
                  <StatusLine
                    game={game}
                    analysis={analysis}
                    sideToMove={position.sideToMove}
                    hint={hint}
                    opponent={opponent}
                    notice={notice}
                  />
                )}
                {state.scenario && (
                  <div className="card scenario-card">
                    <p className="card__eyebrow">Scenario · {state.scenario.group}</p>
                    <h2 className="card__title">{state.scenario.title}</h2>
                    <p>{state.scenario.prompt}</p>
                  </div>
                )}
              </div>
              <div className="play__toolbar" role="group" aria-label="Game actions">
                <button
                  ref={optionsButton}
                  type="button"
                  className="toolbar-button play__options"
                  aria-expanded={sheetOpen}
                  aria-controls="game-panel"
                  onClick={() => setSheet(true)}
                >
                  <MenuIcon />
                  <span>Options</span>
                </button>
                {compact && (
                  <>
                    {over ? (
                      <button type="button" className="toolbar-button" onClick={() => openNewGame(opponent)}>
                        <PlusIcon />
                        <span>New game</span>
                      </button>
                    ) : (
                      <button type="button" className="toolbar-button" onClick={() => setDialog('resign')}>
                        <FlagIcon />
                        <span>Resign</span>
                      </button>
                    )}
                    {opponent.kind === 'computer' && (
                      <button
                        type="button"
                        className={`toolbar-button${hinting ? ' toolbar-button--busy' : ''}`}
                        disabled={!canHint}
                        aria-busy={hinting}
                        onClick={askHint}
                      >
                        <BulbIcon />
                        <span>Hint</span>
                      </button>
                    )}
                    <button type="button" className="toolbar-button" disabled={!canUndo(state)} onClick={undoMove}>
                      <UndoIcon />
                      <span>Undo</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="toolbar-button"
                  aria-label="Previous move"
                  disabled={!history.canBack}
                  onClick={stepBack}
                >
                  <ChevronIcon direction="left" />
                </button>
                <button
                  type="button"
                  className={`toolbar-button${history.live ? '' : ' toolbar-button--behind'}`}
                  aria-label="Next move"
                  disabled={!history.canForward}
                  onClick={history.forward}
                >
                  <ChevronIcon direction="right" />
                </button>
              </div>
              <p className="sr-only" aria-live="polite">
                {announcement}
              </p>
            </div>

            {sheetOpen && <div className="sheet-backdrop" aria-hidden="true" onClick={() => setSheet(false)} />}
            <aside
              ref={panel}
              id="game-panel"
              className={`play__panel${sheetOpen ? ' play__panel--open' : ''}`}
              role={sheetOpen ? 'dialog' : undefined}
              aria-modal={sheetOpen ? true : undefined}
              aria-label={sheetOpen ? 'Options' : 'Game panel'}
              tabIndex={sheetOpen ? -1 : undefined}
              onKeyDown={sheetOpen ? closeSheetOnEscape : undefined}
            >
              <div className="sheet__header">
                <h2>Options</h2>
                <button type="button" className="icon-button" aria-label="Close" onClick={() => setSheet(false)}>
                  ×
                </button>
              </div>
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
                <button type="button" className="button" onClick={fromSheet(() => openNewGame(opponent))}>
                  New game
                </button>
                {!compact && (
                  <button type="button" className="button" disabled={!canUndo(state)} onClick={undoMove}>
                    Undo
                  </button>
                )}
                {!compact && opponent.kind === 'computer' && (
                  <button type="button" className="button" disabled={!canHint} aria-busy={hinting} onClick={askHint}>
                    Hint
                  </button>
                )}
                <button type="button" className="button" onClick={fromSheet(() => dispatch({ type: 'flip' }))}>
                  Flip board
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={over || thinking}
                  onClick={fromSheet(() => setDialog('draw'))}
                >
                  Draw
                </button>
                {!compact && (
                  <button type="button" className="button" disabled={over} onClick={() => setDialog('resign')}>
                    Resign
                  </button>
                )}
                <button type="button" className="button" onClick={fromSheet(() => setDialog('scenarios'))}>
                  Scenarios
                </button>
                <button type="button" className="button" onClick={fromSheet(() => setDialog('rules'))}>
                  Rules
                </button>
              </div>
              <MoveList
                game={game}
                notation={state.notation}
                shown={history.ply}
                onSelect={(ply) => {
                  setSheet(false)
                  if (state.selected !== null) dispatch({ type: 'deselect' })
                  history.goTo(ply)
                }}
              />
            </aside>
          </section>
        </main>
        <Footer />
      </div>

      {state.promotion && (
        <PromotionDialog
          color={position.sideToMove}
          across={sharing && position.sideToMove === topColor}
          onChoose={(piece) => dispatch({ type: 'promote', piece, now: Date.now() })}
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
      {dialog === 'new-game' &&
        (newGameChoice.kind === 'friend' ? (
          <FriendGameDialog
            initial={timeControl}
            replacing={game.moves.length > 0 && !over}
            onStart={(control) => start(FRIEND, control)}
            onClose={() => setDialog('none')}
          />
        ) : (
          <NewGameDialog
            initial={newGameChoice}
            autoLevel={settled.level}
            replacing={game.moves.length > 0 && !over}
            onStart={start}
            onClose={() => setDialog('none')}
          />
        ))}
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
            dispatch({ type: 'resign', now: Date.now() })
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
            <button type="button" className="button button--primary" onClick={playAgain}>
              Play again
            </button>
            {canUndo(state) && (
              <button type="button" className="button" onClick={undoMove}>
                Undo last move
              </button>
            )}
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
