import { useEffect, useState } from 'react'
import { currentPosition, toMeanFen, type GameRecord } from '../engine/index.ts'
import { Footer, TopBar } from '../components/Chrome.tsx'
import { MiniBoard } from '../components/MiniBoard.tsx'
import { Modal } from '../components/Modal.tsx'
import { ThemeDialog } from '../components/ThemeDialog.tsx'
import { PieceStyleContext } from '../components/pieces/pieceStyle.ts'
import { useAppearance } from './appearance.ts'
import { LESSONS } from './lessons.ts'
import { LEVEL_TEXT, type Opponent } from './opponent.ts'
import { loadOpponent, loadSavedGame } from './storage.ts'
import { sideName } from './text.ts'
import { themeById } from './themes.ts'
import { loadTutorialProgress } from './tutorialProgress.ts'
import { pageHref } from './pages.ts'
import { showBanner } from '../platform/ads.ts'
import { onlineAvailable } from './online/api.ts'

/** A king about to eat one of his own pawns to escape a back-rank mate (Royal Cannibalism). */
const ART_FEN = 'k7/8/8/8/8/8/5PPP/4r1K1 w - - 0 1'

/** Set once the player has been asked about their unfinished game in this visit (this run of the app). */
const RESUME_ASKED = 'mean-chess:resume-asked:v1'

function resumeAsked(): boolean {
  try {
    return window.sessionStorage.getItem(RESUME_ASKED) !== null
  } catch {
    return true
  }
}

function markResumeAsked(): void {
  try {
    window.sessionStorage.setItem(RESUME_ASKED, '1')
  } catch {
    // Without session storage the question may come again next time: harmless.
  }
}

/** The saved game, if one was left unfinished. */
function unfinishedGame(): GameRecord | null {
  const game = loadSavedGame()
  return game !== null && game.moves.length > 0 && game.outcome === null ? game : null
}

/** "You're playing White against the computer (Mean). It's your move." */
function describe(game: GameRecord, opponent: Opponent): string {
  const toMove = currentPosition(game).sideToMove
  if (opponent.kind === 'friend') return `You’re playing a friend on this device. ${sideName(toMove)} to move.`
  const level = `${LEVEL_TEXT[opponent.level].name}${opponent.auto === true ? ', Auto' : ''}`
  const turn = toMove === opponent.human ? ' It’s your move.' : ''
  return `You’re playing ${sideName(opponent.human)} against the computer (${level}).${turn}`
}

/** "Computer (Mean). Your move.": one line on a button. */
function briefly(game: GameRecord, opponent: Opponent): string {
  const toMove = currentPosition(game).sideToMove
  if (opponent.kind === 'friend') return `Friend on this device. ${sideName(toMove)} to move.`
  return `Computer (${LEVEL_TEXT[opponent.level].name}). ${toMove === opponent.human ? 'Your' : 'Its'} move.`
}

/**
 * Coming back to the app with a game left unfinished (D-60): carry on where it was left, or start a
 * new game against the same opponent. Asked once per visit; closing it leaves both behind Play.
 * Two buttons of the same size, Continue last and in colour, where the thumb is (D-61).
 */
function WelcomeBack({
  game,
  opponent,
  onClose,
}: {
  readonly game: GameRecord
  readonly opponent: Opponent
  readonly onClose: () => void
}) {
  return (
    <Modal title="Welcome back" onClose={onClose}>
      <div className="welcome-back">
        <div className="welcome-back__board">
          <MiniBoard fen={toMeanFen(currentPosition(game))} label="Your unfinished game" />
        </div>
        <p>{describe(game, opponent)}</p>
        <div className="choice-buttons">
          <a className="button choice-button" href={newGameHref(opponent)}>
            <span className="choice-button__title">New game</span>
          </a>
          <a className="button button--primary choice-button" href={pageHref('/play/')}>
            <span className="choice-button__title">Continue game</span>
          </a>
        </div>
      </div>
    </Modal>
  )
}

/**
 * What Play offers (D-61): a friend online, the computer (or a friend on this device, in the New game
 * dialog), and the unfinished game if there is one. Buttons of one size, never underlined links.
 */
function PlayChoices({
  online,
  unfinished,
  opponent,
  onClose,
}: {
  readonly online: boolean
  readonly unfinished: GameRecord | null
  readonly opponent: Opponent
  readonly onClose: () => void
}) {
  return (
    <Modal title="Play" onClose={onClose}>
      <div className="choice-buttons">
        {online && (
          <a className="button choice-button" href={pageHref('/online/')}>
            <span className="choice-button__title">Play online</span>
            <span className="choice-button__detail">Invite a friend with a link</span>
          </a>
        )}
        <a className="button choice-button" href={pageHref('/play/', '?new=computer')}>
          <span className="choice-button__title">Play the computer</span>
          <span className="choice-button__detail">Nice, Mean, Ruthless, or a friend here</span>
        </a>
        {unfinished && (
          <a className="button button--primary choice-button" href={pageHref('/play/')}>
            <span className="choice-button__title">Continue your game</span>
            <span className="choice-button__detail">{briefly(unfinished, opponent)}</span>
          </a>
        )}
      </div>
    </Modal>
  )
}

/** The play page opens its New game dialog with the same opponent chosen. */
function newGameHref(opponent: Opponent): string {
  return pageHref('/play/', opponent.kind === 'friend' ? '?new=friend' : '?new=computer')
}

/** The front door (D-48): learn the rules in the tutorial, or go straight to a game. */
export function WelcomeApp() {
  const [appearance, setAppearance] = useAppearance()
  const [themeOpen, setThemeOpen] = useState(false)
  const [progress] = useState(loadTutorialProgress)
  // The app's banner sits at the bottom of the welcome page (MOBILE-BLUEPRINT §5.11).
  useEffect(showBanner, [])
  const [unfinished] = useState(unfinishedGame)
  const [opponent] = useState(loadOpponent)
  const gameInProgress = unfinished !== null
  const [welcomeBack, setWelcomeBack] = useState(() => unfinished !== null && !resumeAsked())
  const [choosing, setChoosing] = useState(false)
  const online = onlineAvailable()
  // With only the computer to offer, Play goes straight to the New game dialog.
  const choices = online || gameInProgress
  useEffect(() => {
    if (welcomeBack) markResumeAsked()
  }, [welcomeBack])

  const tutorialDetail = progress.finished
    ? 'Done. Come back whenever you forget a rule.'
    : progress.lesson > 0
      ? `Continue at lesson ${progress.lesson + 1} of ${LESSONS.length}.`
      : `${LESSONS.length} short lessons on a real board. A few minutes.`

  const playCard = (
    <>
      <span className="welcome-card__title">Play</span>
      <span className="welcome-card__subtitle">
        {gameInProgress
          ? 'Continue your game or start a new one'
          : online
            ? 'Online or against the computer'
            : 'The computer or a friend'}
      </span>
      <span className="welcome-card__detail">
        {online
          ? 'A friend anywhere, a friend on this device, or three levels of computer from Nice to Ruthless.'
          : 'Three levels of computer, from Nice to Ruthless, or a friend on this device.'}
      </span>
    </>
  )

  return (
    <PieceStyleContext value={themeById(appearance.theme).pieceStyle}>
      <TopBar current="welcome" onTheme={() => setThemeOpen(true)} />
      <main id="main" className="welcome">
        <section className="welcome__hero">
          <div className="welcome__intro">
            <p className="hero__eyebrow">A chess variant</p>
            <h1 className="hero__title">Mean Chess</h1>
            <p className="hero__tagline">Chess, but your king is allowed to eat his own army.</p>
            <p className="hero__lede">
              Checkmate isn’t always the end, kings hunt each other, and sometimes a king has to sacrifice his own
              pieces to survive.
            </p>
          </div>
          <div className="welcome__art">
            <MiniBoard fen={ART_FEN} marks={{ f2: 'sacrifice', g2: 'sacrifice', h2: 'sacrifice' }} decorative />
          </div>
        </section>

        <nav className="welcome__choices" aria-label="Get started">
          <a className="welcome-card welcome-card--large" href={pageHref('/tutorial/')}>
            {!progress.finished && <span className="welcome-card__badge">Start here</span>}
            <span className="welcome-card__title">Tutorial</span>
            <span className="welcome-card__subtitle">Learn how to play</span>
            <span className="welcome-card__detail">{tutorialDetail}</span>
          </a>
          {choices ? (
            <button type="button" className="welcome-card welcome-card--large" onClick={() => setChoosing(true)}>
              {playCard}
            </button>
          ) : (
            <a className="welcome-card welcome-card--large" href={pageHref('/play/', '?new=choose')}>
              {playCard}
            </a>
          )}
        </nav>

        <p className="welcome__more">
          <a href={pageHref('/rules/')}>Read the full rules →</a>
        </p>
      </main>
      <Footer />
      {themeOpen && <ThemeDialog appearance={appearance} onChange={setAppearance} onClose={() => setThemeOpen(false)} />}
      {choosing && (
        <PlayChoices online={online} unfinished={unfinished} opponent={opponent} onClose={() => setChoosing(false)} />
      )}
      {welcomeBack && unfinished && (
        <WelcomeBack game={unfinished} opponent={opponent} onClose={() => setWelcomeBack(false)} />
      )}
    </PieceStyleContext>
  )
}
