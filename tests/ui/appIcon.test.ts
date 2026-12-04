import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ADAPTIVE_ICON,
  BACKGROUND,
  CANVAS,
  FOREGROUND,
  KING,
  MONOCHROME,
  SAFE_RADIUS,
  SPLASH_ICON,
  STORE_FOREGROUND,
  vectorDrawable,
  type Group,
  type Layer,
} from '../../tools/appIcon.ts'

// Vitest runs from the repository root. (jsdom's own URL class isn't one node:fs accepts.)
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8').replaceAll('\r\n', '\n')
const res = (path: string) => read(`android/app/src/main/res/${path}`)

/** The corners of a path made of absolute M, L, H, V, C and Z (a curve stays inside its control points). */
function corners(d: string): [number, number][] {
  const points: [number, number][] = []
  let at: [number, number] = [0, 0]
  for (const [, command, args] of d.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)) {
    const n = (args ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number)
    if (command === 'H') at = [n[0] ?? 0, at[1]]
    else if (command === 'V') at = [at[0], n[0] ?? 0]
    else if (command !== 'Z') {
      for (let i = 0; i + 1 < n.length; i += 2) points.push([n[i] ?? 0, n[i + 1] ?? 0])
      at = points.at(-1) ?? at
      continue
    }
    points.push(at)
  }
  return points
}

/** How far the kings in a layer reach from the middle, outline included. */
function reach(layer: Layer): number {
  const kings = layer.filter((item): item is Group => 'shapes' in item && item.scale !== 1)
  expect(kings.length).toBeGreaterThan(0)
  const centre = CANVAS / 2
  return Math.max(
    ...kings.flatMap((king) =>
      king.shapes.flatMap((shape) =>
        corners(shape.d).map(([x, y]) => {
          const px = king.at[0] + king.scale * (x - king.origin[0])
          const py = king.at[1] + king.scale * (y - king.origin[1])
          return Math.hypot(px - centre, py - centre) + (king.scale * (shape.strokeWidth ?? 0)) / 2
        }),
      ),
    ),
  )
}

describe('the app icon (D-62: the Kill Shot on phones, D-58: the Warlord on the store)', () => {
  it('in the Android project is the one tools/appIcon.ts describes (else run node tools/make-app-icon.ts)', () => {
    expect(res('drawable/ic_launcher_background.xml')).toBe(vectorDrawable(BACKGROUND))
    expect(res('drawable/ic_launcher_foreground.xml')).toBe(vectorDrawable(FOREGROUND))
    expect(res('drawable/ic_launcher_monochrome.xml')).toBe(vectorDrawable(MONOCHROME))
    expect(res('mipmap-anydpi-v26/ic_launcher.xml')).toBe(ADAPTIVE_ICON)
    expect(res('mipmap-anydpi-v26/ic_launcher_round.xml')).toBe(ADAPTIVE_ICON)
    expect(res('drawable/splash_icon.xml')).toBe(SPLASH_ICON)
    expect(res('drawable-v31/splash_icon.xml')).toBe(ADAPTIVE_ICON)
  })

  it('draws the game’s own Warlord king', () => {
    const piece = read('src/components/pieces/VectorPiece.tsx')
    for (const d of Object.values(KING)) expect(piece).toContain(`d="${d}"`)
  })

  it('keeps both halves of the cut king, outline included, inside the safe zone no launcher shape cuts', () => {
    const halves = FOREGROUND.filter((item): item is Group => 'shapes' in item && item.clip !== undefined)
    expect(halves).toHaveLength(2)
    expect(reach(FOREGROUND)).toBeLessThanOrEqual(SAFE_RADIUS)
    expect(reach(MONOCHROME)).toBeLessThanOrEqual(SAFE_RADIUS)
  })

  it('bleeds: a red blade across the king and red running from the cut', () => {
    const red = FOREGROUND.flatMap((item) => ('shapes' in item ? item.shapes : [item])).filter(
      (s) => s.fill === '#D7263F',
    )
    // The visor in each half, the drips and the blade.
    expect(red.length).toBeGreaterThanOrEqual(4)
    expect(res('drawable/ic_launcher_foreground.xml')).toContain('<clip-path')
  })

  it('keeps the whole Warlord for the Play Store listing', () => {
    expect(reach(STORE_FOREGROUND)).toBeLessThanOrEqual(SAFE_RADIUS)
    expect(STORE_FOREGROUND.some((item) => 'shapes' in item && item.clip !== undefined)).toBe(false)
  })

  it('splash screen: the icon on the Mean background, not Android’s default robot', () => {
    const styles = res('values/styles.xml')
    expect(styles).toContain('<item name="windowSplashScreenBackground">@color/mean_background</item>')
    expect(styles).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>')
  })
})
