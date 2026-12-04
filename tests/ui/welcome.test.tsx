import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WelcomeApp } from '../../src/app/WelcomeApp.tsx'
import { LESSONS } from '../../src/app/lessons.ts'
import { exportGame, newGame, play } from '../../src/engine/index.ts'

const choices = () => within(screen.getByRole('navigation', { name: 'Get started' }))
const card = (name: RegExp) => choices().getByRole('link', { name })
const playButton = () => choices().getByRole('button', { name: /^Play/ })
/** The links in the Play dialog, in order: "title|href". */
const offered = () =>
  within(screen.getByRole('dialog', { name: 'Play' }))
    .getAllByRole('link')
    .map(
      (link) => `${link.querySelector('.choice-button__title')?.textContent ?? ''}|${link.getAttribute('href') ?? ''}`,
    )

const saveGame = (moves: readonly string[], opponent: object) => {
  window.localStorage.setItem(
    'mean-chess:game:v1',
    exportGame(moves.reduce((game, move) => play(game, move), newGame())),
  )
  window.localStorage.setItem('mean-chess:opponent:v1', JSON.stringify(opponent))
}
const MEAN = { kind: 'computer', level: 'mean', human: 'white', auto: false }

/** The welcome page as built for the website and the app, with a game server to play online. */
async function withOnline() {
  vi.resetModules()
  vi.stubEnv('VITE_ONLINE_URL', 'https://server.test')
  const module = await import('../../src/app/WelcomeApp.tsx')
  return module.WelcomeApp
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the welcome page', () => {
  it('offers the tutorial and a game', () => {
    render(<WelcomeApp />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mean Chess')
    expect(card(/^Start here.*Tutorial/).getAttribute('href')).toBe('/tutorial/')
    expect(card(/Learn how to play/).textContent).toContain(`${LESSONS.length} short lessons`)
    expect(card(/^Play/).getAttribute('href')).toBe('/play/?new=choose')
    expect(screen.getByRole('link', { name: 'Read the full rules →' }).getAttribute('href')).toBe('/rules/')
  })

  it('offers to continue a game in progress, or start a new one, as buttons of one size (D-61)', async () => {
    const user = userEvent.setup()
    saveGame(['e2e4', 'e7e5'], MEAN)
    render(<WelcomeApp />)
    await user.click(
      within(screen.getByRole('dialog', { name: 'Welcome back' })).getByRole('button', { name: 'Close' }),
    )
    expect(playButton().textContent).toContain('Continue your game or start a new one')
    await user.click(playButton())
    expect(offered()).toEqual(['Play the computer|/play/?new=computer', 'Continue your game|/play/'])
    const dialog = within(screen.getByRole('dialog', { name: 'Play' }))
    expect(dialog.getByRole('link', { name: /Continue your game/ }).textContent).toContain(
      'Computer (Mean). Your move.',
    )
    for (const link of dialog.getAllByRole('link')) expect(link.classList).toContain('choice-button')
    // No underlined link to start a game: only the rules are a link under the cards.
    expect(screen.queryByRole('link', { name: 'Start a new game instead' })).toBeNull()
  })

  it('offers online play, the computer, then the unfinished game (D-61)', async () => {
    const user = userEvent.setup()
    const OnlineWelcome = await withOnline()
    const first = render(<OnlineWelcome />)
    expect(playButton().textContent).toContain('Online or against the computer')
    await user.click(playButton())
    expect(offered()).toEqual(['Play online|/online/', 'Play the computer|/play/?new=computer'])
    await user.click(within(screen.getByRole('dialog', { name: 'Play' })).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    saveGame(['e2e4'], { kind: 'friend' })
    window.sessionStorage.setItem('mean-chess:resume-asked:v1', '1')
    render(<OnlineWelcome />)
    await user.click(playButton())
    expect(offered()).toEqual([
      'Play online|/online/',
      'Play the computer|/play/?new=computer',
      'Continue your game|/play/',
    ])
    expect(screen.getByRole('link', { name: /Continue your game/ }).textContent).toContain(
      'Friend on this device. Black to move.',
    )
    expect(screen.getByRole('link', { name: /Continue your game/ }).classList).toContain('button--primary')
  })

  it('welcomes the player back to an unfinished game, once per visit (D-60)', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('mean-chess:game:v1', exportGame(play(play(newGame(), 'e2e4'), 'e7e5')))
    window.localStorage.setItem(
      'mean-chess:opponent:v1',
      JSON.stringify({ kind: 'computer', level: 'mean', human: 'white', auto: false }),
    )
    const first = render(<WelcomeApp />)
    const dialog = within(screen.getByRole('dialog', { name: 'Welcome back' }))
    expect(dialog.getByText('You’re playing White against the computer (Mean). It’s your move.')).toBeTruthy()
    expect(dialog.getByRole('img', { name: 'Your unfinished game' })).toBeTruthy()
    // Two buttons of one size, Continue last and in colour (D-61).
    expect(dialog.getAllByRole('link').map((link) => link.textContent)).toEqual(['New game', 'Continue game'])
    expect(dialog.getByRole('link', { name: 'Continue game' }).getAttribute('href')).toBe('/play/')
    expect(dialog.getByRole('link', { name: 'Continue game' }).classList).toContain('button--primary')
    expect(dialog.getByRole('link', { name: 'New game' }).getAttribute('href')).toBe('/play/?new=computer')
    // Closed, both choices stay behind Play.
    await user.click(dialog.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(playButton())
    expect(offered()).toEqual(['Play the computer|/play/?new=computer', 'Continue your game|/play/'])
    // Back on the welcome page in the same visit: not asked again.
    first.unmount()
    render(<WelcomeApp />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers a friend a new game between friends', () => {
    window.localStorage.setItem('mean-chess:game:v1', exportGame(play(newGame(), 'e2e4')))
    window.localStorage.setItem('mean-chess:opponent:v1', JSON.stringify({ kind: 'friend' }))
    render(<WelcomeApp />)
    const dialog = within(screen.getByRole('dialog', { name: 'Welcome back' }))
    expect(dialog.getByText('You’re playing a friend on this device. Black to move.')).toBeTruthy()
    expect(dialog.getByRole('link', { name: 'New game' }).getAttribute('href')).toBe('/play/?new=friend')
  })

  it('asks nothing when there is no unfinished game', () => {
    render(<WelcomeApp />)
    expect(screen.queryByRole('dialog')).toBeNull()
    // Only the computer to offer (no game server in this build): Play goes straight to New game.
    expect(card(/^Play/).getAttribute('href')).toBe('/play/?new=choose')
  })

  it('shows where the player is in the tutorial', () => {
    window.localStorage.setItem('mean-chess:tutorial:v1', JSON.stringify({ lesson: 3, finished: false }))
    const { unmount } = render(<WelcomeApp />)
    expect(card(/Tutorial/).textContent).toContain(`Continue at lesson 4 of ${LESSONS.length}`)
    unmount()
    window.localStorage.setItem('mean-chess:tutorial:v1', JSON.stringify({ lesson: 0, finished: true }))
    render(<WelcomeApp />)
    expect(card(/Tutorial/).textContent).toContain('Done.')
    expect(card(/Tutorial/).textContent).not.toContain('Start here')
  })
})
