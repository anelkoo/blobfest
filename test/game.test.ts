import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import { WebSocket } from 'ws'
import { ACTION, BRAIN, LENGTHS, type ClientMsg, type ServerMsg, type State } from '../shared/types.ts'
import { ARENAS, Bomb, Coins, Crown, Paint, Shove, type Arena } from '../server/arena.ts'
import { Game } from '../server/game.ts'
import {
  blitzOptions, buildOptions, cleanStrokes, drawPoints, guessPoints, loadContent, markMajority, normalize, quizPoints, whoPoints,
} from '../server/quiz.ts'
import { startServer } from '../server/server.ts'
import { parseNumber } from '../src/text.ts'

const read = (file: string) => readFileSync(new URL(`../inhalte/${file}`, import.meta.url), 'utf8')
const content = loadContent(read)
const Q = { frage: 'f ____', antwort: 'der Hund', falsch: ['Maus', 'Kuh', 'Elch'] }
const small = { bluff: [Q], blitz: [Q], guess: [{ frage: 'g', antwort: 777, einheit: 'm' }], who: ['w'], draw: ['d'] }

function run(arena: Arena, seconds: number) {
  for (let t = 0; t < seconds && !arena.over; t += 1 / 60) arena.step(1 / 60)
}

test('content: enough of everything, no duplicates, decoys are not the answer', () => {
  const least = { bluff: 80, blitz: 80, guess: 45, who: 60, draw: 50 }
  for (const [name, list] of Object.entries(content)) {
    assert.ok(list.length >= least[name as keyof typeof least], name)
    assert.equal(new Set(list.map((q: (typeof list)[number]) => (typeof q === 'string' ? q : q.frage))).size, list.length, name)
  }
  for (const q of content.bluff) assert.equal(new Set([q.antwort, ...q.falsch].map(normalize)).size, 1 + q.falsch.length, q.frage)
  for (const q of content.blitz) assert.equal(new Set(blitzOptions(q).map((o) => o.text)).size, 4, q.frage)
})

test('a broken entry is named in the error', () => {
  const broken = (file: string, json: unknown) => () => loadContent((f) => (f === file ? JSON.stringify(json) : read(f)))
  assert.throws(broken('fragen.json', [Q, { frage: 'kaputt' }]), /fragen.json, Eintrag 2 \(kaputt\)/)
  assert.throws(broken('schaetzen.json', [{ frage: 'x', antwort: '5', einheit: '' }]), /schaetzen.json, Eintrag 1/)
  assert.throws(broken('wer.json', ['']), /wer.json, Eintrag 1/)
})

test('shove: a dash pushes an idle blob off the platform', () => {
  const s = new Shove([1, 2])
  run(s, 3.1)
  for (let i = 0; i < 60 * 15 && !s.over; i++) {
    const [a, b] = s.bodies
    s.move(1, b.x - a.x, b.y - a.y)
    s.dash(1)
    s.step(1 / 60)
  }
  assert.deepEqual(s.alive.map((b) => b.id), [1])
  assert.deepEqual([...s.points()].sort(), [[1, 1000], [2, 0]])
})

test('shove: nobody moves in the countdown and an idle match still ends', () => {
  const s = new Shove([1, 2, 3])
  s.move(1, 1, 0)
  s.dash(1)
  run(s, 2.9)
  assert.equal(s.bodies[0].x, new Shove([1, 2, 3]).bodies[0].x)
  s.move(1, 0, 0)
  run(s, 60)
  assert.ok(s.over)
  // All three idle at the same distance fall together and share the best place.
  assert.deepEqual([...s.points().values()], [1000, 1000, 1000])
})

test('quiz: merges equal bluffs, fills up options, pays for truth and fooling', () => {
  const options = buildOptions(Q, new Map([[1, 'Ein Wal'], [2, 'wal!']]))
  assert.equal(options.length, 4)
  const wal = options.find((o) => o.by.length)!
  assert.deepEqual(wal.by, [1, 2])
  wal.votes.push(3)
  options.find((o) => o.truth)!.votes.push(1)
  const points = quizPoints(options)
  assert.deepEqual([points.get(1), points.get(2), points.get(3)], [750, 250, undefined])
})

test('every action game ends with idle players and gives at most 1000 points', () => {
  for (const name of ACTION)
    for (const ids of [[1], [1, 2], [1, 2, 3, 4, 5, 6, 7, 8]]) {
      const arena = new ARENAS[name](ids)
      run(arena, 120)
      assert.ok(arena.over, `${name} with ${ids.length}`)
      const points = [...arena.points().values()]
      assert.equal(points.length, ids.length)
      assert.ok(points.every((p) => p >= 0 && p <= 1000), name)
    }
})

// Player 1 chases player 2 and dashes whenever possible.
function chase(arena: Arena, seconds: number, done: () => boolean) {
  for (let t = 0; t < seconds && !done(); t += 1 / 60) {
    const [a, b] = arena.bodies
    arena.move(1, b.x - a.x, b.y - a.y)
    arena.dash(1)
    arena.step(1 / 60)
  }
  assert.ok(done())
}

test('coins: collecting counts, a dash hit makes the victim lose coins but none vanish', () => {
  const c = new Coins([1, 2])
  c.bodies[1].score = 20
  chase(c, 10, () => c.bodies[0].hits > 0)
  const [a, b] = c.bodies
  assert.ok(b.score < 20)
  assert.ok(c.items.length + a.score + b.score >= 20)
})

test('crown: a dash steals it and only the holder scores', () => {
  const c = new Crown([1, 2])
  run(c, 3.1)
  c.items = []
  c.holder = 2
  chase(c, 10, () => c.holder === 1)
  const before = c.bodies.map((b) => b.score)
  c.step(1 / 60)
  assert.ok(c.bodies[0].score > before[0])
  assert.equal(c.bodies[1].score, before[1])
})

test('bomb: contact passes it on, whoever holds it when it blows is out', () => {
  const b = new Bomb([1, 2])
  b.holder = 1
  b.fuse = 60
  chase(b, 10, () => b.holder === 2)
  b.fuse = 0.01
  b.step(1 / 60)
  assert.deepEqual([...b.points()].sort(), [[1, 1000], [2, 0]])
})

test('paint: moving claims cells and painting over takes them away', () => {
  const p = new Paint([1, 2])
  run(p, 3.1)
  p.items = []
  const cells = () => p.bodies.map((b) => b.score)
  const [mine, theirs] = cells()
  assert.ok(mine > 0 && theirs > 0)
  p.bodies[0].x = p.bodies[1].x
  p.bodies[0].y = p.bodies[1].y - 2
  p.bodies[1].x = 0
  p.bodies[1].y = -8
  p.move(1, 0, 1)
  for (let i = 0; i < 40; i++) p.step(1 / 60)
  assert.ok(cells()[0] > mine)
})

test('points: guesses by closeness, who by majority, drawings by votes', () => {
  assert.deepEqual([...guessPoints(100, new Map([[1, 100], [2, 90], [3, 0]]))], [[1, 500], [2, 175], [3, 0]])
  assert.deepEqual([...guessPoints(100, new Map([[1, 90], [2, 110]]))], [[1, 350], [2, 350]])
  const opt = (votes: number[], by: number[] = []) => ({ text: '', truth: false, by, votes })
  const split = [opt([1]), opt([2]), opt([3])]
  markMajority(split, 2)
  assert.equal(whoPoints(split).size, 0)
  const clear = [opt([1, 2]), opt([3])]
  markMajority(clear, 2)
  assert.deepEqual([...whoPoints(clear)], [[1, 250], [2, 250]])
  assert.deepEqual([...drawPoints([opt([2, 3], [1]), opt([1], [2]), opt([], [3])])], [[1, 500], [2, 250], [3, 0]])
})

test('input: German numbers and untrusted drawings', () => {
  assert.deepEqual(['1.500', '2,5', '1 000 000', '42'].map(parseNumber), [1500, 2.5, 1000000, 42])
  assert.ok(Number.isNaN(parseNumber('viel')) && Number.isNaN(parseNumber(' ')))
  assert.ok(cleanStrokes([[1, 2, 3, 4]]))
  for (const bad of [null, 'x', [[1]], [[1, 300]], [[1.5, 2]], [['a', 'b']], [[]], [Array(5000).fill(1)]]) assert.equal(cleanStrokes(bad), null)
})

test('a mix alternates, does not repeat games and needs 3 people for voting games', () => {
  for (const count of [2, 3])
    for (const rounds of LENGTHS) {
      const g = new Game(content)
      for (let i = 0; i < count; i++) g.join('P' + i, '')
      // Several in a row, because the decks carry over.
      for (let nr = 0; nr < 20; nr++) {
        g.start(rounds)
        assert.equal(g.playlist.length, rounds)
        g.playlist.forEach((name, i) => assert.ok((i % 2 ? BRAIN : ACTION).some((x) => x === name)))
        if (count === 3 || rounds < 10) assert.equal(new Set(g.playlist).size, rounds)
        if (count === 2) assert.ok(!g.playlist.includes('who') && !g.playlist.includes('draw'))
        g.stop()
      }
    }
})

test('no answer, author or guess reaches a phone before the reveal', () => {
  for (const name of BRAIN) {
    const g = new Game(small, [name])
    for (const n of ['A', 'B', 'C']) g.join(n, '')
    g.start(4)
    while (g.phase === 'intro') g.tick(0.1)
    for (let t = 0; g.phase !== 'reveal' && t < 1000; t++) {
      if (g.phase === 'write' && t === 5) {
        g.bluff(1, 'Wal')
        g.guess(1, 5)
        g.draw(1, [[1, 2]], true)
        g.draw(2, [[3, 4]], false)
      }
      const sent = JSON.stringify(g.state(2).quiz)
      assert.ok(!/"(truth|by|votes|answer|guesses)"|777/.test(sent), `${name}: ${sent}`)
      if (g.phase === 'write' && name === 'bluff') assert.ok(!/hund/i.test(sent))
      g.tick(0.1)
    }
    assert.equal(g.phase, 'reveal')
  }
})

test('an unfinished drawing still counts and the last round is worth double', () => {
  const g = new Game(small, ['draw'])
  for (const n of ['A', 'B', 'C']) g.join(n, '')
  g.start(4)
  while (g.phase !== 'write') g.tick(0.1)
  g.draw(1, [[1, 2]], false)
  g.draw(2, [[1, 2]], true)
  while (g.phase === 'write') g.tick(0.1)
  assert.equal(g.options.length, 2)
  g.vote(3, g.options.findIndex((o) => o.by[0] === 1))
  while (g.phase === 'vote') g.tick(0.1)
  assert.deepEqual(g.players.map((p) => p.score), [1000, 0, 0])
})

test('quiz: rejects the truth and votes for yourself, hides the answer until reveal', () => {
  const g = new Game(small, ['bluff'])
  for (const n of ['A', 'B']) g.join(n, '')
  g.start(4)
  while (g.phase !== 'write') g.tick(0.1)
  assert.match(g.bluff(1, ' HUND ')!, /echte Antwort/)
  g.bluff(1, 'Wal')
  g.bluff(2, 'Hai')
  g.tick(0.1)
  assert.equal(g.phase, 'vote')
  const own = g.options.findIndex((o) => o.by.includes(1))
  g.vote(1, own)
  assert.equal(g.options[own].votes.length, 0)
  assert.ok(g.state(1).quiz!.options.every((o) => !('truth' in o) && !('by' in o)))
})

test('lobby: names, player limit, too few players', () => {
  const g = new Game(small)
  assert.ok('error' in g.join('   ', ''))
  g.join('A', '')
  g.start(4)
  assert.equal(g.phase, 'lobby')
  assert.ok('error' in g.join('a', ''))
  for (let i = 0; i < 7; i++) g.join('P' + i, '')
  assert.ok('error' in g.join('Neun', ''))
  assert.equal(new Set(g.players.map((p) => p.color)).size, 8)
})

class Bot {
  state!: State
  error = ''
  closed = 0
  ws: WebSocket
  constructor(port: number, first: ClientMsg, play = true) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}`)
    this.ws.on('open', () => this.send(first))
    this.ws.on('close', (code) => (this.closed = code))
    this.ws.on('message', (d) => {
      const m: ServerMsg = JSON.parse(String(d))
      if (m.t === 'error') this.error = m.text
      if (m.t !== 'state') return
      this.state = m
      if (!m.me || !play) return
      const me = m.players.find((p) => p.id === m.me!.id)!
      if (!me.inRound || me.ready) return
      if (m.phase === 'write') {
        if (m.game === 'bluff') this.send({ t: 'bluff', text: 'Quatsch ' + me.name })
        if (m.game === 'guess') this.send({ t: 'guess', value: me.id * 100 })
        if (m.game === 'draw') this.send({ t: 'draw', strokes: [Array(4800).fill(200)], done: true })
      }
      if (m.phase === 'vote' && m.quiz!.options.length) this.send({ t: 'vote', option: (m.me.ownOption + 1) % m.quiz!.options.length })
    })
  }
  send(m: ClientMsg) {
    this.ws.send(JSON.stringify(m))
  }
  get me() {
    return this.state?.players.find((p) => p.id === this.state.me?.id)
  }
}

async function until(what: string, ok: () => unknown) {
  const end = Date.now() + 60_000
  while (!ok()) {
    if (Date.now() > end) throw new Error('Timeout: ' + what)
    await new Promise((r) => setTimeout(r, 5))
  }
}

describe('tournament', { concurrency: true }, () => {
  for (const count of [2, 8]) {
    test(`whole tournament over sockets with ${count} phones, a dropout and a late joiner`, async () => {
      // Every game once.
      const playlist = ACTION.flatMap((a, i) => [a, BRAIN[i]])
      const server = await startServer({ port: 0, dist: 'none', content, speed: 40, playlist })
      try {
        const host = new Bot(server.port, { t: 'host' })
        const bots = Array.from({ length: count }, (_, i) => new Bot(server.port, { t: 'join', name: 'Bot' + i, token: '' }))
        await until('all joined', () => host.state?.players.length === count && bots.every((b) => b.me))

        bots[0].send({ t: 'start', rounds: 6 })
        host.send({ t: 'start', rounds: 6 })
        await until('first round over', () => host.state.phase === 'result')
        assert.equal(host.state.round, 0)

        const { id, score } = bots[0].me!
        const token = bots[0].state.me!.token
        bots[0].ws.terminate()
        await until('dropout noticed', () => host.state.players.some((p) => p.id === id && !p.online))
        const back = new Bot(server.port, { t: 'join', name: 'x', token })
        await until('back again', () => back.me)
        assert.equal(back.me!.id, id)
        assert.ok(back.me!.score >= score)

        if (count === 2) {
          await until('second round running', () => host.state.phase === 'write')
          const late = new Bot(server.port, { t: 'join', name: 'Spät', token: '' })
          await until('late joiner in', () => late.me)
          assert.equal(late.me!.inRound, false)
          assert.equal(late.me!.score, 0)
          await until('late joiner plays', () => host.state.round === 2 && late.me!.inRound)
        }
        await until('final', () => host.state.phase === 'final')
        assert.equal(host.state.round, 9)
        assert.ok(host.state.players.some((p) => p.score > 0))
        host.send({ t: 'start', rounds: 6 })
        await until('second tournament', () => host.state.phase === 'intro' && host.state.players.every((p) => p.score === 0))
      } finally {
        server.close()
      }
    })
  }
})

test('a second tab takes over and foreign websites are refused', async () => {
  const server = await startServer({ port: 0, dist: 'none', content })
  try {
    const first = new Bot(server.port, { t: 'join', name: 'A', token: '' })
    await until('joined', () => first.me)
    const second = new Bot(server.port, { t: 'join', name: 'A', token: first.state.me!.token })
    await until('old tab closed', () => first.closed)
    assert.equal(first.closed, 4000)
    await until('second in', () => second.me?.online)
    const foreign = new WebSocket(`ws://127.0.0.1:${server.port}`, { origin: 'http://evil.example' })
    await assert.rejects(new Promise((ok, no) => foreign.on('open', ok).on('error', no)), /401/)
  } finally {
    server.close()
  }
})
