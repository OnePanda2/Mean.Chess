import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { WelcomeApp } from '../../src/app/WelcomeApp.tsx'
import { LESSONS } from '../../src/app/lessons.ts'
import { exportGame, newGame, play } from '../../src/engine/index.ts'

const choices = () => within(screen.getByRole('navigation', { name: 'Get started' }))
const card = (name: RegExp) => choices().getByRole('link', { name })

describe('the welcome page', () => {
  it('offers the tutorial and a game', () => {
    render(<WelcomeApp />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mean Chess')
    expect(card(/^Start here.*Tutorial/).getAttribute('href')).toBe('/tutorial/')
    expect(card(/Learn how to play/).textContent).toContain(`${LESSONS.length} short lessons`)
    expect(card(/^Play/).getAttribute('href')).toBe('/play/?new=choose')
    expect(screen.getByRole('link', { name: 'Read the full rules →' }).getAttribute('href')).toBe('/rules/')
  })

  it('offers to continue a game in progress', () => {
    window.localStorage.setItem('mean-chess:game:v1', exportGame(play(newGame(), 'e2e4')))
    render(<WelcomeApp />)
    expect(card(/^Play/).getAttribute('href')).toBe('/play/')
    expect(card(/^Play/).textContent).toContain('Continue your game')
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
    expect(dialog.getByRole('link', { name: 'Continue game' }).getAttribute('href')).toBe('/play/')
    expect(dialog.getByRole('link', { name: 'New game' }).getAttribute('href')).toBe('/play/?new=computer')
    // Closed, both choices stay on the page.
    await user.click(dialog.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(card(/^Play/).getAttribute('href')).toBe('/play/')
    expect(screen.getByRole('link', { name: 'Start a new game instead' }).getAttribute('href')).toBe('/play/?new=computer')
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
    expect(screen.queryByRole('link', { name: 'Start a new game instead' })).toBeNull()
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
