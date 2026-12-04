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
  vectorDrawable,
  type Group,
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

describe('the app icon (D-58: the Warlord)', () => {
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

  it('keeps the whole king, outline included, inside the safe zone no launcher shape cuts', () => {
    const king = FOREGROUND.find((item): item is Group => 'shapes' in item)
    expect(king).toBeDefined()
    if (king === undefined) return
    const centre = CANVAS / 2
    const furthest = Math.max(
      ...king.shapes.flatMap((shape) =>
        corners(shape.d).map(([x, y]) => {
          const px = king.at[0] + king.scale * (x - king.origin[0])
          const py = king.at[1] + king.scale * (y - king.origin[1])
          return Math.hypot(px - centre, py - centre) + (king.scale * (shape.strokeWidth ?? 0)) / 2
        }),
      ),
    )
    expect(furthest).toBeLessThanOrEqual(SAFE_RADIUS)
  })

  it('splash screen: the icon on the Mean background, not Android’s default robot', () => {
    const styles = res('values/styles.xml')
    expect(styles).toContain('<item name="windowSplashScreenBackground">@color/mean_background</item>')
    expect(styles).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>')
  })
})
