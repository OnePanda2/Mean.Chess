import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayApp } from '../../src/app/PlayApp.tsx'
import { ComputerContext, inlineClient } from '../../src/app/computer.ts'
import { exportGame, newGame, parseMeanFen } from '../../src/engine/index.ts'
import { gameFinished } from '../../src/platform/review.ts'

vi.mock('../../src/platform/review.ts', () => ({ gameFinished: vi.fn() }))

const square = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) })

describe('a finished game for the rate-us prompt', () => {
  it('is counted once, even when Undo takes the win back and it is won again', async () => {
    const parsed = parseMeanFen('8/8/8/8/8/5k2/8/7K w - - 0 1') // White's king can take Black's on f3
    if (!parsed.ok) throw new Error(parsed.error)
    window.localStorage.setItem('mean-chess:game:v1', exportGame(newGame(parsed.position)))
    window.localStorage.setItem('mean-chess:opponent:v1', JSON.stringify({ kind: 'computer', level: 'nice', human: 'white' }))
    const user = userEvent.setup()
    render(
      <ComputerContext value={inlineClient({ maxDepth: 2 })}>
        <PlayApp />
      </ComputerContext>,
    )
    const win = async () => {
      await user.click(square('h1'))
      await user.click(square('f3'))
      return screen.findByRole('dialog', { name: 'You win' }, { timeout: 4_000 })
    }
    await user.click(within(await win()).getByRole('button', { name: 'Undo last move' }))
    await win()
    expect(vi.mocked(gameFinished).mock.calls).toEqual([[true]])
  })
})
