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

/** A typed number brought within the limits; an empty or unreadable field keeps the fallback. */
const clamp = (typed: string, low: number, high: number, fallback: number): number => {
  const value = typed.trim() === '' ? Number.NaN : Number(typed)
  return Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : fallback
}

/**
 * Each player's time (D-67), the same wherever two friends play: minutes each, minutes plus seconds
 * after each move, or a custom time. Reports every change; out-of-range numbers are brought within
 * the limits rather than refused.
 */
export function TimeChoice({
  initial,
  onChange,
}: {
  /** The time chosen last. */
  readonly initial: TimeControl
  readonly onChange: (control: TimeControl) => void
}) {
  const preset = [...MINUTE_PRESETS, ...INCREMENT_PRESETS].some((option) => sameTimeControl(option, initial))
  const [chosen, setChosen] = useState<TimeControl | 'custom'>(preset ? initial : 'custom')
  const [minutes, setMinutes] = useState(String(initial.minutes))
  const [increment, setIncrement] = useState(String(initial.increment))

  const choose = (next: TimeControl | 'custom', typedMinutes = minutes, typedIncrement = increment) => {
    setChosen(next)
    setMinutes(typedMinutes)
    setIncrement(typedIncrement)
    onChange(
      next === 'custom'
        ? {
            minutes: clamp(typedMinutes, 1, MAX_MINUTES, initial.minutes),
            increment: clamp(typedIncrement, 0, MAX_INCREMENT, 0),
          }
        : next,
    )
  }

  const option = (control: TimeControl) => (
    <button
      key={timeControlText(control)}
      type="button"
      className="button time-choice"
      aria-pressed={chosen !== 'custom' && sameTimeControl(chosen, control)}
      aria-label={spokenControl(control)}
      onClick={() => choose(control)}
    >
      {timeControlText(control)}
    </button>
  )

  return (
    <div className="time-picker">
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
        onClick={() => choose('custom')}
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
              onChange={(event) => choose('custom', event.target.value)}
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
              onChange={(event) => choose('custom', minutes, event.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  )
}
