import { useEffect, useState } from 'react'
import type { Color, Piece, PieceType } from '../engine/index.ts'
import type { Spoils } from '../app/material.ts'
import { sideName } from '../app/text.ts'
import { LOW_MS, clockText, spokenTime } from '../app/timeText.ts'
import { flagAt, timeLeft, type Clock } from '../online/clock.ts'
import { PieceImage } from './PieceImage.tsx'

/** A side's time (D-67). The running clock ticks; the others show the time they had left. */
function ClockFace({ clock, color }: { readonly clock: Clock; readonly color: Color }) {
  const running = clock.running === color
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const tick = (): void => {
      setNow(Date.now())
    }
    tick()
    const timer = window.setInterval(tick, 100)
    return () => {
      window.clearInterval(timer)
    }
  }, [running, clock])
  // Never past the flag: the game ends there (PlayApp).
  const left = timeLeft(clock, color, running ? Math.min(now, flagAt(clock) ?? now) : now)
  return (
    <span
      role="timer"
      className={['clock', running ? 'clock--running' : '', left < LOW_MS ? 'clock--low' : '']
        .filter(Boolean)
        .join(' ')}
      aria-label={`${sideName(color)}’s time: ${spokenTime(left)}`}
    >
      {clockText(left)}
    </span>
  )
}

/** Pieces in a row, one overlapping group per kind, as other chess apps show them (D-59). */
function Pieces({ pieces, className }: { readonly pieces: readonly Piece[]; readonly className: string }) {
  const groups: Piece[][] = []
  for (const piece of pieces) {
    const group = groups.at(-1)
    if (group?.[0]?.type === piece.type) group.push(piece)
    else groups.push([piece])
  }
  return groups.map((group) => (
    <span key={group[0]?.id} className={`player-bar__group ${className}`}>
      {group.map((piece) => (
        <PieceImage key={piece.id} piece={piece} className="player-bar__piece" />
      ))}
    </span>
  ))
}

/** "2 pawns and a knight", for screen readers. */
function described(pieces: readonly Piece[]): string {
  const counts = new Map<PieceType, number>()
  for (const piece of pieces) counts.set(piece.type, (counts.get(piece.type) ?? 0) + 1)
  const parts = [...counts].map(([type, count]) => (count === 1 ? `a ${type}` : `${String(count)} ${type}s`))
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`
}

export interface PlayerBarProps {
  readonly color: Color
  /** Above or below the board: the speech bubble rises from a bar above, and hangs from one below. */
  readonly place: 'top' | 'bottom'
  /** "You", "Computer", or the side's name between friends. */
  readonly name: string
  /** The computer's level, for instance. */
  readonly detail?: string | null
  readonly spoils: Spoils
  /** How far ahead in material this side is; shown as "+3" when ahead. */
  readonly lead: number
  readonly toMove: boolean
  readonly thinking?: boolean
  /** What the computer just said (D-60), with a key that changes with each new line. */
  readonly speech?: { readonly key: number; readonly text: string } | null
  /** The player across the table (two friends face to face, D-67): the bar is turned round to face them. */
  readonly across?: boolean
  /** Both players' time in a timed game (D-67): this bar shows its side's. */
  readonly clock?: Clock | null
}

/**
 * A player's strip above or below the board (D-59): who they are, whose turn it is, the enemy pieces
 * they have taken, and their own pieces their king has eaten (in red).
 */
export function PlayerBar({
  color,
  place,
  name,
  detail = null,
  spoils,
  lead,
  toMove,
  thinking = false,
  speech = null,
  across = false,
  clock = null,
}: PlayerBarProps) {
  const avatar: Piece = { id: `avatar-${color}`, color, type: 'king' }
  const summary = [
    spoils.taken.length > 0 ? `Took ${described(spoils.taken)}.` : '',
    spoils.eaten.length > 0 ? `Their king ate ${described(spoils.eaten)} of their own.` : '',
    lead > 0 ? `Ahead by ${String(lead)}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div
      role="group"
      className={[
        'player-bar',
        `player-bar--${place}`,
        toMove ? 'player-bar--to-move' : '',
        across ? 'player-bar--across' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={`${name === sideName(color) ? name : `${name}, ${sideName(color)}`}${thinking ? ', thinking' : toMove ? ', to move' : ''}`}
    >
      <span className={`player-bar__avatar player-bar__avatar--${color}`} aria-hidden="true">
        <PieceImage piece={avatar} />
      </span>
      <span className="player-bar__text">
        <span className="player-bar__name">
          {name}
          {detail && <span className="player-bar__detail">{detail}</span>}
          {thinking && (
            <span className="thinking" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          )}
        </span>
        <span className="player-bar__spoils">
          {summary && <span className="sr-only">{summary}</span>}
          <span className="player-bar__row" aria-hidden="true">
            <Pieces pieces={spoils.taken} className="player-bar__group--taken" />
            {spoils.eaten.length > 0 && (
              <span className="player-bar__eaten" title="Eaten by their own king">
                <Pieces pieces={spoils.eaten} className="player-bar__group--eaten" />
              </span>
            )}
            {lead > 0 && <span className="player-bar__lead">+{lead}</span>}
          </span>
        </span>
      </span>
      {clock && <ClockFace clock={clock} color={color} />}
      <span className="player-bar__speech-slot" aria-live="polite">
        {speech && (
          <span key={speech.key} className="player-bar__speech">
            {speech.text}
          </span>
        )}
      </span>
    </div>
  )
}
