/**
 * The app icons. On phones (the launcher and the splash screen), icon C, "the Kill Shot" (D-62): the
 * game's own Warlord king cut in two by a red blade, bleeding, on pale bone. On the Play Store listing,
 * icon B, "the Warlord" (D-58): the same king whole, on the Mean board. One description, two outputs:
 * Android vector drawables, crisp at every size, and SVG, which tools/make-app-icon.ts renders into the
 * few PNGs that need pixels (Android 7 launchers and the store).
 *
 * Everything is drawn on Android's adaptive-icon canvas, 108 units square. Launchers show the middle
 * 72 units, cut to their own shape, and the safe zone (a circle 66 units across) is never cut.
 */

/** A radial gradient in canvas units: colour stops from the centre (0) out to the radius (1). */
export interface Gradient {
  readonly cx: number
  readonly cy: number
  readonly r: number
  readonly stops: readonly (readonly [number, string])[]
}

export interface Shape {
  readonly d: string
  readonly fill?: string
  /** Fills the shape instead of `fill`. */
  readonly gradient?: Gradient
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
  /** Only what falls inside this path (in canvas units) is drawn: one half of the cut king. */
  readonly clip?: string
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

const isGroup = (item: Shape | Group): item is Group => 'shapes' in item
const num = (n: number) => String(Number(n.toFixed(4)))

/** The king standing a little above the middle, so the board shows under it. */
const placeKing = (shapes: readonly Shape[]): Group => ({ at: [54, 53], scale: 0.62, origin: [50, 41], shapes })

const body = (d: string): Shape => ({ d, fill: KING_FILL, stroke: KING_EDGE, strokeWidth: KING_EDGE_WIDTH })
const plain = (d: string): Shape => ({ d, fill: WHITE, stroke: WHITE, strokeWidth: KING_EDGE_WIDTH })

/** The Warlord in colour: black, with his red visor. */
const WARLORD: readonly Shape[] = [
  body(KING.cross),
  body(KING.crown),
  body(KING.body),
  { d: KING.visor, fill: VISOR, stroke: KING_EDGE, strokeWidth: VISOR_EDGE_WIDTH },
  body(KING.wings),
  body(KING.base),
]

/** The Warlord in one colour, visor cut out, for Android 13+ themed icons. */
const WARLORD_PLAIN: readonly Shape[] = [
  plain(KING.cross),
  plain(KING.crown),
  { d: `${KING.body} ${KING.visor}`, fill: WHITE, evenOdd: true },
  { d: KING.body, stroke: WHITE, strokeWidth: KING_EDGE_WIDTH },
  plain(KING.wings),
  plain(KING.base),
]

const polygon = (points: readonly (readonly [number, number])[]): string =>
  `M${points.map(([x, y]) => `${num(x)} ${num(y)}`).join(' L')} Z`

// --- C, "the Kill Shot": the launcher and the splash screen (D-62) -----------------------------

/**
 * The blade's line runs from (0, 81.7) to (108, 22.3). The king is cut along it and the halves pulled
 * apart: the lower one 1 left and 4 down, the upper one 1 right and 4 up. The whole picture sits 1
 * higher than the sketch, and the king a little smaller, so his base stays inside the safe zone.
 */
const LIFT = -1
export const LOWER_HALF = { dx: -1, dy: 4 + LIFT } as const
export const UPPER_HALF = { dx: 1, dy: -4 + LIFT } as const
const CUT_KING_SCALE = 0.6
const LOWER_CUT = polygon([
  [0 + LOWER_HALF.dx, 81.7 + LOWER_HALF.dy],
  [108 + LOWER_HALF.dx, 22.3 + LOWER_HALF.dy],
  [108 + LOWER_HALF.dx, 108 + LOWER_HALF.dy],
  [0 + LOWER_HALF.dx, 108 + LOWER_HALF.dy],
])
const UPPER_CUT = polygon([
  [0 + UPPER_HALF.dx, 0 + UPPER_HALF.dy],
  [108 + UPPER_HALF.dx, 0 + UPPER_HALF.dy],
  [108 + UPPER_HALF.dx, 22.3 + UPPER_HALF.dy],
  [0 + UPPER_HALF.dx, 81.7 + UPPER_HALF.dy],
])

/** A half of the king, moved by `half` and cut along the blade. */
const halfKing = (shapes: readonly Shape[], half: { dx: number; dy: number }, clip: string): Group => ({
  at: [54 + half.dx, 53 + half.dy],
  scale: CUT_KING_SCALE,
  origin: [50, 41],
  shapes,
  clip,
})

/** Pale bone with a soft light in the middle, so the black king and the red blade stand out. */
export const BACKGROUND: Layer = [
  {
    d: 'M0 0 H108 V108 H0 Z',
    gradient: {
      cx: 54,
      cy: 48.6,
      r: 66.96,
      stops: [
        [0, '#F6F1E8'],
        [1, '#CFC6B6'],
      ],
    },
  },
]

/** The cut king, blood running from the lower half, and the blade across. */
export const FOREGROUND: Layer = [
  { d: 'M31 80 A23 3.4 0 1 0 77 80 A23 3.4 0 1 0 31 80 Z', fill: '#000000', fillAlpha: 0.18 },
  halfKing(WARLORD, LOWER_HALF, LOWER_CUT),
  {
    at: [LOWER_HALF.dx, LOWER_HALF.dy],
    scale: 1,
    origin: [0, 0],
    shapes: [
      {
        d: 'M43 56.5 H45.6 V65.5 A1.3 1.3 0 0 1 43 65.5 Z M60.6 47.4 H62.8 V53.4 A1.1 1.1 0 0 1 60.6 53.4 Z',
        fill: VISOR,
      },
    ],
  },
  halfKing(WARLORD, UPPER_HALF, UPPER_CUT),
  { d: 'M10 75.2 L53.6 48.4 L99 26.2 L56.4 52.5 Z', fill: VISOR },
]

/** Android 13+ "themed icons": the two halves in one colour the phone chooses, the cut left open. */
export const MONOCHROME: Layer = [
  halfKing(WARLORD_PLAIN, LOWER_HALF, LOWER_CUT),
  halfKing(WARLORD_PLAIN, UPPER_HALF, UPPER_CUT),
]

// --- B, "the Warlord": the Play Store listing (D-58) --------------------------------------------

/** The Mean board: light squares, with the dark ones in a checker that runs off every edge. */
export const STORE_BACKGROUND: Layer = [
  { d: 'M0 0 H108 V108 H0 Z', fill: BOARD_LIGHT },
  {
    d: 'M18 18 H42 V42 H18 Z M66 18 H90 V42 H66 Z M42 42 H66 V66 H42 Z M18 66 H42 V90 H18 Z M66 66 H90 V90 H66 Z M0 42 H18 V66 H0 Z M90 42 H108 V66 H90 Z M42 0 H66 V18 H42 Z M42 90 H66 V108 H42 Z',
    fill: BOARD_DARK,
  },
]

/** The whole king and his shadow, standing on the board. */
export const STORE_FOREGROUND: Layer = [
  { d: 'M30 80 A24 3.5 0 1 0 78 80 A24 3.5 0 1 0 30 80 Z', fill: '#000000', fillAlpha: 0.28 },
  placeKing(WARLORD),
]

// --- Android vector drawables -------------------------------------------------------------------

const GENERATED =
  '<!-- Made by tools/make-app-icon.ts from tools/appIcon.ts (D-58, D-62). Edit those, not this file. -->'

/** Android's vector gradient, written inline (aapt:attr) so it needs no file of its own. */
function vectorGradient(gradient: Gradient, indent: string): string[] {
  return [
    `${indent}<aapt:attr name="android:fillColor">`,
    `${indent}    <gradient`,
    `${indent}        android:type="radial"`,
    `${indent}        android:centerX="${num(gradient.cx)}"`,
    `${indent}        android:centerY="${num(gradient.cy)}"`,
    `${indent}        android:gradientRadius="${num(gradient.r)}">`,
    ...gradient.stops.map(
      ([offset, color]) => `${indent}        <item android:offset="${num(offset)}" android:color="${color}" />`,
    ),
    `${indent}    </gradient>`,
    `${indent}</aapt:attr>`,
  ]
}

function vectorPath(shape: Shape, indent: string): string {
  const attributes = [
    `android:pathData="${shape.d}"`,
    shape.fill === undefined ? null : `android:fillColor="${shape.fill}"`,
    shape.fillAlpha === undefined ? null : `android:fillAlpha="${num(shape.fillAlpha)}"`,
    shape.evenOdd === true ? 'android:fillType="evenOdd"' : null,
    shape.stroke === undefined ? null : `android:strokeColor="${shape.stroke}"`,
    shape.strokeWidth === undefined ? null : `android:strokeWidth="${num(shape.strokeWidth)}"`,
  ].filter((a) => a !== null)
  const opening = `${indent}<path\n${attributes.map((a) => `${indent}    ${a}`).join('\n')}`
  if (shape.gradient === undefined) return `${opening} />`
  return [`${opening}>`, ...vectorGradient(shape.gradient, `${indent}    `), `${indent}</path>`].join('\n')
}

function vectorItem(item: Shape | Group, indent = '    '): string {
  if (!isGroup(item)) return vectorPath(item, indent)
  if (item.clip !== undefined) {
    // The clip sits in a group of its own, outside the moves below, so it is in canvas units.
    return [
      `${indent}<group>`,
      `${indent}    <clip-path android:pathData="${item.clip}" />`,
      vectorItem({ ...item, clip: undefined }, `${indent}    `),
      `${indent}</group>`,
    ].join('\n')
  }
  // A vector group scales, then moves; nesting three of them gives translate · scale · translate.
  const [x, y] = item.at
  const [ox, oy] = item.origin
  return [
    `${indent}<group android:translateX="${num(x)}" android:translateY="${num(y)}">`,
    `${indent}    <group android:scaleX="${num(item.scale)}" android:scaleY="${num(item.scale)}">`,
    `${indent}        <group android:translateX="${num(-ox)}" android:translateY="${num(-oy)}">`,
    ...item.shapes.map((s) => vectorPath(s, `${indent}            `)),
    `${indent}        </group>`,
    `${indent}    </group>`,
    `${indent}</group>`,
  ].join('\n')
}

export function vectorDrawable(layer: Layer): string {
  const gradients = layer.some((item) => !isGroup(item) && item.gradient !== undefined)
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    GENERATED,
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    ...(gradients ? ['    xmlns:aapt="http://schemas.android.com/aapt"'] : []),
    `    android:width="${String(CANVAS)}dp"`,
    `    android:height="${String(CANVAS)}dp"`,
    `    android:viewportWidth="${String(CANVAS)}"`,
    `    android:viewportHeight="${String(CANVAS)}">`,
    ...layer.map((item) => vectorItem(item)),
    '</vector>',
    '',
  ].join('\n')
}

/** The launcher icon from Android 8 on: background, the cut king in front, plus the themed-icon king. */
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

/** SVG needs ids for gradients and clips; each picture numbers its own. */
interface SvgDefs {
  readonly items: string[]
}

function svgShape(shape: Shape, defs: SvgDefs): string {
  let fill = shape.fill ?? 'none'
  if (shape.gradient !== undefined) {
    const { cx, cy, r, stops } = shape.gradient
    const id = `g${String(defs.items.length)}`
    defs.items.push(
      `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}">${stops.map(([offset, color]) => `<stop offset="${num(offset)}" stop-color="${color}"/>`).join('')}</radialGradient>`,
    )
    fill = `url(#${id})`
  }
  const attributes = [
    `d="${shape.d}"`,
    `fill="${fill}"`,
    shape.fillAlpha === undefined ? null : `fill-opacity="${num(shape.fillAlpha)}"`,
    shape.evenOdd === true ? 'fill-rule="evenodd"' : null,
    shape.stroke === undefined ? null : `stroke="${shape.stroke}"`,
    shape.strokeWidth === undefined ? null : `stroke-width="${num(shape.strokeWidth)}"`,
  ].filter((a) => a !== null)
  return `<path ${attributes.join(' ')}/>`
}

function svgItem(item: Shape | Group, defs: SvgDefs): string {
  if (!isGroup(item)) return svgShape(item, defs)
  const [x, y] = item.at
  const [ox, oy] = item.origin
  const drawn = `<g transform="translate(${num(x)} ${num(y)}) scale(${num(item.scale)}) translate(${num(-ox)} ${num(-oy)})">${item.shapes.map((s) => svgShape(s, defs)).join('')}</g>`
  if (item.clip === undefined) return drawn
  const id = `c${String(defs.items.length)}`
  defs.items.push(`<clipPath id="${id}"><path d="${item.clip}"/></clipPath>`)
  return `<g clip-path="url(#${id})">${drawn}</g>`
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
  const defs: SvgDefs = { items: [] }
  const drawn = layers.flatMap((layer) => layer.map((item) => svgItem(item, defs))).join('')
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}" viewBox="${num(start)} ${num(start)} ${num(span)} ${num(span)}">`,
    `<defs><clipPath id="cut">${clip}</clipPath>${defs.items.join('')}</defs>`,
    `<g clip-path="url(#cut)">${drawn}</g>`,
    '</svg>',
  ].join('')
}
