import type { FxKind } from '../shared/types.ts'

// All sounds are synthesised, so there are no audio files to load.
let ctx: AudioContext | null = null
let out: GainNode
let muted = localStorage.getItem('muted') === '1'

// Browsers only allow sound after a click or key press on the page.
function unlock() {
  if (!ctx) {
    ctx = new AudioContext()
    out = ctx.createGain()
    out.gain.value = muted ? 0 : 0.5
    out.connect(ctx.destination)
  }
  void ctx.resume()
}

export function enableSound() {
  addEventListener('pointerdown', unlock)
  addEventListener('keydown', unlock)
  return () => {
    removeEventListener('pointerdown', unlock)
    removeEventListener('keydown', unlock)
  }
}

export const isMuted = () => muted

export function setMuted(value: boolean) {
  muted = value
  localStorage.setItem('muted', value ? '1' : '0')
  if (ctx) out.gain.value = value ? 0 : 0.5
}

function envelope(at: number, length: number, volume: number) {
  const gain = ctx!.createGain()
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.001, at + length)
  gain.connect(out)
  return gain
}

function tone(from: number, to: number, length: number, volume = 0.3, type: OscillatorType = 'triangle', delay = 0) {
  const at = ctx!.currentTime + delay
  const osc = ctx!.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + length)
  osc.connect(envelope(at, length, volume))
  osc.start(at)
  osc.stop(at + length)
}

function noise(length: number, pitch: number, volume: number) {
  const buffer = ctx!.createBuffer(1, ctx!.sampleRate * length, ctx!.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = ctx!.createBufferSource()
  src.buffer = buffer
  const filter = ctx!.createBiquadFilter()
  filter.frequency.value = pitch
  src.connect(filter).connect(envelope(ctx!.currentTime, length, volume))
  src.start()
}

const melody = (notes: number[], gap: number, volume = 0.25) =>
  notes.forEach((n, i) => tone(n, n, gap * 2.2, volume, 'triangle', i * gap))

const power = () => melody([440, 660, 880], 0.06)

const SOUNDS = {
  hit: () => { tone(190, 60, 0.15, 0.5); noise(0.06, 1800, 0.25) },
  splash: () => { noise(0.6, 900, 0.6); tone(500, 90, 0.4, 0.25, 'sine') },
  boom: () => { noise(0.9, 420, 1); tone(120, 28, 0.8, 0.8, 'sine') },
  pass: () => tone(700, 350, 0.12, 0.3, 'square'),
  steal: () => melody([880, 1175], 0.07),
  go: () => tone(880, 880, 0.45, 0.35),
  end: () => melody([784, 659, 523], 0.13, 0.35),
  coin: () => tone(988, 1319, 0.12, 0.15, 'square'),
  gem: () => melody([988, 1319, 1760], 0.05, 0.2),
  crown: () => melody([523, 659, 784], 0.07),
  giant: power, turbo: power, hammer: power,
  count: () => tone(440, 440, 0.18, 0.3),
  tick: () => tone(1000, 900, 0.05, 0.2, 'square'),
  join: () => tone(320, 760, 0.16, 0.3, 'sine'),
  react: () => tone(620, 420, 0.1, 0.15, 'sine'),
  round: () => melody([392, 523, 659, 784], 0.09),
  reveal: () => melody([523, 784, 1047], 0.1),
  win: () => melody([523, 523, 523, 698, 880, 784, 698, 880, 1047], 0.14, 0.35),
} satisfies Record<FxKind, () => void> & Record<string, () => void>

export type Sound = keyof typeof SOUNDS

export function play(sound: Sound) {
  // After a reload nothing is allowed to play until the next click.
  if (ctx?.state === 'running' && !muted) SOUNDS[sound]()
}

const BASS = [131, 131, 196, 131, 175, 175, 147, 196]
const LEAD = [523, 0, 659, 784, 0, 659, 587, 0, 698, 0, 587, 698, 784, 0, 587, 494]

// A short loop for the action games.
export function startMusic() {
  let step = 0
  const timer = setInterval(() => {
    if (ctx?.state === 'running' && !muted) {
      if (step % 2 === 0) tone(BASS[(step / 2) % 8], BASS[(step / 2) % 8], 0.22, 0.16)
      const note = LEAD[step % 16]
      if (note && step % 64 >= 16) tone(note, note, 0.14, 0.05, 'square')
    }
    step++
  }, 150)
  return () => clearInterval(timer)
}
