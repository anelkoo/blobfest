import { randomUUID } from 'node:crypto'
import {
  ACTION, BRAIN, LENGTHS, MAX_BLUFF, MAX_NAME, MAX_PLAYERS,
  type ActionName, type BrainName, type GameName, type Phase, type QuizView, type State, type Strokes,
} from '../shared/types.ts'
import { ARENAS, Playground, type Arena } from './arena.ts'
import {
  blitzOptions, buildOptions, cleanStrokes, drawPoints, guessPoints, markMajority, normalize, optionView, quizPoints,
  shuffle, whoPoints, type Content, type Guess, type Option, type Question,
} from './quiz.ts'

const SECONDS = { intro: 6, result: 6 }
const SPLASH_TIME = 2
const MAX_BLITZ_POINTS = 200

// How many questions per round, and the seconds for each step. Blitz and who start with the vote.
const BRAINS: Record<BrainName, { questions: number; write: number; vote: number; reveal: number; players: number }> = {
  bluff: { questions: 2, write: 45, vote: 25, reveal: 10, players: 2 },
  blitz: { questions: 5, write: 0, vote: 12, reveal: 5, players: 2 },
  guess: { questions: 3, write: 25, vote: 0, reveal: 7, players: 2 },
  who: { questions: 4, write: 0, vote: 20, reveal: 6, players: 3 },
  draw: { questions: 2, write: 50, vote: 25, reveal: 9, players: 3 },
}

const isAction = (game: GameName | null): game is ActionName => ACTION.includes(game as ActionName)

// Takes the first card that fits. Used cards only come back once no other fits any more.
function deal<T>(deck: T[], all: readonly T[], fits: (card: T) => boolean = () => true): T {
  if (!deck.some(fits)) deck.push(...shuffle([...all]))
  return deck.splice(deck.findIndex(fits), 1)[0]
}

const newStats = () => ({ hits: 0, fooled: 0, right: 0, chosen: 0, art: 0, out: 0 })

const TITLES: { stat: keyof ReturnType<typeof newStats>; title: string; why: (n: number) => string }[] = [
  { stat: 'hits', title: 'Oberrempler', why: (n) => `${n} Treffer mit Stoß` },
  { stat: 'fooled', title: 'Lügenbaron', why: (n) => `${n}-mal andere reingelegt` },
  { stat: 'right', title: 'Schlaukopf', why: (n) => `${n} richtige Antworten` },
  { stat: 'art', title: 'Kritzelkönig', why: (n) => `${n} Stimmen fürs Kritzeln` },
  { stat: 'chosen', title: 'Stadtgespräch', why: (n) => `${n} Stimmen bei „Wer von euch?“` },
  { stat: 'out', title: 'Pechvogel', why: (n) => `${n}-mal als Erstes raus` },
]

interface Player {
  id: number
  token: string
  name: string
  color: number
  score: number
  gained: number
  last: number
  online: boolean
  inRound: boolean
  stats: ReturnType<typeof newStats>
}

// All rules live here, without network or clock, so tests can run a whole evening in milliseconds.
export class Game {
  players: Player[] = []
  phase: Phase = 'lobby'
  left = 0
  round = 0
  playlist: GameName[] = []
  arena: Arena | null = new Playground([])
  question = ''
  questionNr = 0
  options: Option[] = []
  // Set whenever the server should send everyone the new state.
  dirty = true

  private content: Content
  private fixed?: GameName[]
  private decks = {
    action: [] as ActionName[], brain: [] as BrainName[],
    bluff: [] as Question[], blitz: [] as Question[], guess: [] as Guess[], who: [] as string[], draw: [] as string[],
  }
  private card: Question | Guess | null = null
  private bluffs = new Map<number, string>()
  private guesses = new Map<number, number>()
  private drawings = new Map<number, Strokes>()
  private blitz = new Map<number, number>()
  private done = new Set<number>()
  private nextId = 1

  // Tests pass a fixed list of games, normally every tournament is a new mix.
  constructor(content: Content, fixed?: GameName[]) {
    this.content = content
    this.fixed = fixed
  }

  get game(): GameName | null {
    return this.phase === 'lobby' || this.phase === 'final' ? null : this.playlist[this.round]
  }

  get lastRound() {
    return this.round === this.playlist.length - 1
  }

  join(rawName: string, token: string): { player: Player } | { error: string } {
    this.dirty = true
    const known = this.players.find((p) => p.token === token)
    if (known) {
      known.online = true
      return { player: known }
    }
    const name = rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim()
    if (!name) return { error: 'Gib einen Namen ein.' }

    const sameName = this.players.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (sameName?.online) return { error: `${name} gibt es schon. Nimm einen anderen Namen.` }
    if (sameName) {
      // Same person in another browser, for example after scanning the code again.
      sameName.online = true
      sameName.token = randomUUID()
      return { player: sameName }
    }
    if (this.players.length >= MAX_PLAYERS) {
      const gone = this.phase === 'lobby' && this.players.find((p) => !p.online)
      if (!gone) return { error: `Es sind schon ${MAX_PLAYERS} Leute dabei.` }
      this.remove(gone.id)
    }
    const used = new Set(this.players.map((p) => p.color))
    const color = [...Array(MAX_PLAYERS).keys()].find((c) => !used.has(c))!
    const player = { id: this.nextId++, token: randomUUID(), name, color, score: 0, gained: 0, last: 0, online: true, inRound: false, stats: newStats() }
    this.players.push(player)
    if (this.phase === 'lobby') this.arena!.add(player.id, Math.random() * 8 - 4, Math.random() * 8 - 4)
    return { player }
  }

  offline(id: number) {
    const p = this.players.find((p) => p.id === id)
    if (p) p.online = false
    this.arena?.move(id, 0, 0)
    this.dirty = true
  }

  leave(id: number) {
    if (this.phase === 'lobby') this.remove(id)
  }

  private remove(id: number) {
    this.players = this.players.filter((p) => p.id !== id)
    if (this.phase === 'lobby') this.arena!.remove(id)
    this.dirty = true
  }

  start(rounds: number) {
    if (this.phase !== 'lobby' && this.phase !== 'final') return
    if (this.players.filter((p) => p.online).length < 2) return
    this.players = this.players.filter((p) => p.online)
    for (const p of this.players) {
      p.score = 0
      p.stats = newStats()
    }
    this.playlist = this.fixed ?? this.mix(LENGTHS.includes(rounds) ? rounds : LENGTHS[1])
    this.startRound(0)
  }

  // Alternates between moving and thinking, without repeats as long as there are unplayed games.
  private mix(rounds: number): GameName[] {
    const count = this.players.length
    const list: GameName[] = []
    // The decks carry over between tournaments, so a refill could otherwise bring back a game from this list.
    const next = <T extends GameName>(deck: T[], all: readonly T[]) => {
      const fresh = all.some((g) => !list.includes(g))
      list.push(deal(deck, all, (g) => all.includes(g) && (!fresh || !list.includes(g))))
    }
    const brains = BRAIN.filter((g) => BRAINS[g].players <= count)
    while (list.length < rounds) {
      if (list.length % 2) next(this.decks.brain, brains)
      else next(this.decks.action, ACTION)
    }
    return list
  }

  stop() {
    this.players = this.players.filter((p) => p.online)
    for (const p of this.players) p.inRound = false
    this.arena = new Playground(this.players.map((p) => p.id))
    this.enter('lobby', 0)
  }

  bluff(id: number, raw: string): string | null {
    if (!this.writes(id, 'bluff')) return null
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_BLUFF).trim()
    if (!normalize(text)) return 'Schreib zuerst eine Antwort.'
    if (normalize(text) === normalize((this.card as Question).antwort)) return 'Das ist die echte Antwort! Erfinde eine falsche.'
    this.bluffs.set(id, text)
    this.finish(id)
    return null
  }

  guess(id: number, value: number): string | null {
    if (!this.writes(id, 'guess')) return null
    if (!Number.isFinite(value)) return 'Tipp eine Zahl ein.'
    this.guesses.set(id, value)
    this.finish(id)
    return null
  }

  // Unfinished drawings arrive too, so nothing is lost when the time runs out.
  draw(id: number, raw: unknown, done: boolean): string | null {
    if (!this.writes(id, 'draw')) return null
    const strokes = cleanStrokes(raw)
    if (!strokes) return null
    if (strokes.length) this.drawings.set(id, strokes)
    else this.drawings.delete(id)
    if (!done) return null
    if (!strokes.length) return 'Zeichne zuerst etwas.'
    this.finish(id)
    return null
  }

  vote(id: number, index: number) {
    const option = this.options[index]
    if (this.phase !== 'vote' || !option || !this.plays(id) || this.voteOf(id) >= 0 || option.by.includes(id)) return
    option.votes.push(id)
    if (this.game === 'blitz' && option.truth)
      this.blitz.set(id, Math.round((MAX_BLITZ_POINTS / 2) * (1 + Math.max(0, this.left) / BRAINS.blitz.vote)))
    this.dirty = true
  }

  tick(dt: number) {
    if (this.phase === 'lobby') return this.arena!.step(dt)
    if (this.phase === 'final') return
    if (this.phase === 'play') {
      const arena = this.arena!
      const before = arena.fallen.length
      arena.step(dt)
      if (arena.fallen.length !== before) this.dirty = true
      if (!arena.over) return
    }
    this.left -= dt
    if (this.left <= 0 || this.everyoneReady()) this.next()
  }

  state(viewer: number | null): State {
    const me = this.players.find((p) => p.id === viewer)
    const alive = this.phase === 'play' ? new Set(this.arena!.alive.map((b) => b.id)) : null
    return {
      t: 'state',
      phase: this.phase,
      left: this.timeLeft(),
      round: this.round,
      rounds: this.playlist.length,
      double: this.lastRound,
      game: this.game,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, color: p.color, score: p.score, gained: p.gained, last: p.last, online: p.online,
        inRound: p.inRound, out: !!alive && p.inRound && !alive.has(p.id), ready: this.ready(p.id),
      })),
      quiz: this.quizView(),
      titles: this.phase === 'final' ? this.titles() : [],
      me: me ? { id: me.id, token: me.token, ownOption: this.options.findIndex((o) => o.by.includes(me.id)), vote: this.voteOf(me.id) } : null,
    }
  }

  // Action games without a time limit show no clock, so this is 0 for them.
  private timeLeft() {
    if (this.phase !== 'play') return this.left
    const { limit, time } = this.arena!
    return limit === Infinity ? 0 : Math.max(0, limit - time)
  }

  private quizView(): QuizView | null {
    if (!['write', 'vote', 'reveal'].includes(this.phase)) return null
    const reveal = this.phase === 'reveal'
    const game = this.game as BrainName
    const guess = game === 'guess' ? (this.card as Guess) : null
    return {
      question: this.question,
      nr: this.questionNr,
      of: BRAINS[game].questions,
      options: this.options.map((o) => optionView(o, reveal)),
      ...(guess && { unit: guess.einheit }),
      ...(guess && reveal && {
        answer: guess.antwort,
        guesses: [...this.guesses].map(([id, value]) => ({ id, value }))
          .sort((a, b) => Math.abs(a.value - guess.antwort) - Math.abs(b.value - guess.antwort)),
      }),
    }
  }

  private titles() {
    return TITLES.flatMap(({ stat, title, why }) => {
      const best = Math.max(...this.players.map((p) => p.stats[stat]))
      const holders = this.players.filter((p) => p.stats[stat] === best)
      // Shared titles say nothing about anyone.
      return best > 0 && holders.length === 1 ? [{ id: holders[0].id, title, why: why(best) }] : []
    })
  }

  private writes(id: number, game: BrainName) {
    return this.phase === 'write' && this.game === game && this.plays(id) && !this.done.has(id)
  }

  private finish(id: number) {
    this.done.add(id)
    this.dirty = true
  }

  private plays(id: number) {
    return this.players.some((p) => p.id === id && p.inRound)
  }

  private voteOf(id: number) {
    return this.options.findIndex((o) => o.votes.includes(id))
  }

  private ready(id: number) {
    return this.phase === 'write' ? this.done.has(id) : this.phase === 'vote' && this.voteOf(id) >= 0
  }

  // Only people who are connected count, so a dead phone cannot block the round.
  private everyoneReady() {
    const waiting = this.players.filter((p) => p.online && p.inRound)
    return waiting.length > 0 && waiting.every((p) => this.ready(p.id))
  }

  private enter(phase: Phase, seconds: number) {
    this.phase = phase
    this.left = seconds
    this.dirty = true
  }

  private startRound(round: number) {
    this.round = round
    this.questionNr = 0
    this.arena = null
    for (const p of this.players) {
      p.gained = p.last = 0
      p.inRound = true
    }
    this.enter('intro', SECONDS.intro)
  }

  private nextQuestion() {
    this.questionNr++
    this.card = null
    this.options = []
    for (const store of [this.bluffs, this.guesses, this.drawings, this.blitz, this.done]) store.clear()
    for (const p of this.players) p.last = 0
    const { decks, content } = this
    const game = this.game as BrainName
    switch (game) {
      case 'bluff':
      case 'blitz':
      case 'guess':
        this.card = deal<Question | Guess>(decks[game], content[game])
        this.question = this.card.frage
        if (game === 'blitz') this.options = blitzOptions(this.card as Question)
        break
      case 'who':
        this.question = deal(decks.who, content.who)
        this.options = this.players.filter((p) => p.inRound).map((p) => ({ text: p.name, look: p.color, truth: false, by: [], votes: [] }))
        break
      case 'draw':
        this.question = deal(decks.draw, content.draw)
    }
    const { write, vote } = BRAINS[game]
    if (write) this.enter('write', write)
    else this.enter('vote', vote)
  }

  private award(points: Map<number, number>) {
    for (const p of this.players) {
      p.last = (points.get(p.id) ?? 0) * (this.lastRound ? 2 : 1)
      p.gained += p.last
      p.score += p.last
    }
  }

  private stat(id: number, stat: keyof Player['stats'], n: number) {
    const p = this.players.find((p) => p.id === id)
    if (p) p.stats[stat] += n
  }

  private finishArena() {
    const arena = this.arena!
    this.award(arena.points())
    for (const b of arena.bodies) this.stat(b.id, 'hits', b.hits)
    if (arena.bodies.length > 2 && arena.fallen[0]?.length === 1) this.stat(arena.fallen[0][0], 'out', 1)
    this.arena = null
    this.enter('result', SECONDS.result)
  }

  private closeWriting() {
    const game = this.game as BrainName
    if (game === 'guess') return this.reveal()
    if (game === 'bluff') this.options = buildOptions(this.card as Question, this.bluffs)
    else this.options = shuffle([...this.drawings].map(([id, strokes]) => ({ text: '', strokes, truth: false, by: [id], votes: [] })))
    // With a single drawing there is nothing to choose from.
    if (this.options.length < 2) return this.reveal()
    this.enter('vote', BRAINS[game].vote)
  }

  private reveal() {
    const game = this.game as BrainName
    if (game === 'bluff') this.award(quizPoints(this.options))
    if (game === 'blitz') this.award(this.blitz)
    if (game === 'guess') this.award(guessPoints((this.card as Guess).antwort, this.guesses))
    if (game === 'who') {
      markMajority(this.options, 2)
      this.award(whoPoints(this.options))
      const names = this.players.filter((p) => p.inRound)
      for (const o of this.options) this.stat(names.find((p) => p.name === o.text)?.id ?? 0, 'chosen', o.votes.length)
    }
    if (game === 'draw') {
      markMajority(this.options, 1)
      this.award(drawPoints(this.options))
    }
    for (const o of this.options) {
      if (game === 'bluff') for (const id of o.by) this.stat(id, 'fooled', o.votes.length)
      if (game === 'draw') for (const id of o.by) this.stat(id, 'art', o.votes.length)
      if (o.truth && (game === 'bluff' || game === 'blitz')) for (const id of o.votes) this.stat(id, 'right', 1)
    }
    this.enter('reveal', BRAINS[game].reveal)
  }

  private next() {
    const game = this.game
    switch (this.phase) {
      case 'intro':
        if (!isAction(game)) return this.nextQuestion()
        this.arena = new ARENAS[game](this.players.filter((p) => p.online && p.inRound).map((p) => p.id))
        return this.enter('play', SPLASH_TIME)
      case 'play':
        return this.finishArena()
      case 'write':
        return this.closeWriting()
      case 'vote':
        return this.reveal()
      case 'reveal':
        return this.questionNr < BRAINS[game as BrainName].questions ? this.nextQuestion() : this.enter('result', SECONDS.result)
      case 'result':
        return this.lastRound ? this.enter('final', 0) : this.startRound(this.round + 1)
    }
  }
}
