import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ADAPTIVE_ICON,
  BACKGROUND,
  CANVAS,
  DEVIL_HORN,
  FOREGROUND,
  KING,
  LASER_EYE,
  MONOCHROME,
  SAFE_RADIUS,
  SPLASH_ICON,
  STORE_KING,
  storeIconSvg,
  VISIBLE,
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

describe('the app icon (D-62: the Kill Shot on phones; D-64: the horned Warlord on the store)', () => {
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

  it('Play Store: the Warlord exactly as on the board, on the phone icon’s bone, horns and laser eyes added', () => {
    const svg = storeIconSvg(512)
    for (const d of Object.values(KING)) expect(svg).toContain(`d="${d}"`)
    expect(svg).toContain('stop-color="#F6F1E8"')
    expect(svg).not.toContain('#6E6457') // no board behind him any more
    expect(svg).toContain(`d="${DEVIL_HORN.d}"`)
    // The horn, the glow and the spark, each drawn for one side and mirrored for the other.
    expect(svg.match(/<use href="#store-evil-\d" transform="translate\(100 0\) scale\(-1 1\)"\/>/g)).toHaveLength(3)
  })

  it('Play Store: the horns and the eyes’ flare stay clear of the corners the store rounds off', () => {
    const { at, scale, origin } = STORE_KING
    const placed = ([x, y]: readonly [number, number]): [number, number] => [
      at[0] + scale * (x - origin[0]),
      at[1] + scale * (y - origin[1]),
    ]
    const { x, y, flare } = LASER_EYE
    const points = [...corners(DEVIL_HORN.d), [x - flare, y] as const, [x + flare, y] as const]
    for (const point of points) {
      // Left and mirrored right: inside the circle the store's square fits round, never in a corner.
      for (const side of [point, [100 - point[0], point[1]] as const]) {
        const [px, py] = placed(side)
        expect(Math.hypot(px - CANVAS / 2, py - CANVAS / 2)).toBeLessThanOrEqual(VISIBLE / 2)
      }
    }
  })

  it('Play Store: the icon file is 512 × 512', () => {
    const png = readFileSync(join(process.cwd(), 'store/play-icon-512.png'))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512])
  })

  it('splash screen: the icon on the Mean background, not Android’s default robot', () => {
    const styles = res('values/styles.xml')
    expect(styles).toContain('<item name="windowSplashScreenBackground">@color/mean_background</item>')
    expect(styles).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>')
  })
})
