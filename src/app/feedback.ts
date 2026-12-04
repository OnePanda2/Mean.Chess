/**
 * What the player hears and feels when a move lands (docs/MOBILE-BLUEPRINT.md §5.12, B1): a sound
 * (website and app, if switched on) and a buzz (the app only). The board calls these once per new
 * move and once per new ending, never for a position that was simply loaded or undone.
 */
import { isInCheck, type Move, type Position } from '../engine/index.ts'
import { vibrate, type Vibration } from '../platform/index.ts'
import { loadAppearance } from './appearance.ts'
import { playSound, unlockAudio, type SoundName } from './sound.ts'
import { themeById } from './themes.ts'

/** The sound for a move, from the board after it. Royal moves win the game; they get the big one. */
export function moveSound(move: Move, after: Position): SoundName {
  if (move.kind === 'royal-capture' || move.kind === 'royal-slaughter') return 'royal'
  if (move.kind === 'self-capture') return 'sacrifice'
  if (isInCheck(after.board, after.sideToMove)) return 'check'
  if (move.kind === 'capture' || move.kind === 'en-passant') return 'capture'
  return 'move'
}

/** How hard the phone buzzes for each sound. */
export const VIBRATION: Record<SoundName, Vibration> = {
  move: 'light',
  capture: 'medium',
  sacrifice: 'medium',
  check: 'medium',
  royal: 'heavy',
  win: 'heavy',
  draw: 'light',
}

/** Plays a sound and buzzes, as the player's settings allow. */
export function feedback(sound: SoundName): void {
  const appearance = loadAppearance()
  if (appearance.sound) playSound(sound, themeById(appearance.theme).sound)
  if (appearance.vibration) vibrate(VIBRATION[sound])
}

let unlocking = false

/** Audio stays locked until the player touches the page; unlock it on the first touch or key. */
export function prepareFeedback(): void {
  if (unlocking || typeof window === 'undefined') return
  unlocking = true
  const unlock = () => {
    unlockAudio()
  }
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true })
  window.addEventListener('keydown', unlock, { capture: true })
}
