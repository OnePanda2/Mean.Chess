/**
 * Mean Chess's sound effects (docs/MOBILE-BLUEPRINT.md §5.12): original sounds, synthesised with the
 * Web Audio API. No recordings and no third-party files.
 *
 * Two flavours: "classic" (wood, knocks, a low thrum and a brass sting) for most themes, and
 * "chiptune" (square waves) for Arcade. Nothing here ever throws: without Web Audio, or before the
 * player has touched the page (browsers keep audio locked until then), sounds are simply skipped.
 *
 * This file has no imports, so tools/sound-demo.ts can lift it into the approval demo page unchanged.
 */

export type SoundName = 'move' | 'capture' | 'sacrifice' | 'check' | 'royal' | 'win' | 'draw'
export type SoundFlavour = 'classic' | 'chiptune'

export const SOUND_NAMES: readonly SoundName[] = ['move', 'capture', 'sacrifice', 'check', 'royal', 'win', 'draw']

let context: AudioContext | null = null
let noiseBuffer: AudioBuffer | null = null
let master: GainNode | null = null

function audio(): AudioContext | null {
  if (context) return context
  try {
    const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
    if (!Ctor) return null
    context = new Ctor()
    master = context.createGain()
    master.gain.value = 0.7
    const limiter = context.createDynamicsCompressor()
    master.connect(limiter)
    limiter.connect(context.destination)
    return context
  } catch {
    return null
  }
}

/** Browsers start audio suspended until a tap or key press. Call from any user gesture. */
export function unlockAudio(): void {
  const ctx = audio()
  if (ctx?.state === 'suspended') ctx.resume().catch(() => undefined)
}

function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  // A fixed pseudo-random sequence: the same "wood" every time.
  let seed = 0x2f6b
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    data[i] = (seed / 0x7fffffff) * 2 - 1
  }
  noiseBuffer = buffer
  return buffer
}

interface ToneOptions {
  readonly type: OscillatorType
  readonly freq: number
  readonly to?: number
  readonly at?: number
  readonly dur: number
  readonly gain: number
  readonly attack?: number
}

function tone(ctx: AudioContext, out: AudioNode, o: ToneOptions): void {
  const start = ctx.currentTime + (o.at ?? 0)
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  osc.type = o.type
  osc.frequency.setValueAtTime(o.freq, start)
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(o.to, start + o.dur)
  const attack = o.attack ?? 0.004
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(o.gain, start + attack)
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur)
  osc.connect(env)
  env.connect(out)
  osc.start(start)
  osc.stop(start + o.dur + 0.02)
}

interface NoiseOptions {
  readonly filter: BiquadFilterType | 'none'
  readonly freq?: number
  readonly to?: number
  readonly q?: number
  readonly at?: number
  readonly dur: number
  readonly gain: number
}

function burst(ctx: AudioContext, out: AudioNode, o: NoiseOptions): void {
  const start = ctx.currentTime + (o.at ?? 0)
  const source = ctx.createBufferSource()
  source.buffer = noise(ctx)
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(o.gain, start + 0.003)
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur)
  if (o.filter !== 'none') {
    const filter = ctx.createBiquadFilter()
    filter.type = o.filter
    filter.frequency.setValueAtTime(o.freq ?? 1000, start)
    if (o.to !== undefined) filter.frequency.exponentialRampToValueAtTime(o.to, start + o.dur)
    filter.Q.value = o.q ?? 1
    source.connect(filter)
    filter.connect(env)
  } else {
    source.connect(env)
  }
  env.connect(out)
  // Start at a different point in the noise each time, so repeated taps don't sound machine-made.
  source.start(start, Math.random() * 0.5, o.dur + 0.02)
}

const NOTE = { A3: 220, D4: 293.66, Fs4: 369.99, A4: 440, C5: 523.25, Cs5: 554.37, D5: 587.33, E5: 659.25, G5: 783.99, C6: 1046.5 }

function classic(ctx: AudioContext, out: AudioNode, name: SoundName): void {
  switch (name) {
    case 'move':
      // A wooden piece set down: a short knock with a soft body.
      burst(ctx, out, { filter: 'bandpass', freq: 1900, q: 3, dur: 0.05, gain: 0.55 })
      tone(ctx, out, { type: 'sine', freq: 210, to: 120, dur: 0.07, gain: 0.35 })
      break
    case 'capture':
      // Harder: wood striking wood, twice.
      burst(ctx, out, { filter: 'bandpass', freq: 1300, q: 2, dur: 0.08, gain: 0.8 })
      tone(ctx, out, { type: 'sine', freq: 300, to: 90, dur: 0.1, gain: 0.55 })
      burst(ctx, out, { filter: 'bandpass', freq: 2700, q: 4, at: 0.035, dur: 0.045, gain: 0.35 })
      break
    case 'sacrifice':
      // The king eats his own: a crunch.
      for (const at of [0, 0.028, 0.06, 0.1]) {
        burst(ctx, out, { filter: 'lowpass', freq: 3200, to: 500, q: 1.5, at, dur: 0.07, gain: 0.7 })
      }
      tone(ctx, out, { type: 'sine', freq: 95, to: 45, dur: 0.28, gain: 0.5 })
      break
    case 'check':
      // A short, falling warning.
      tone(ctx, out, { type: 'triangle', freq: NOTE.E5, to: NOTE.Cs5, dur: 0.16, gain: 0.22 })
      tone(ctx, out, { type: 'triangle', freq: NOTE.A4, to: NOTE.Fs4, at: 0.1, dur: 0.22, gain: 0.2 })
      break
    case 'royal':
      // A blade, a hit, and a low thrum under it.
      burst(ctx, out, { filter: 'highpass', freq: 7500, to: 1400, q: 0.8, dur: 0.2, gain: 0.45 })
      burst(ctx, out, { filter: 'bandpass', freq: 850, q: 1.2, at: 0.16, dur: 0.22, gain: 0.75 })
      tone(ctx, out, { type: 'sine', freq: 55, dur: 1.1, gain: 0.75, attack: 0.03, at: 0.14 })
      tone(ctx, out, { type: 'sine', freq: 110, to: 98, dur: 0.7, gain: 0.25, attack: 0.03, at: 0.14 })
      break
    case 'win': {
      // A regal sting: a timpani hit and a rising brass chord.
      tone(ctx, out, { type: 'sine', freq: 82, to: 62, dur: 0.6, gain: 0.55 })
      const chord = [NOTE.D4, NOTE.A4, NOTE.D5, NOTE.Fs4 * 2]
      chord.forEach((freq, i) => {
        brass(ctx, out, freq, i * 0.07, 1.1 - i * 0.07, 0.11)
      })
      break
    }
    case 'draw':
      // Neither side: two soft notes that settle.
      tone(ctx, out, { type: 'triangle', freq: NOTE.A3 * 2, dur: 0.5, gain: 0.16, attack: 0.02 })
      tone(ctx, out, { type: 'triangle', freq: NOTE.D4 * 2, at: 0.18, dur: 0.7, gain: 0.14, attack: 0.02 })
      break
  }
}

/** A soft brass note: a sawtooth through a closing low-pass filter. */
function brass(ctx: AudioContext, out: AudioNode, freq: number, at: number, dur: number, gain: number): void {
  const start = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const filter = ctx.createBiquadFilter()
  const env = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.value = freq
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(freq * 6, start)
  filter.frequency.exponentialRampToValueAtTime(freq * 2, start + dur)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(gain, start + 0.03)
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(filter)
  filter.connect(env)
  env.connect(out)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

function chiptune(ctx: AudioContext, out: AudioNode, name: SoundName): void {
  const blip = (freq: number, at: number, dur: number, to?: number) => {
    tone(ctx, out, { type: 'square', freq, to, at, dur, gain: 0.12, attack: 0.002 })
  }
  switch (name) {
    case 'move':
      blip(440, 0, 0.045)
      break
    case 'capture':
      blip(660, 0, 0.09, 220)
      burst(ctx, out, { filter: 'none', dur: 0.05, gain: 0.18 })
      break
    case 'sacrifice':
      blip(240, 0, 0.18, 70)
      burst(ctx, out, { filter: 'lowpass', freq: 1800, dur: 0.12, gain: 0.2 })
      break
    case 'check':
      blip(988, 0, 0.06)
      blip(784, 0.08, 0.08)
      break
    case 'royal':
      ;[NOTE.C5, 392, 262, 131].forEach((freq, i) => {
        blip(freq, i * 0.07, 0.07)
      })
      burst(ctx, out, { filter: 'none', at: 0.28, dur: 0.3, gain: 0.2 })
      break
    case 'win':
      ;[NOTE.C5, NOTE.E5, NOTE.G5].forEach((freq, i) => {
        blip(freq, i * 0.08, 0.08)
      })
      blip(NOTE.C6, 0.24, 0.32)
      break
    case 'draw':
      blip(440, 0, 0.1)
      blip(440, 0.16, 0.14)
      break
  }
}

/** Plays a sound now. Silently does nothing if audio is unavailable, locked or the page is hidden. */
export function playSound(name: SoundName, flavour: SoundFlavour): void {
  try {
    if (typeof document !== 'undefined' && document.hidden) return
    const ctx = audio()
    if (!ctx || !master || ctx.state !== 'running') return
    if (flavour === 'chiptune') chiptune(ctx, master, name)
    else classic(ctx, master, name)
  } catch {
    // A sound effect must never break the game.
  }
}
