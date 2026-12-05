import type { Seating } from '../app/appearance.ts'

const SEATINGS: readonly { readonly value: Seating; readonly name: string; readonly description: string }[] = [
  {
    value: 'pass',
    name: 'Pass and play',
    description: 'Hand it over after each move. The board turns to whoever moves next.',
  },
  {
    value: 'face',
    name: 'Face to face',
    description: 'Lay it flat between you. The far player’s pieces and name face them.',
  },
  { value: 'side', name: 'Side by side', description: 'Both looking from one side. The board stays as it is.' },
]

/** How two players on one device sit (D-66): in the New game dialog and the Themes dialog. */
export function SeatingChoice({
  value,
  onChange,
}: {
  readonly value: Seating
  readonly onChange: (seating: Seating) => void
}) {
  return (
    <fieldset className="choice">
      <legend>Two players on one device</legend>
      {SEATINGS.map((option) => (
        <label key={option.value} className="choice__option">
          <input type="radio" name="seating" checked={value === option.value} onChange={() => onChange(option.value)} />
          <span className="choice__text">
            <strong>{option.name}</strong>
            <span>{option.description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
