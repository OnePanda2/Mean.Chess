/**
 * The app icon, decision D-58: icon B, "the Warlord", the game's own king on the Mean board. One
 * description, two outputs: Android vector drawables, crisp at every size (the launcher and the splash
 * screen), and SVG, which tools/make-app-icon.ts renders into the few PNGs that need pixels.
 *
 * Everything is drawn on Android's adaptive-icon canvas, 108 units square. Launchers show the middle
 * 72 units, cut to their own shape, and the safe zone (a circle 66 units across) is never cut.
 */

export interface Shape {
  readonly d: string
  readonly fill?: string
  readonly fillAlpha?: number
  readonly stroke?: string
  readonly strokeWidth?: number
  /** Where the path overlaps itself it leaves a hole: the visor cut out of the one-colour king. */
  readonly evenOdd?: boolean
}

/** Shapes drawn at `scale`, with their point `origin` placed at `at` (SVG: translate scale translate). */
export interface Group {
  readonly at: readonly [number, number]
  readonly scale: number
  readonly origin: readonly [number, number]
  readonly shapes: readonly Shape[]
}

export type Layer = readonly (Shape | Group)[]

export const CANVAS = 108
export const VISIBLE = 72
export const SAFE_RADIUS = 33

const BOARD_LIGHT = '#D6CEBF'
const BOARD_DARK = '#6E6457'
const KING_FILL = '#16161B'
const KING_EDGE = '#0B0B0D'
const VISOR = '#D7263F'
const WHITE = '#FFFFFF'

/** The Warlord king from src/components/pieces/VectorPiece.tsx, on its 100-unit canvas. */
export const KING = {
  cross: 'M46 1 H54 V8 H62 V15 H54 V27 H46 V15 H38 V8 H46 Z',
  crown: 'M24 36 L27 23 L34 30 L41 21 L47 29 L50 25 L53 29 L59 21 L66 30 L73 23 L76 36 Z',
  body: 'M23 35 H77 L75 55 L64 61 H36 L25 55 Z',
  visor: 'M32 43 H68 V47.5 H53 V57 H47 V47.5 H32 Z',
  wings: 'M15 61 L30 57 H70 L85 61 L79 67 H21 Z',
  base: 'M30 67 H70 C70 72 74 77 79 81 H21 C26 77 30 72 30 67 Z',
} as const

const KING_EDGE_WIDTH = 3
const VISOR_EDGE_WIDTH = 1.5

/** The king standing a little above the middle, so the board shows under it. */
const placeKing = (shapes: readonly Shape[]): Group => ({ at: [54, 53], scale: 0.62, origin: [50, 41], shapes })

const body = (d: string): Shape => ({ d, fill: KING_FILL, stroke: KING_EDGE, strokeWidth: KING_EDGE_WIDTH })
const plain = (d: string): Shape => ({ d, fill: WHITE, stroke: WHITE, strokeWidth: KING_EDGE_WIDTH })

/** The Mean board: light squares, with the dark ones in a checker that runs off every edge. */
export const BACKGROUND: Layer = [
  { d: 'M0 0 H108 V108 H0 Z', fill: BOARD_LIGHT },
  {
    d: 'M18 18 H42 V42 H18 Z M66 18 H90 V42 H66 Z M42 42 H66 V66 H42 Z M18 66 H42 V90 H18 Z M66 66 H90 V90 H66 Z M0 42 H18 V66 H0 Z M90 42 H108 V66 H90 Z M42 0 H66 V18 H42 Z M42 90 H66 V108 H42 Z',
    fill: BOARD_DARK,
  },
]

/** The king and its shadow. Android moves this layer a little over the board (parallax). */
export const FOREGROUND: Layer = [
  { d: 'M30 80 A24 3.5 0 1 0 78 80 A24 3.5 0 1 0 30 80 Z', fill: '#000000', fillAlpha: 0.28 },
  placeKing([
    body(KING.cross),
    body(KING.crown),
    body(KING.body),
    { d: KING.visor, fill: VISOR, stroke: KING_EDGE, strokeWidth: VISOR_EDGE_WIDTH },
    body(KING.wings),
    body(KING.base),
  ]),
]

/** Android 13+ "themed icons": the king alone, in one colour the phone chooses, visor cut out. */
export const MONOCHROME: Layer = [
  placeKing([
    plain(KING.cross),
    plain(KING.crown),
    { d: `${KING.body} ${KING.visor}`, fill: WHITE, evenOdd: true },
    { d: KING.body, stroke: WHITE, strokeWidth: KING_EDGE_WIDTH },
    plain(KING.wings),
    plain(KING.base),
  ]),
]

const isGroup = (item: Shape | Group): item is Group => 'shapes' in item
const num = (n: number) => String(Number(n.toFixed(4)))

// --- Android vector drawables -------------------------------------------------------------------

const GENERATED = '<!-- Made by tools/make-app-icon.ts from tools/appIcon.ts (D-58). Edit those, not this file. -->'

function vectorPath(shape: Shape, indent: string): string {
  const attributes = [
    `android:pathData="${shape.d}"`,
    shape.fill === undefined ? null : `android:fillColor="${shape.fill}"`,
    shape.fillAlpha === undefined ? null : `android:fillAlpha="${num(shape.fillAlpha)}"`,
    shape.evenOdd === true ? 'android:fillType="evenOdd"' : null,
    shape.stroke === undefined ? null : `android:strokeColor="${shape.stroke}"`,
    shape.strokeWidth === undefined ? null : `android:strokeWidth="${num(shape.strokeWidth)}"`,
  ].filter((a) => a !== null)
  return `${indent}<path\n${attributes.map((a) => `${indent}    ${a}`).join('\n')} />`
}

function vectorItem(item: Shape | Group): string {
  if (!isGroup(item)) return vectorPath(item, '    ')
  // A vector group scales, then moves; nesting three of them gives translate · scale · translate.
  const [x, y] = item.at
  const [ox, oy] = item.origin
  return [
    `    <group android:translateX="${num(x)}" android:translateY="${num(y)}">`,
    `        <group android:scaleX="${num(item.scale)}" android:scaleY="${num(item.scale)}">`,
    `            <group android:translateX="${num(-ox)}" android:translateY="${num(-oy)}">`,
    ...item.shapes.map((s) => vectorPath(s, '                ')),
    '            </group>',
    '        </group>',
    '    </group>',
  ].join('\n')
}

export function vectorDrawable(layer: Layer): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    GENERATED,
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    `    android:width="${String(CANVAS)}dp"`,
    `    android:height="${String(CANVAS)}dp"`,
    `    android:viewportWidth="${String(CANVAS)}"`,
    `    android:viewportHeight="${String(CANVAS)}">`,
    ...layer.map(vectorItem),
    '</vector>',
    '',
  ].join('\n')
}

/** The launcher icon from Android 8 on: board behind, king in front, plus the themed-icon king. */
export const ADAPTIVE_ICON = [
  '<?xml version="1.0" encoding="utf-8"?>',
  GENERATED,
  '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
  '    <background android:drawable="@drawable/ic_launcher_background" />',
  '    <foreground android:drawable="@drawable/ic_launcher_foreground" />',
  '    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />',
  '</adaptive-icon>',
  '',
].join('\n')

/**
 * The splash screen's icon before Android 12, where the splash library draws it 288 dp wide and shows
 * a circle 192 dp across: two thirds, the same middle 72 units a launcher shows.
 */
export const SPLASH_ICON = [
  '<?xml version="1.0" encoding="utf-8"?>',
  GENERATED,
  '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">',
  '    <item android:drawable="@drawable/ic_launcher_background" />',
  '    <item android:drawable="@drawable/ic_launcher_foreground" />',
  '</layer-list>',
  '',
].join('\n')

// --- SVG, for the PNGs and previews -------------------------------------------------------------

function svgShape(shape: Shape): string {
  const attributes = [
    `d="${shape.d}"`,
    `fill="${shape.fill ?? 'none'}"`,
    shape.fillAlpha === undefined ? null : `fill-opacity="${num(shape.fillAlpha)}"`,
    shape.evenOdd === true ? 'fill-rule="evenodd"' : null,
    shape.stroke === undefined ? null : `stroke="${shape.stroke}"`,
    shape.strokeWidth === undefined ? null : `stroke-width="${num(shape.strokeWidth)}"`,
  ].filter((a) => a !== null)
  return `<path ${attributes.join(' ')}/>`
}

function svgItem(item: Shape | Group): string {
  if (!isGroup(item)) return svgShape(item)
  const [x, y] = item.at
  const [ox, oy] = item.origin
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${num(item.scale)}) translate(${num(-ox)} ${num(-oy)})">${item.shapes.map(svgShape).join('')}</g>`
}

export type Cut = 'square' | 'rounded' | 'circle'

/**
 * The icon as one SVG, `size` pixels square. `view` is the part of the canvas shown: the 72 units a
 * launcher shows, or all 108. `cut` shapes it, with `inset` (a fraction of the size) left clear around.
 */
export function iconSvg(options: { size: number; layers: readonly Layer[]; view?: 'visible' | 'canvas'; cut?: Cut; inset?: number }): string {
  const { size, layers, view = 'visible', cut = 'square', inset = 0 } = options
  const span = view === 'visible' ? VISIBLE : CANVAS
  const start = (CANVAS - span) / 2
  const margin = span * inset
  const box = span - 2 * margin
  const clip =
    cut === 'circle'
      ? `<circle cx="54" cy="54" r="${num(box / 2)}"/>`
      : `<rect x="${num(start + margin)}" y="${num(start + margin)}" width="${num(box)}" height="${num(box)}" rx="${cut === 'rounded' ? num(box * 0.16) : '0'}"/>`
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}" viewBox="${num(start)} ${num(start)} ${num(span)} ${num(span)}">`,
    `<defs><clipPath id="cut">${clip}</clipPath></defs>`,
    `<g clip-path="url(#cut)">${layers.flatMap((layer) => layer.map(svgItem)).join('')}</g>`,
    '</svg>',
  ].join('')
}
