import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayApp } from '../../src/app/PlayApp.tsx'
import { exportGame, newGame, parseMeanFen } from '../../src/engine/index.ts'
import { pageTookBack } from '../../src/platform/index.ts'

const square = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) })
const moveList = () => within(screen.getByRole('region', { name: 'Moves' }))
const status = () => within(screen.getByRole('region', { name: 'Game status' }))
/** The players' bars, top then bottom. */
const bars = () => [...document.querySelectorAll('.player-bar')].map((bar) => bar.getAttribute('aria-label'))
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Saves a game starting from `fen` the way the app does, so the page resumes it. */
function resumeFrom(fen: string): void {
  const parsed = parseMeanFen(fen)
  if (!parsed.ok) throw new Error(parsed.error)
  window.localStorage.setItem('mean-chess:game:v1', exportGame(newGame(parsed.position)))
}

describe('the play page', () => {
  it('starts a standard game with White to move', () => {
    const { container } = render(<PlayApp />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/mean chess/i)
    expect(container.querySelectorAll('.board__piece')).toHaveLength(32)
    expect(status().getByText('White to move')).toBeTruthy()
  })

  it('selects a piece, shows its moves and plays one', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('e2'))
    expect(square('e4').getAttribute('aria-label')).toBe('e4, empty, move here')
    await user.click(square('e4'))
    expect(moveList().getByText('e4')).toBeTruthy()
    expect(status().getByText('Black to move')).toBeTruthy()
    expect(square('e4').getAttribute('aria-label')).toBe('e4, white pawn')
  })

  it('does not let the side to move pick up an enemy piece, or move illegally', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('e7'))
    expect(screen.queryAllByRole('button', { name: /move here/ })).toHaveLength(0)
    await user.click(square('e2'))
    await user.click(square('e5'))
    expect(moveList().queryByText('e5')).toBeNull()
    expect(status().getByText('White to move')).toBeTruthy()
  })

  it('takes a move back', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('g1'))
    await user.click(square('f3'))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(moveList().getByText('No moves yet.')).toBeTruthy()
    expect(square('g1').getAttribute('aria-label')).toBe('g1, white knight')
  })

  it('plays the foundational Royal Capture scenario to the end (handoff §43)', async () => {
    window.history.replaceState(null, '', '/?scenario=royal-capture')
    const user = userEvent.setup()
    render(<PlayApp />)
    expect(window.location.search).toBe('') // the deep link is consumed
    await user.click(square('e4'))
    // The step into the Kill Zone looks like any other move (D-39).
    expect(square('f3').getAttribute('aria-label')).toBe('f3, empty, move here')
    expect(document.querySelectorAll('.board__hints .hint').length).toBe(
      document.querySelectorAll('.board__hints .hint--dot').length,
    )
    await user.click(square('f3'))
    // Nothing announces the capture now waiting for White: the player has to spot it (D-46).
    expect(status().queryByText(/available/)).toBeNull()
    expect(document.querySelectorAll('.status-card .banner')).toHaveLength(0)
    await user.click(square('h1'))
    // Selecting the king shows the Royal Capture like any ordinary capture: no crown, no "Win".
    expect(square('f3').getAttribute('aria-label')).toBe('f3, black king, capture')
    expect(document.querySelectorAll('.board__hints .hint--ring')).toHaveLength(1)
    expect(document.querySelectorAll('.board__hints .hint--win')).toHaveLength(0)
    await user.click(square('f3'))
    // The capture plays out first: no result box yet, and the badges wait their turn (D-52).
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelectorAll('.status-card .banner--result')).toHaveLength(0)
    expect(document.querySelectorAll('.end-badge--crown')).toHaveLength(1)
    expect(document.querySelectorAll('.end-badge--skull')).toHaveLength(1)
    // The gold glow sits on the winner's square; the glow itself carries no position, so its
    // pulsing can't knock it off the square.
    const glowCell = document.querySelector<HTMLElement>('.board__glow-cell')
    const crownCell = document.querySelector('.end-badge--crown')?.parentElement
    expect(glowCell?.style.transform).toBe(crownCell?.style.transform)
    expect(glowCell?.querySelector<HTMLElement>('.board__glow')?.style.transform).toBe('')
    const dialog = await screen.findByRole('dialog', { name: 'White wins' }, { timeout: 6_000 })
    expect(within(dialog).getByText(/Royal Capture/)).toBeTruthy()
    expect(moveList().getByText('K×K')).toBeTruthy()
    expect(document.querySelectorAll('.status-card .banner--result')).toHaveLength(1)
  })

  it('slices the sacrificed piece before the king strikes in a Royal Slaughter (D-52)', async () => {
    window.history.replaceState(null, '', '/?scenario=slaughter-pawn')
    const user = userEvent.setup()
    const { container } = render(<PlayApp />)
    await user.click(square('e1'))
    await user.click(square('e3'))
    const sliced = container.querySelector('.board__ghost--sliced')
    expect(sliced?.querySelectorAll('.slice__half')).toHaveLength(2)
    expect(sliced?.querySelectorAll('.slice__stream').length).toBeGreaterThan(0)
    expect(container.querySelector('.board__piece--after-slice')).not.toBeNull()
    expect(container.querySelector('.board__ghost--royal.board__ghost--after-slice')).not.toBeNull()
    expect(container.querySelector('.board__flash--after-slice')).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(moveList().getByText('K×P×K')).toBeTruthy()
  })

  it('never reveals the Kill Zone: no threat alert, no "Doomed", no overlay button (D-39)', () => {
    // White's king threatens a Royal Slaughter through its e2 pawn, with Black to move.
    resumeFrom('8/8/8/8/8/4k3/4P3/4K3 b - - 0 1')
    const { container, unmount } = render(<PlayApp />)
    expect(status().queryByText(/Kill Zone/)).toBeNull()
    expect(square('e3').getAttribute('aria-label')).toBe('e3, black king')
    expect(container.querySelectorAll('.board__hints .hint')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Kill zones' })).toBeNull()
    unmount()
    // In check with nothing to eat, and the only escape (h2) walks into the Kill Zone.
    resumeFrom('6r1/8/8/8/4bk2/8/8/7K w - - 0 1')
    render(<PlayApp />)
    expect(status().queryByText('Doomed')).toBeNull()
    expect(status().getByText('Check')).toBeTruthy()
  })

  it('offers Royal Cannibalism out of a back-rank mate and records it', async () => {
    window.history.replaceState(null, '', '/?scenario=cannibal-back-rank')
    const user = userEvent.setup()
    render(<PlayApp />)
    expect(status().getByText('Desperate')).toBeTruthy()
    expect(square('f2').getAttribute('aria-label')).toContain('can be sacrificed')
    await user.click(square('g1'))
    expect(square('f2').getAttribute('aria-label')).toContain('sacrifice your pawn (Royal Cannibalism)')
    await user.click(square('f2'))
    expect(moveList().getByText('K×f2(own P)')).toBeTruthy()
    expect(status().getByText('Black to move')).toBeTruthy()
  })

  it('asks which piece to promote to, and marks a promoted queen', async () => {
    resumeFrom('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('a7'))
    await user.click(square('a8'))
    const dialog = screen.getByRole('dialog', { name: 'Promote the pawn' })
    await user.click(within(dialog).getByRole('button', { name: /^Queen/ }))
    expect(square('a8').getAttribute('aria-label')).toBe('a8, white promoted queen')
    expect(moveList().getByText('a8=Q+')).toBeTruthy()
  })

  it('resumes the saved game after a reload', async () => {
    const user = userEvent.setup()
    const first = render(<PlayApp />)
    await user.click(square('d2'))
    await user.click(square('d4'))
    first.unmount()
    render(<PlayApp />)
    expect(moveList().getByText('d4')).toBeTruthy()
  })

  it('still works when browser storage is unavailable', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    render(<PlayApp />)
    expect(status().getByText('White to move')).toBeTruthy()
    spy.mockRestore()
  })

  it('explains why an imported position is rejected', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(screen.getByRole('button', { name: 'Scenarios' }))
    const lab = screen.getByRole('dialog', { name: 'Scenario Lab' })
    await user.type(within(lab).getByRole('textbox', { name: /standard FEN/ }), '8/8/8/8/8/8/4k3/4K3 w - - 0 1')
    await user.click(within(lab).getByRole('button', { name: 'Load' }))
    expect(within(lab).getByRole('alert').textContent).toContain('adjacent')
  })

  it('confirms before resigning, and undo withdraws it', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(screen.getByRole('button', { name: 'Resign' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Resign as White?' })).getByRole('button', { name: 'Resign' }))
    expect(document.querySelectorAll('.end-badge--flag')).toHaveLength(1)
    expect(document.querySelectorAll('.end-badge--crown')).toHaveLength(1)
    expect(await screen.findByRole('dialog', { name: 'Black wins' }, { timeout: 4_000 })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'View the board' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(status().getByText('White to move')).toBeTruthy()
  })

  it('shows each player above and below the board, with the pieces they took (D-59)', async () => {
    // Side by side the board stays where it is between moves (D-66), so only Flip board turns it here.
    window.localStorage.setItem('mean-chess:appearance:v1', JSON.stringify({ seating: 'side' }))
    const user = userEvent.setup()
    render(<PlayApp />)
    // White plays from the bottom; the side to move is marked.
    expect(bars()).toEqual(['Black', 'White, to move'])
    for (const [from, to] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']] as const) {
      await user.click(square(from))
      await user.click(square(to))
    }
    const white = screen.getByRole('group', { name: 'White' })
    expect(within(white).getByText('Took a pawn. Ahead by 1.')).toBeTruthy()
    expect(white.querySelectorAll('.player-bar__group--taken .piece-image--black')).toHaveLength(1)
    expect(white.textContent).toContain('+1')
    await user.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(bars()).toEqual(['White', 'Black, to move'])
  })

  it('turns the board to face whoever moves next, between friends on one device (D-65)', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    expect(bars()).toEqual(['Black', 'White, to move'])
    await user.click(square('e2'))
    await user.click(square('e4'))
    // White sees the move land first; then the board turns round for Black.
    expect(bars()).toEqual(['Black, to move', 'White'])
    await waitFor(() => expect(bars()).toEqual(['White', 'Black, to move']))
    expect(document.querySelector('.board')?.classList).toContain('board--turning')
    await user.click(square('e7'))
    await user.click(square('e5'))
    await waitFor(() => expect(bars()).toEqual(['Black', 'White, to move']))
    // Flip board still works, on top of the turning: it puts the side to move at the top.
    await user.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(bars()).toEqual(['White, to move', 'Black'])
  })

  it('keeps the board still for players side by side, chosen in the Themes dialog (D-66)', async () => {
    window.localStorage.setItem('mean-chess:appearance:v1', JSON.stringify({ seating: 'side' }))
    const user = userEvent.setup()
    const first = render(<PlayApp />)
    await user.click(square('e2'))
    await user.click(square('e4'))
    await pause(900)
    expect(bars()).toEqual(['Black, to move', 'White'])
    expect(document.querySelector('.board--turning')).toBeNull()
    // Switched to Pass and play, it faces the player to move at once.
    await user.click(screen.getByRole('button', { name: /Theme/ }))
    await user.click(screen.getByRole('radio', { name: /^Pass and play/ }))
    expect(bars()).toEqual(['White', 'Black, to move'])
    first.unmount()

    // A game reopened with Black to move opens facing Black.
    render(<PlayApp />)
    expect(bars()).toEqual(['White', 'Black, to move'])
  })

  it('face to face, turns the far player’s pieces and bar round, and the board stays still (D-66)', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    // Chosen in New game, under A friend, and remembered.
    await user.click(screen.getByRole('button', { name: 'New game' }))
    const dialog = within(screen.getByRole('dialog', { name: 'New game' }))
    expect(dialog.getByRole('radio', { name: /^Pass and play/ })).toHaveProperty('checked', true)
    await user.click(dialog.getByRole('radio', { name: /^Face to face/ }))
    await user.click(dialog.getByRole('button', { name: 'Start game' }))
    const appearance = JSON.parse(window.localStorage.getItem('mean-chess:appearance:v1') ?? '{}') as object
    expect(appearance).toHaveProperty('seating', 'face')
    // Black sits across the table: Black's sixteen pieces and Black's bar face them.
    const across = document.querySelectorAll('.board__piece--across')
    expect(across).toHaveLength(16)
    expect([...across].every((piece) => piece.querySelector('.piece-image--black'))).toBe(true)
    expect(document.querySelector('.player-bar--top')?.classList).toContain('player-bar--across')
    expect(document.querySelector('.player-bar--bottom')?.classList).not.toContain('player-bar--across')
    await user.click(square('e2'))
    await user.click(square('e4'))
    await pause(900)
    expect(bars()).toEqual(['Black, to move', 'White'])
    expect(document.querySelector('.board--turning')).toBeNull()
    // Against the computer nothing is turned round.
    await user.click(screen.getByRole('button', { name: 'New game' }))
    await user.click(screen.getByRole('radio', { name: /^The computer/ }))
    expect(screen.queryByRole('radio', { name: /^Face to face/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(document.querySelector('.board__piece--across, .player-bar--across')).toBeNull()
  })

  it('face to face, the promotion choice faces the player across the table (D-66)', async () => {
    window.localStorage.setItem('mean-chess:appearance:v1', JSON.stringify({ seating: 'face' }))
    resumeFrom('4k3/8/8/8/8/8/p7/4K3 b - - 0 1')
    const user = userEvent.setup()
    const first = render(<PlayApp />)
    await user.click(square('a2'))
    await user.click(square('a1'))
    screen.getByRole('dialog', { name: 'Promote the pawn' })
    expect(document.querySelector('.modal-backdrop')?.classList).toContain('modal-backdrop--across')
    first.unmount()

    // White promoting, near the bottom of the board, reads it the right way up.
    resumeFrom('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    render(<PlayApp />)
    await user.click(square('a7'))
    await user.click(square('a8'))
    screen.getByRole('dialog', { name: 'Promote the pawn' })
    expect(document.querySelector('.modal-backdrop')?.classList).not.toContain('modal-backdrop--across')
  })

  it("marks in red the pieces a player's own king ate", async () => {
    window.history.replaceState(null, '', '/?scenario=cannibal-back-rank')
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('g1'))
    await user.click(square('f2'))
    const white = screen.getByRole('group', { name: 'White' })
    expect(white.querySelectorAll('.player-bar__group--eaten .piece-image--white')).toHaveLength(1)
    expect(within(white).getByText(/Their king ate a pawn of their own/)).toBeTruthy()
  })

  it('steps back and forward through the game without changing it (D-59)', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    const previous = () => screen.getByRole('button', { name: 'Previous move' })
    const next = () => screen.getByRole('button', { name: 'Next move' })
    expect(previous()).toHaveProperty('disabled', true)
    for (const [from, to] of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3']] as const) {
      await user.click(square(from))
      await user.click(square(to))
    }
    expect(next()).toHaveProperty('disabled', true)
    await user.click(previous())
    await user.click(previous())
    // After 1. e4: the knight is home, Black's pawn has not moved, and the board can't be played on.
    expect(square('g1').getAttribute('aria-label')).toBe('g1, white knight')
    expect(square('e5').getAttribute('aria-label')).toBe('e5, empty')
    expect(document.querySelector('.board--inactive')).not.toBeNull()
    expect(screen.getByText('After move 1 of 3')).toBeTruthy()
    expect(moveList().getByRole('button', { name: 'e4' }).getAttribute('aria-current')).toBe('step')
    // The game itself is unchanged.
    expect(status().getByText('Black to move')).toBeTruthy()
    await user.click(next())
    expect(square('e5').getAttribute('aria-label')).toBe('e5, black pawn')
    // Any move in the list shows its position; a tap on the board returns to the game.
    await user.click(moveList().getByRole('button', { name: 'e5' }))
    expect(screen.getByText('After move 2 of 3')).toBeTruthy()
    await user.click(square('a1'))
    expect(square('f3').getAttribute('aria-label')).toBe('f3, white knight')
    expect(next()).toHaveProperty('disabled', true)
    expect(document.querySelector('.board--inactive')).toBeNull()
  })

  it('returns to the game when a move is made, and with the arrow keys', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('d2'))
    await user.click(square('d4'))
    await user.keyboard('{ArrowLeft}')
    expect(square('d4').getAttribute('aria-label')).toBe('d4, empty')
    await user.keyboard('{ArrowRight}')
    expect(square('d4').getAttribute('aria-label')).toBe('d4, white pawn')
    await user.click(screen.getByRole('button', { name: 'Previous move' }))
    // Undo changes the game, so the board shows the game again.
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Next move' })).toHaveProperty('disabled', true)
    expect(moveList().getByText('No moves yet.')).toBeTruthy()
  })

  it('keeps the arrow keys for moving around the board when the keyboard brought the focus there', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(square('e2'))
    await user.click(square('e4'))
    // The focus leaves the board, then comes back from the keyboard.
    act(() => {
      screen.getByRole('button', { name: 'Previous move' }).focus()
      square('a1').focus()
    })
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(square('b1'))
    expect(screen.getByRole('button', { name: 'Previous move' })).toHaveProperty('disabled', false)
    expect(screen.queryByText(/After move/)).toBeNull()
  })

  it("asks before resigning when Android's back button is pressed during a game (D-59)", async () => {
    const user = userEvent.setup()
    const { unmount } = render(<PlayApp />)
    // No move yet: back leaves the page as usual.
    expect(pageTookBack()).toBe(false)
    await user.click(square('e2'))
    await user.click(square('e4'))
    let took = false
    act(() => {
      took = pageTookBack()
    })
    expect(took).toBe(true)
    const dialog = screen.getByRole('dialog', { name: 'Resign as Black?' })
    await user.click(within(dialog).getByRole('button', { name: 'Resign' }))
    expect(document.querySelectorAll('.end-badge--flag')).toHaveLength(1)
    // The game is over: back leaves the page.
    expect(pageTookBack()).toBe(false)
    unmount()
    expect(pageTookBack()).toBe(false)
  })
})
