import type { SoundFlavour } from './sound.ts'
import { styleSystemBars } from '../platform/index.ts'

/** Visual themes. Each is a set of CSS custom properties keyed by [data-theme] (styles/themes.css). */
export type ThemeId =
  | 'mean'
  | 'sugar'
  | 'arcade'
  | 'picnic'
  | 'toybox'
  | 'toybox-sky'
  | 'toybox-mint'
  | 'toybox-mango'
  | 'toybox-lavender'
export type PieceStyle = 'vector' | 'pixel'

export interface Theme {
  readonly id: ThemeId
  readonly name: string
  readonly tagline: string
  readonly pieceStyle: PieceStyle
  /** Browser UI colour (<meta name="theme-color">). */
  readonly chrome: string
  /** A light page: the app's status bar then uses dark icons. */
  readonly light: boolean
  readonly sound: SoundFlavour
}

const MEAN: Theme = {
  id: 'mean',
  name: 'Mean',
  tagline: 'Bone, umber and blood. The original.',
  pieceStyle: 'vector',
  chrome: '#0b0b0d',
  light: false,
  sound: 'classic',
}

export const THEMES: readonly Theme[] = [
  MEAN,
  { id: 'sugar', name: 'Sugar', tagline: 'Pink, sweet and completely ruthless.', pieceStyle: 'vector', chrome: '#ffe3ee', light: true, sound: 'classic' },
  { id: 'arcade', name: 'Arcade', tagline: 'Eight bits of betrayal.', pieceStyle: 'pixel', chrome: '#1d2b53', light: false, sound: 'chiptune' },
  { id: 'picnic', name: 'Picnic', tagline: 'A sunny afternoon of regicide.', pieceStyle: 'vector', chrome: '#fbf3df', light: true, sound: 'classic' },
  // Toybox (D-63): one look for children, rounded and chunky, in five board colours.
  { id: 'toybox', name: 'Toybox', tagline: 'The same cruelty, now in chunky plastic.', pieceStyle: 'vector', chrome: '#0b0b0d', light: false, sound: 'classic' },
  { id: 'toybox-sky', name: 'Toybox Sky', tagline: 'Blue skies, no mercy.', pieceStyle: 'vector', chrome: '#0b0b0d', light: false, sound: 'classic' },
  { id: 'toybox-mint', name: 'Toybox Mint', tagline: 'Fresh, cool and utterly heartless.', pieceStyle: 'vector', chrome: '#0b0b0d', light: false, sound: 'classic' },
  { id: 'toybox-mango', name: 'Toybox Mango', tagline: 'Sweet, sunny and out for blood.', pieceStyle: 'vector', chrome: '#0b0b0d', light: false, sound: 'classic' },
  { id: 'toybox-lavender', name: 'Toybox Lavender', tagline: 'Soft colours, hard feelings.', pieceStyle: 'vector', chrome: '#0b0b0d', light: false, sound: 'classic' },
]

export const DEFAULT_THEME: ThemeId = 'mean'

export const isThemeId = (value: unknown): value is ThemeId => THEMES.some((theme) => theme.id === value)

export function themeById(id: ThemeId): Theme {
  return THEMES.find((theme) => theme.id === id) ?? MEAN
}

/** Switches the whole page to `id`. index.html applies the saved theme before first paint. */
export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeById(id).chrome)
  styleSystemBars(themeById(id).light)
}
