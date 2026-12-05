import { useState } from 'react'
import {
  INCREMENT_PRESETS,
  MAX_INCREMENT,
  MAX_MINUTES,
  MINUTE_PRESETS,
  sameTimeControl,
  type TimeControl,
} from '../online/clock.ts'
import { spokenControl, timeControlText } from '../app/timeText.ts'
import { Modal } from './Modal.tsx'

const clamp = (value: number, low: number, high: number, fallback: number): number =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : fallback

/**
 * Play a friend on this device (D-67): only the time is asked. Both players get the same; the
 * seconds are added to a player's clock after each of their moves.
 */
export function FriendGameDialog({
  initial,
  replacing,
  onStart,
  onClose,
}: {
  /** The time chosen last. */
  readonly initial: TimeControl
  /** A game is in progress and will be replaced. */
  readonly replacing: boolean
  readonly onStart: (control: TimeControl) => void
  readonly onClose: () => void
}) {
  const preset = [...MINUTE_PRESETS, ...INCREMENT_PRESETS].some((option) => sameTimeControl(option, initial))
  const [chosen, setChosen] = useState<TimeControl | 'custom'>(preset ? initial : 'custom')
  const [minutes, setMinutes] = useState(String(initial.minutes))
  const [increment, setIncrement] = useState(String(initial.increment))

  const option = (control: TimeControl) => {
    const pressed = chosen !== 'custom' && sameTimeControl(chosen, control)
    return (
      <button
        key={timeControlText(control)}
        type="button"
        className="button time-choice"
        aria-pressed={pressed}
        aria-label={spokenControl(control)}
        onClick={() => setChosen(control)}
      >
        {timeControlText(control)}
      </button>
    )
  }

  return (
    <Modal title="Play a friend" onClose={onClose}>
      {/* Out-of-range numbers are brought within the limits rather than refused by the browser. */}
      <form
        className="new-game"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onStart(
            chosen === 'custom'
              ? {
                  minutes: clamp(Number(minutes), 1, MAX_MINUTES, initial.minutes),
                  increment: clamp(Number(increment), 0, MAX_INCREMENT, 0),
                }
              : chosen,
          )
        }}
      >
        <p className="muted">Sit face to face, the phone between you. The pieces turn to face whoever moves next.</p>
        <fieldset className="choice">
          <legend>Minutes for each player</legend>
          <div className="time-choices">{MINUTE_PRESETS.map(option)}</div>
        </fieldset>
        <fieldset className="choice">
          <legend>Plus seconds after each move</legend>
          <div className="time-choices">{INCREMENT_PRESETS.map(option)}</div>
        </fieldset>
        <button
          type="button"
          className="button time-choice"
          aria-pressed={chosen === 'custom'}
          onClick={() => setChosen('custom')}
        >
          Custom time
        </button>
        {chosen === 'custom' && (
          <div className="time-custom">
            <label>
              <span className="field-label">Minutes each (1–{MAX_MINUTES})</span>
              <input
                className="text-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_MINUTES}
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
            </label>
            <label>
              <span className="field-label">Seconds a move (0–{MAX_INCREMENT})</span>
              <input
                className="text-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_INCREMENT}
                value={increment}
                onChange={(event) => setIncrement(event.target.value)}
              />
            </label>
          </div>
        )}

        {replacing && <p className="muted small">Your current game will be replaced.</p>}
        <div className="row new-game__actions">
          <button type="submit" className="button button--primary">
            Start game
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
