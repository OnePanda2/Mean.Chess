/**
 * What the computer says in a speech bubble by its bar (D-60). Pure functions, so the choice of line
 * is tested; the play page decides when to ask. Each level has its own voice: Nice is sweet, Mean is
 * rude, Ruthless is cold. The computer never mentions the Kill Zone (D-39, D-46).
 */
import type { Color, Move, Outcome } from '../engine/index.ts'
import type { Level } from '../ai/levels.ts'

export type ChatterEvent =
  /** A new game starts. */
  | 'start'
  /** The player opens a game left unfinished. */
  | 'resume'
  /** The computer took one of the player's pieces (not a pawn). */
  | 'took'
  /** The player took one of the computer's pieces (not a pawn). */
  | 'lost-piece'
  /** The computer's move gave check. */
  | 'check'
  /** The player's move gave check. */
  | 'checked'
  /** The computer's king ate one of its own pieces. */
  | 'ate'
  /** The player's king ate one of the player's own pieces. */
  | 'you-ate'
  /** The player took a move back. */
  | 'undo'
  /** The player asked for a hint. */
  | 'hint'
  /** The computer won, lost, or the game was drawn. */
  | 'won'
  | 'lost'
  | 'draw'

type Lines = Readonly<Record<ChatterEvent, readonly string[]>>

export const LINES: Readonly<Record<Level, Lines>> = {
  nice: {
    start: ['Let’s have a lovely game!', 'Be gentle with me.', 'I promise to play nice. Mostly.'],
    resume: ['You came back! Yay!', 'I kept your seat warm.'],
    took: ['Oops! Was that yours?', 'Sorry, sorry. Mine now.', 'I’ll take good care of it.'],
    'lost-piece': ['Ouch! Well played.', 'Hey, I liked that one!', 'Fair’s fair.'],
    check: ['Check! Sorry, I had to.', 'Knock knock. Check.'],
    checked: ['Eek!', 'Oh no, my king!'],
    ate: ['He was hungry. Don’t judge.', 'Snack time for my king.'],
    'you-ate': ['Your king ate his own? Rude!', 'Poor little thing.'],
    undo: ['Take your time. I don’t mind.', 'Do-overs are allowed!'],
    hint: ['Need a hand? Fair enough.', 'Psst. Try that one.'],
    won: ['Good game! Want another?', 'I won? Sorry!'],
    lost: ['You got me! Well played.', 'Nicely done!'],
    draw: ['A draw! Everybody wins.'],
  },
  mean: {
    start: ['Try to keep up.', 'Your king looks nervous.', 'Let’s get this over with.'],
    resume: ['Back for more?', 'Oh. You again.'],
    took: ['Mine.', 'You weren’t using that.', 'Thanks for the gift.'],
    'lost-piece': ['Lucky.', 'Enjoy it while it lasts.', 'I meant to do that.'],
    check: ['Check. Squirm.', 'Your king’s sweating.'],
    checked: ['Cute.', 'That tickled.'],
    ate: ['My king gets hungry.', 'Loyalty is delicious.'],
    'you-ate': ['Eating your own? Desperate.', 'Bon appétit.'],
    undo: ['Taking it back? Coward.', 'Again? Fine.'],
    hint: ['Asking for help? Adorable.', 'Need a babysitter?'],
    won: ['As expected.', 'That was too easy.'],
    lost: ['Lucky. Rematch.', 'Enjoy it. It won’t happen twice.'],
    draw: ['A draw. How boring.'],
  },
  ruthless: {
    start: ['No mercy.', 'I have already seen your mistakes.', 'Begin.'],
    resume: ['You returned. Unwise.', 'Where were we? Ah. Winning.'],
    took: ['Expected.', 'One less.', 'Inevitable.'],
    'lost-piece': ['A calculated loss.', 'Irrelevant.'],
    check: ['Check.', 'Your king has nowhere to hide.'],
    checked: ['Noted.', 'Futile.'],
    ate: ['Every piece serves the king.', 'Necessary.'],
    'you-ate': ['Your king devours his own. Fitting.'],
    undo: ['Undo all you like. The end is the same.'],
    hint: ['Even with help, you lose.'],
    won: ['As calculated.', 'It was over long ago.'],
    lost: ['Impossible. Again.', '…Well played.'],
    draw: ['A draw. Acceptable.'],
  },
}

/** A line for the event, varied by `turn` (the number of moves, say) so lines don't repeat in a row. */
export function lineFor(level: Level, event: ChatterEvent, turn: number): string {
  const lines = LINES[level][event]
  return lines[Math.abs(Math.trunc(turn)) % lines.length] ?? ''
}

/**
 * What a move gives the computer to say, if anything. `gaveCheck` is whether the side to move after
 * it is in check. Only big moments: its own king eating, check, and pieces other than pawns taken.
 */
export function moveEvent(move: Move, computer: Color, gaveCheck: boolean): ChatterEvent | null {
  const byComputer = move.piece.color === computer
  if (move.sacrificed) return byComputer ? 'ate' : 'you-ate'
  if (gaveCheck) return byComputer ? 'check' : 'checked'
  if (move.captured && move.captured.type !== 'pawn') return byComputer ? 'took' : 'lost-piece'
  return null
}

/** The computer's line when the game ends. */
export function endEvent(outcome: Outcome, computer: Color): ChatterEvent {
  if (outcome.winner === null) return 'draw'
  return outcome.winner === computer ? 'won' : 'lost'
}
