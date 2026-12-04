import { afterEach, describe, expect, it, vi } from 'vitest'
import { APPEARANCE_KEY } from '../../src/app/appearance.ts'
import { feedback, moveSound, VIBRATION } from '../../src/app/feedback.ts'
import { playSound, SOUND_NAMES, unlockAudio } from '../../src/app/sound.ts'
import { currentPosition, newGame, parseMeanFen, play } from '../../src/engine/index.ts'

function soundAfter(fen: string, move: string) {
  const parsed = parseMeanFen(fen)
  if (!parsed.ok) throw new Error(parsed.error)
  const game = play(newGame(parsed.position), move)
  const last = game.moves.at(-1)
  if (!last) throw new Error('the move was not played')
  return { kind: last.kind, sound: moveSound(last, currentPosition(game)) }
}

describe('which sound a move makes', () => {
  it('a quiet move knocks', () => {
    expect(soundAfter('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1d1')).toEqual({ kind: 'normal', sound: 'move' })
  })

  it('a capture strikes', () => {
    expect(soundAfter('k7/8/8/4r2R/8/8/8/K7 w - - 0 1', 'h5e5')).toEqual({ kind: 'capture', sound: 'capture' })
  })

  it('en passant is a capture too', () => {
    expect(soundAfter('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toEqual({ kind: 'en-passant', sound: 'capture' })
  })

  it('the king eating his own piece crunches', () => {
    expect(soundAfter('k7/8/8/8/8/8/5PPP/4r1K1 w - - 0 1', 'g1f2')).toEqual({ kind: 'self-capture', sound: 'sacrifice' })
  })

  it('a move that gives check warns, even when it also captures', () => {
    expect(soundAfter('k7/8/8/8/8/8/8/K6R w - - 0 1', 'h1h8').sound).toBe('check')
    expect(soundAfter('k6r/8/8/8/8/8/8/K6R w - - 0 1', 'h1h8')).toEqual({ kind: 'capture', sound: 'check' })
  })

  it('a royal move gets the big one', () => {
    const { kind, sound } = soundAfter('8/8/8/8/8/4k3/4P3/4K3 w - - 0 1', 'e1e3')
    expect(['royal-capture', 'royal-slaughter']).toContain(kind)
    expect(sound).toBe('royal')
  })

  it('every sound has a buzz, and the winning ones buzz hardest', () => {
    for (const name of SOUND_NAMES) expect(VIBRATION[name]).toBeDefined()
    expect([VIBRATION.royal, VIBRATION.win, VIBRATION.move]).toEqual(['heavy', 'heavy', 'light'])
  })
})

describe('sounds never break the game', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('without Web Audio, every sound is silently skipped', () => {
    expect(globalThis.AudioContext).toBeUndefined()
    expect(() => {
      unlockAudio()
      for (const name of SOUND_NAMES) {
        playSound(name, 'classic')
        playSound(name, 'chiptune')
      }
    }).not.toThrow()
  })

  it('a broken audio device is skipped too', () => {
    vi.stubGlobal('AudioContext', function BrokenAudioContext() {
      throw new Error('no audio device')
    })
    expect(() => {
      playSound('win', 'classic')
    }).not.toThrow()
  })

  it('with sound switched on, feedback still never throws', () => {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ theme: 'arcade', sound: true, vibration: true }))
    expect(() => {
      for (const name of SOUND_NAMES) feedback(name)
    }).not.toThrow()
  })
})
