/**
 * Writes the app icon and splash screen into the Android project (docs/MOBILE-BLUEPRINT.md §5.5, B4):
 * icon C, the Kill Shot (D-62). Writes the Play Store icon into store/: the Warlord with devil horns
 * and laser eyes (D-64).
 * All from tools/appIcon.ts. Run it again after changing that.
 *
 *   node tools/make-app-icon.ts
 *
 * Android 8 and later (almost every phone) use the vector drawables, sharp at any size. The PNGs are
 * for Android 7 launchers and the store, drawn by the Chromium that Playwright installs for the
 * end-to-end tests, so no image library is needed.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import {
  ADAPTIVE_ICON,
  BACKGROUND,
  FOREGROUND,
  iconSvg,
  MONOCHROME,
  SPLASH_ICON,
  storeIconSvg,
  vectorDrawable,
  type Cut,
} from './appIcon.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const res = join(root, 'android/app/src/main/res')

function write(path: string, content: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
  console.log(`wrote ${path.slice(root.length + 1)}`)
}

// Capacitor's placeholder icon and splash, and Android Studio's sample layers, replaced below.
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 } as const
const OLD = [
  'drawable-v24/ic_launcher_foreground.xml',
  'values/ic_launcher_background.xml',
  'drawable/splash.png',
  ...Object.keys(DENSITIES).flatMap((d) => [`mipmap-${d}/ic_launcher_foreground.png`, `drawable-port-${d}/splash.png`, `drawable-land-${d}/splash.png`]),
]
for (const file of OLD) rmSync(join(res, file), { force: true })

write(join(res, 'drawable/ic_launcher_background.xml'), vectorDrawable(BACKGROUND))
write(join(res, 'drawable/ic_launcher_foreground.xml'), vectorDrawable(FOREGROUND))
write(join(res, 'drawable/ic_launcher_monochrome.xml'), vectorDrawable(MONOCHROME))
write(join(res, 'mipmap-anydpi-v26/ic_launcher.xml'), ADAPTIVE_ICON)
write(join(res, 'mipmap-anydpi-v26/ic_launcher_round.xml'), ADAPTIVE_ICON)
write(join(res, 'drawable/splash_icon.xml'), SPLASH_ICON)
// Android 12 and later draw the splash icon themselves, from the launcher icon's two layers.
write(join(res, 'drawable-v31/splash_icon.xml'), ADAPTIVE_ICON)

const COLOUR = [BACKGROUND, FOREGROUND]
/** Android 7 launchers: 48 dp, with 2 dp clear around (Google's legacy icon grid). */
const LEGACY_DP = 48
const LEGACY_INSET = 2 / 48

async function startBrowser() {
  try {
    return await chromium.launch()
  } catch (error) {
    // Without Playwright's own browser (npx playwright install chromium), an installed Edge or Chrome will do.
    for (const channel of ['msedge', 'chrome']) {
      try {
        return await chromium.launch({ channel })
      } catch {
        // try the next one
      }
    }
    throw error
  }
}

const browser = await startBrowser()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  const draw = async (path: string, size: number, svg: string, opaque: boolean) => {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`)
    write(path, await page.screenshot({ omitBackground: !opaque, clip: { x: 0, y: 0, width: size, height: size } }))
  }
  const png = (path: string, size: number, cut: Cut, inset: number, opaque: boolean) =>
    draw(path, size, iconSvg({ size, layers: COLOUR, cut, inset }), opaque)
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const size = LEGACY_DP * scale
    await png(join(res, `mipmap-${density}/ic_launcher.png`), size, 'rounded', LEGACY_INSET, false)
    await png(join(res, `mipmap-${density}/ic_launcher_round.png`), size, 'circle', LEGACY_INSET, false)
  }
  // Google Play: 512 × 512, full square; the store rounds the corners itself. The founder chose the
  // Kill Shot for phones (D-62) and, for the store, the whole Warlord with horns and laser eyes (D-64).
  // Play asks for a 32-bit PNG with alpha. A screenshot of an opaque picture comes out 24-bit, so
  // this one goes through a canvas, whose PNGs always carry alpha (every pixel is still opaque).
  const svg = storeIconSvg(512)
  const markup = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  // Runs in the page (a string, as this file is typed without the browser's DOM).
  const rgba = await page.evaluate<string>(`(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(markup)})
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 512
    canvas.getContext('2d').drawImage(image, 0, 0, 512, 512)
    return canvas.toDataURL('image/png').split(',')[1]
  })()`)
  write(join(root, 'store/play-icon-512.png'), Buffer.from(rgba, 'base64'))
} finally {
  await browser.close()
}
