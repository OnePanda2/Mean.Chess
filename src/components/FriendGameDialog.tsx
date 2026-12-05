import { useState } from 'react'
import type { TimeControl } from '../online/clock.ts'
import { Modal } from './Modal.tsx'
import { TimeChoice } from './TimeChoice.tsx'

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
  const [control, setControl] = useState(initial)
  return (
    <Modal title="Play a friend" onClose={onClose}>
      {/* The time fields are brought within their limits rather than refused by the browser. */}
      <form
        className="new-game"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onStart(control)
        }}
      >
        <p className="muted">Sit face to face, the phone between you. The pieces turn to face whoever moves next.</p>
        <TimeChoice initial={initial} onChange={setControl} />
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
