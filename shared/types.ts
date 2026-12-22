export type Phase = 'lobby' | 'intro' | 'play' | 'write' | 'vote' | 'reveal' | 'result' | 'final'

// Played with joystick and dash on the big screen.
export const ACTION = ['shove', 'coins', 'bomb', 'paint', 'crown'] as const
// Played by typing, tapping and drawing on the phone.
export const BRAIN = ['bluff', 'blitz', 'guess', 'who', 'draw'] as const
export type ActionName = (typeof ACTION)[number]
export type BrainName = (typeof BRAIN)[number]
export type GameName = ActionName | BrainName

export const LENGTHS = [4, 6, 10]
export const REACTIONS = ['Haha!', 'Boah!', 'Buh!', 'Mist!']

export const DASH_COOLDOWN = 1.2
export const MAX_NAME = 12
export const MAX_BLUFF = 40
export const MAX_PLAYERS = 8
// Numbers in one drawing, two per point.
export const MAX_DRAWING = 4800
export const PAINT_GRID = 30

// Each stroke is a flat list x, y, x, y … in 0 to 255.
export type Strokes = number[][]

export interface PlayerView {
  id: number
  name: string
  color: number
  score: number
  // Points in this round, and in the question that was just revealed.
  gained: number
  last: number
  online: boolean
  inRound: boolean
  // Was in the current action game but is knocked out.
  out: boolean
  ready: boolean
}

export interface OptionView {
  text: string
  look?: number
  strokes?: Strokes
  // Only filled in once the answer is revealed.
  truth?: boolean
  by?: number[]
  votes?: number[]
}

export interface QuizView {
  question: string
  nr: number
  of: number
  options: OptionView[]
  unit?: string
  // Only for number questions, and only once the answer is revealed.
  answer?: number
  guesses?: { id: number; value: number }[]
}

export interface State {
  t: 'state'
  phase: Phase
  left: number
  round: number
  rounds: number
  double: boolean
  game: GameName | null
  players: PlayerView[]
  quiz: QuizView | null
  titles: { id: number; title: string; why: string }[]
  me: { id: number; token: string; ownOption: number; vote: number } | null
}

// id, x, y, vx, vy, dashing, alive, size, score
export type BodyFrame = [number, number, number, number, number, 0 | 1, 0 | 1, number, number]
export type ItemKind = 'coin' | 'gem' | 'crown' | 'giant' | 'turbo' | 'hammer'
export type FxKind = 'hit' | 'splash' | 'boom' | 'pass' | 'steal' | 'go' | 'end' | ItemKind
// kind, x, y, player id
export type Fx = [FxKind, number, number, number]

export interface Frame {
  t: 'f'
  time: number
  r: number
  bodies: BodyFrame[]
  items: [ItemKind, number, number][]
  fx: Fx[]
  // Who has the crown or the bomb, 0 for nobody.
  holder: number
  fuse: number
  // One digit per cell: 0 is empty, otherwise the position in bodies plus 1.
  paint: string
}

export type ServerMsg =
  | State
  | Frame
  | { t: 'hello'; url: string; qr: string }
  | { t: 'react'; id: number; kind: number }
  | { t: 'error'; text: string }

export type ClientMsg =
  | { t: 'host' }
  | { t: 'join'; name: string; token: string }
  | { t: 'leave' }
  | { t: 'move'; x: number; y: number }
  | { t: 'dash' }
  | { t: 'bluff'; text: string }
  | { t: 'guess'; value: number }
  | { t: 'draw'; strokes: Strokes; done: boolean }
  | { t: 'vote'; option: number }
  | { t: 'react'; kind: number }
  | { t: 'start'; rounds: number }
  | { t: 'stop' }
