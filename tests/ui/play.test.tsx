import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayApp } from '../../src/app/PlayApp.tsx'
import { count } from '../../src/app/counters.ts'
import { exportGame, newGame, parseMeanFen, play } from '../../src/engine/index.ts'
import { pageTookBack } from '../../src/platform/index.ts'

vi.mock('../../src/app/counters.ts', async (original) => ({ ...(await original<typeof import('../../src/app/counters.ts')>()), count: vi.fn() }))

const square = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) })
const moveList = () => within(screen.getByRole('region', { name: 'Moves' }))
const status = () => within(screen.getByRole('region', { name: 'Game status' }))
/** The players' bars, top then bottom. */
const bars = () => [...document.querySelectorAll('.player-bar')].map((bar) => bar.getAttribute('aria-label'))
/** The clocks, top then bottom. */
const clocks = () => screen.queryAllByRole('timer').map((timer) => timer.textContent)
const boardClasses = () => document.querySelector('.board')?.classList
/** The square in the board's top left corner: it never changes between friends (D-67). */
const corner = () => document.querySelector('.board__squares button')?.getAttribute('data-square')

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
    const user = userEvent.setup()
    render(<PlayApp />)
    const bars = () => [...document.querySelectorAll('.player-bar')].map((bar) => bar.getAttribute('aria-label'))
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

describe('a friend on this device (D-67)', () => {
  it('asks only how much time each player has, then the game starts with a clock each', async () => {
    window.history.replaceState(null, '', '/play/?new=friend')
    const user = userEvent.setup()
    render(<PlayApp />)
    const dialog = within(screen.getByRole('dialog', { name: 'Play a friend' }))
    // Not who to play, nor where to sit: only the time.
    expect(dialog.queryAllByRole('radio')).toHaveLength(0)
    expect(
      dialog
        .getAllByRole('button')
        .filter((button) => button.classList.contains('time-choice'))
        .map((button) => button.textContent),
    ).toEqual([
      '5 min',
      '10 min',
      '15 min',
      '20 min',
      '30 min',
      '60 min',
      '2 + 1',
      '3 + 2',
      '5 + 3',
      '10 + 5',
      '15 + 10',
      '30 + 20',
      'Custom time',
    ])
    expect(dialog.getByRole('button', { name: '10 minutes each' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(dialog.getByRole('button', { name: '10 minutes each, plus 5 seconds a move' }))
    await user.click(dialog.getByRole('button', { name: 'Start game' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(clocks()).toEqual(['10:00', '10:00'])
    expect(JSON.parse(window.localStorage.getItem('mean-chess:time-control:v1') ?? 'null')).toEqual({
      minutes: 10,
      increment: 5,
    })
  })

  it('takes a time of their own, within the limits, and offers it again', async () => {
    window.history.replaceState(null, '', '/play/?new=friend')
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(screen.getByRole('button', { name: 'Custom time' }))
    const minutes = screen.getByRole('spinbutton', { name: /Minutes each/ })
    await user.clear(minutes)
    await user.type(minutes, '7')
    const seconds = screen.getByRole('spinbutton', { name: /Seconds a move/ })
    await user.clear(seconds)
    await user.type(seconds, '99')
    vi.mocked(count).mockClear()
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(clocks()).toEqual(['7:00', '7:00'])
    expect(vi.mocked(count).mock.calls).toEqual([['friend-game-started']])
    // New game, between friends, asks for the time again, starting from the last one.
    await user.click(screen.getByRole('button', { name: 'New game' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Play a friend' }))
    expect(dialog.getByRole('button', { name: 'Custom time' }).getAttribute('aria-pressed')).toBe('true')
    expect(dialog.getByRole('spinbutton', { name: /Seconds a move/ })).toHaveProperty('value', '30')
  })

  it('keeps the last time when a custom field is left empty, rather than one minute', async () => {
    window.history.replaceState(null, '', '/play/?new=friend')
    const user = userEvent.setup()
    render(<PlayApp />)
    await user.click(screen.getByRole('button', { name: 'Custom time' }))
    await user.clear(screen.getByRole('spinbutton', { name: /Minutes each/ }))
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(clocks()).toEqual(['10:00', '10:00'])
  })

  it('keeps the board still and turns every piece to face whoever moves next', async () => {
    const user = userEvent.setup()
    render(<PlayApp />)
    expect(corner()).toBe('a8')
    expect(boardClasses()).toContain('board--facing')
    expect(boardClasses()).not.toContain('board--facing-top')
    // Black sits across the table: the top bar faces them.
    expect(document.querySelector('.player-bar--top')?.classList).toContain('player-bar--across')
    expect(document.querySelector('.player-bar--bottom')?.classList).not.toContain('player-bar--across')
    await user.click(square('e2'))
    await user.click(square('e4'))
    expect(boardClasses()).toContain('board--facing-top')
    expect(corner()).toBe('a8')
    expect(bars()).toEqual(['Black, to move', 'White'])
    await user.click(square('d7'))
    await user.click(square('d5'))
    expect(boardClasses()).not.toContain('board--facing-top')
    // A taken piece falls facing the player who took it, while the others turn away.
    await user.click(square('e4'))
    await user.click(square('d5'))
    expect(boardClasses()).toContain('board--facing-top')
    expect(document.querySelector('.board__ghost')?.classList).not.toContain('board__ghost--upside-down')
    await user.click(square('d8'))
    await user.click(square('d5'))
    expect(document.querySelector('.board__ghost')?.classList).toContain('board__ghost--upside-down')
    expect(corner()).toBe('a8')
    // No clock unless they chose a time.
    expect(clocks()).toEqual([])
  })

  it('turns the promotion choice to face the player across the table', async () => {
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

  it('ends the game when a player runs out of time, and Undo can’t give it back', async () => {
    window.localStorage.setItem('mean-chess:game:v1', exportGame(play(play(newGame(), 'e2e4'), 'e7e5')))
    window.localStorage.setItem(
      'mean-chess:clock:v1',
      JSON.stringify({ control: { minutes: 5, increment: 0 }, white: 400, black: 290_000, ply: 2 }),
    )
    render(<PlayApp />)
    // Reopened, White's clock runs again from where it was.
    expect(clocks()[0]).toBe('4:50')
    expect(clocks()[1]).toMatch(/^0:00\.[0-4]$/)
    const dialog = within(await screen.findByRole('dialog', { name: 'Black wins' }, { timeout: 5_000 }))
    expect(dialog.getByText('White ran out of time.')).toBeTruthy()
    expect(dialog.queryByRole('button', { name: 'Undo last move' })).toBeNull()
    expect(clocks()).toEqual(['4:50', '0:00.0'])
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    // Play again: the same time.
    await userEvent.setup().click(dialog.getByRole('button', { name: 'Play again' }))
    await waitFor(() => expect(clocks()).toEqual(['5:00', '5:00']))
  })

  it('turns nothing round against the computer, and has no clock', async () => {
    window.history.replaceState(null, '', '/play/?new=computer')
    const user = userEvent.setup()
    render(<PlayApp />)
    const dialog = within(screen.getByRole('dialog', { name: 'New game' }))
    // Who to play was chosen already, under Play.
    expect(dialog.queryByRole('radio', { name: /friend/i })).toBeNull()
    await user.click(dialog.getByRole('button', { name: 'Start game' }))
    expect(boardClasses()).not.toContain('board--facing')
    expect(document.querySelector('.player-bar--across')).toBeNull()
    expect(clocks()).toEqual([])
  })
})
