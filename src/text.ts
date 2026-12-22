import type { BrainName, GameName, PlayerView, QuizView } from '../shared/types.ts'

export const GAMES: Record<GameName, { name: string; rule: string }> = {
  shove: { name: 'Schubsen', rule: 'Schubs die anderen ins Wasser. Die Matratze verliert Luft, und wer drauf bleibt, gewinnt.' },
  coins: { name: 'Münzregen', rule: 'Sammle Münzen, Edelsteine zählen fünffach. Wer gestoßen wird, verliert einen Teil.' },
  bomb: { name: 'Heiße Bombe', rule: 'Hast du die Bombe, berühr jemanden und werd sie los. Niemand weiß, wann sie hochgeht.' },
  paint: { name: 'Farbklecks', rule: 'Mal den Boden in deiner Farbe an. Ein Stoß malt breiter, und Übermalen ist erlaubt.' },
  crown: { name: 'Kronenklau', rule: 'Hol dir die Krone und halt sie so lange wie möglich. Mit einem Stoß klaust du sie.' },
  bluff: { name: 'Bluff-Quiz', rule: 'Erfinde eine falsche Antwort, auf die alle reinfallen. Danach suchst du die echte.' },
  blitz: { name: 'Blitzquiz', rule: 'Vier Antworten, eine stimmt. Je schneller du richtig tippst, desto mehr Punkte.' },
  guess: { name: 'Schätz mal', rule: 'Niemand weiß es genau. Wer am nächsten dran ist, bekommt am meisten.' },
  who: { name: 'Wer von euch?', rule: 'Stimm ab, zu wem der Satz am besten passt. Punkte gibt es, wenn du mit der Mehrheit stimmst.' },
  draw: { name: 'Kritzelkunst', rule: 'Alle zeichnen dasselbe. Dann wählt ihr das beste Bild, aber nicht euer eigenes.' },
}

export const TASKS: Record<BrainName, { write: string; vote: string }> = {
  bluff: { write: 'Erfinde eine falsche Antwort', vote: 'Welche Antwort ist echt?' },
  blitz: { write: '', vote: 'Schnell sein bringt mehr Punkte' },
  guess: { write: 'Gib deinen Tipp ab', vote: '' },
  who: { write: '', vote: 'Stimm ab, auch für dich selbst' },
  draw: { write: 'Zeichne das', vote: 'Welches Bild ist das beste?' },
}

const list = new Intl.ListFormat('de')

export const namesOf = (players: PlayerView[], ids: number[] = []) =>
  list.format(ids.map((id) => players.find((p) => p.id === id)?.name ?? '?'))

// Years have no unit and must not turn into 1.989.
export const number = (value: number, unit = '') =>
  value.toLocaleString('de', { useGrouping: unit !== '', maximumFractionDigits: 3 }) + (unit && ` ${unit}`)

// German input: 1.500 is fifteen hundred, 1,5 is one and a half.
export const parseNumber = (s: string) =>
  s.trim() ? Number(s.replace(/\s|\.(?=\d{3}(?!\d))/g, '').replace(',', '.')) : NaN

// The line under each answer once everything is revealed.
export function origin(game: GameName | null, o: QuizView['options'][number], players: PlayerView[]) {
  if (game === 'draw') return `Von ${namesOf(players, o.by)}`
  if (game === 'who') return ''
  if (o.truth) return 'Richtige Antwort'
  if (game === 'blitz') return ''
  return o.by?.length ? `Bluff von ${namesOf(players, o.by)}` : 'Vom Spiel erfunden'
}

export const ranked = (players: PlayerView[]) => [...players].sort((a, b) => b.score - a.score)

export const place = (players: PlayerView[], p: PlayerView) => 1 + players.filter((o) => o.score > p.score).length

export function winners(players: PlayerView[]) {
  const names = players.filter((p) => place(players, p) === 1).map((p) => p.name)
  return `${list.format(names)} ${names.length > 1 ? 'gewinnen' : 'gewinnt'}!`
}
