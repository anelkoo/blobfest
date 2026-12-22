import { MAX_DRAWING, type OptionView, type Strokes } from '../shared/types.ts'

export interface Question {
  frage: string
  antwort: string
  falsch: string[]
}

export interface Guess {
  frage: string
  antwort: number
  einheit: string
}

export interface Content {
  bluff: Question[]
  blitz: Question[]
  guess: Guess[]
  who: string[]
  draw: string[]
}

export interface Option {
  text: string
  look?: number
  strokes?: Strokes
  truth: boolean
  by: number[]
  votes: number[]
}

const TRUTH_POINTS = 500
const FOOL_POINTS = 250
const GUESS_POINTS = 350
const EXACT_BONUS = 150
const WHO_POINTS = 250
const DRAW_POINTS = 500
const MIN_OPTIONS = 4

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

function parseList<T>(file: string, json: string, ok: (entry: any) => boolean, needs: string): T[] {
  const list: unknown = JSON.parse(json)
  if (!Array.isArray(list) || !list.length) throw new Error(`${file}: Es muss mindestens ein Eintrag drin sein.`)
  list.forEach((entry, i) => {
    if (!ok(entry)) throw new Error(`${file}, Eintrag ${i + 1} (${entry?.frage ?? 'ohne Frage'}): braucht ${needs}.`)
  })
  return list
}

const parseQuestions = (file: string, json: string, decoys: number) =>
  parseList<Question>(
    file, json,
    (q) => text(q?.frage) && text(q.antwort) && Array.isArray(q.falsch) && q.falsch.length >= decoys && q.falsch.every(text),
    `"frage", "antwort" und mindestens ${decoys} Texte in "falsch"`,
  )

export function loadContent(read: (file: string) => string): Content {
  return {
    bluff: parseQuestions('fragen.json', read('fragen.json'), 2),
    blitz: parseQuestions('blitz.json', read('blitz.json'), 3),
    guess: parseList<Guess>(
      'schaetzen.json', read('schaetzen.json'),
      (q) => text(q?.frage) && Number.isFinite(q.antwort) && typeof q.einheit === 'string',
      '"frage", eine Zahl als "antwort" und "einheit"',
    ),
    who: parseList<string>('wer.json', read('wer.json'), text, 'einen Text'),
    draw: parseList<string>('kritzeln.json', read('kritzeln.json'), text, 'einen Text'),
  }
}

export const normalize = (s: string) =>
  s.toLowerCase().replace(/^\s*(der|die|das|den|dem|ein|eine|einen|einem|einer)\s+/, '').replace(/[^\p{L}\p{N}]/gu, '')

export function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

export function buildOptions(q: Question, bluffs: Map<number, string>): Option[] {
  const options = new Map<string, Option>()
  options.set(normalize(q.antwort), { text: q.antwort, truth: true, by: [], votes: [] })
  for (const [id, text] of bluffs) {
    const same = options.get(normalize(text))
    if (same) same.by.push(id)
    else options.set(normalize(text), { text, truth: false, by: [id], votes: [] })
  }
  for (const text of q.falsch) {
    if (options.size >= MIN_OPTIONS) break
    if (!options.has(normalize(text))) options.set(normalize(text), { text, truth: false, by: [], votes: [] })
  }
  // Same casing for everyone, otherwise sloppy typing gives a bluff away.
  return shuffle([...options.values()].map((o) => ({ ...o, text: o.text.trim().toLocaleUpperCase('de') })))
}

export function blitzOptions(q: Question): Option[] {
  return shuffle([q.antwort, ...q.falsch.slice(0, 3)].map((text) => ({ text, truth: text === q.antwort, by: [], votes: [] })))
}

export function quizPoints(options: Option[]): Map<number, number> {
  const points = new Map<number, number>()
  const add = (id: number, n: number) => points.set(id, (points.get(id) ?? 0) + n)
  for (const o of options) {
    if (o.truth) for (const id of o.votes) add(id, TRUTH_POINTS)
    else for (const author of o.by) add(author, FOOL_POINTS * o.votes.length)
  }
  return points
}

// The closest gets the most, the furthest away nothing. Equal distance means equal points.
export function guessPoints(answer: number, guesses: Map<number, number>): Map<number, number> {
  const off = (v: number) => Math.abs(v - answer)
  const all = [...guesses.values()]
  const steps = Math.max(1, all.length - 1)
  return new Map([...guesses].map(([id, v]) => {
    const closer = all.filter((o) => off(o) < off(v)).length
    return [id, Math.round(GUESS_POINTS * (1 - closer / steps)) + (off(v) === 0 ? EXACT_BONUS : 0)]
  }))
}

// Marks the options with the most votes. A single vote is no majority.
export function markMajority(options: Option[], least: number) {
  const most = Math.max(least, ...options.map((o) => o.votes.length))
  for (const o of options) o.truth = o.votes.length === most
}

export function whoPoints(options: Option[]): Map<number, number> {
  return new Map(options.filter((o) => o.truth).flatMap((o) => o.votes.map((id) => [id, WHO_POINTS])))
}

export function drawPoints(options: Option[]): Map<number, number> {
  const most = Math.max(1, ...options.map((o) => o.votes.length))
  return new Map(options.flatMap((o) => o.by.map((id) => [id, Math.round((DRAW_POINTS * o.votes.length) / most)])))
}

// Comes straight from a phone, so nothing about it can be trusted.
export function cleanStrokes(raw: unknown): Strokes | null {
  if (!Array.isArray(raw)) return null
  let numbers = 0
  for (const stroke of raw) {
    if (!Array.isArray(stroke) || !stroke.length || stroke.length % 2) return null
    numbers += stroke.length
    if (numbers > MAX_DRAWING || !stroke.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return null
  }
  return raw
}

export const optionView = (o: Option, reveal: boolean): OptionView => ({
  text: o.text, look: o.look, strokes: o.strokes,
  ...(reveal ? { truth: o.truth, by: o.by, votes: o.votes } : {}),
})
