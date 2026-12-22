import { DASH_COOLDOWN, PAINT_GRID, type ActionName, type Frame, type Fx, type FxKind, type ItemKind } from '../shared/types.ts'

const START_RADIUS = 10
const COUNTDOWN = 3
const ACCEL = 26
const DRAG = 3
const DASH_SPEED = 15
const DASH_TIME = 0.3
const DASH_KNOCK = 9
const POWER_TIME = 7
const POWERS: ItemKind[] = ['giant', 'turbo', 'hammer']

interface Body {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  moveX: number
  moveY: number
  faceX: number
  faceY: number
  cooldown: number
  dash: number
  alive: boolean
  power: ItemKind | null
  powerLeft: number
  score: number
  hits: number
}

const size = (b: Body) => (b.power === 'giant' ? 1.5 : 1)
const mass = (b: Body) => (b.power === 'giant' ? 3 : 1)

// Movement, collisions and items that all action games share. Each game overrides the hooks below.
export abstract class Arena {
  time = -COUNTDOWN
  radius = START_RADIUS
  bodies: Body[] = []
  items: { kind: ItemKind; x: number; y: number }[] = []
  // Groups in the order they went out; two blobs going out in the same step share a group.
  fallen: number[][] = []
  holder = 0
  fuse = 0
  limit = Infinity
  protected fx: Fx[] = []
  private spawnIn = 5

  constructor(ids: number[]) {
    ids.forEach((id, i) => {
      const a = (i / ids.length) * Math.PI * 2 - Math.PI / 2
      this.add(id, Math.cos(a) * 6, Math.sin(a) * 6)
    })
  }

  add(id: number, x: number, y: number) {
    const far = Math.hypot(x, y) || 1
    this.bodies.push({
      id, x, y, vx: 0, vy: 0, moveX: 0, moveY: 0, faceX: -x / far, faceY: -y / far,
      cooldown: 0, dash: 0, alive: true, power: null, powerLeft: 0, score: 0, hits: 0,
    })
  }

  remove(id: number) {
    this.bodies = this.bodies.filter((b) => b.id !== id)
  }

  get alive() {
    return this.bodies.filter((b) => b.alive)
  }

  get over() {
    return this.time >= this.limit
  }

  move(id: number, x: number, y: number) {
    const b = this.bodies.find((b) => b.id === id)
    if (!b) return
    const far = Math.hypot(x, y)
    b.moveX = x / Math.max(1, far)
    b.moveY = y / Math.max(1, far)
    if (far > 0.2) {
      b.faceX = x / far
      b.faceY = y / far
    }
  }

  dash(id: number) {
    const b = this.bodies.find((b) => b.id === id)
    if (!b?.alive || b.cooldown > 0 || this.time < 0 || this.over) return
    b.vx = b.faceX * DASH_SPEED
    b.vy = b.faceY * DASH_SPEED
    b.cooldown = DASH_COOLDOWN
    b.dash = DASH_TIME
  }

  step(dt: number) {
    if (this.over) return
    const waiting = this.time < 0
    this.time += dt
    if (this.time < 0) return
    if (waiting) this.emit('go', 0, 0, 0)

    const alive = this.alive
    for (const b of alive) {
      const accel = ACCEL * (b.power === 'turbo' ? 1.6 : 1) * this.speed(b)
      b.vx += (b.moveX * accel - b.vx * DRAG) * dt
      b.vy += (b.moveY * accel - b.vy * DRAG) * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.cooldown = Math.max(0, b.cooldown - dt)
      b.dash = Math.max(0, b.dash - dt)
      b.powerLeft -= dt
      if (b.powerLeft <= 0) b.power = null
    }
    for (let i = 0; i < alive.length; i++)
      for (let j = i + 1; j < alive.length; j++) this.collide(alive[i], alive[j])
    for (const b of alive) {
      const got = this.items.filter((i) => Math.hypot(i.x - b.x, i.y - b.y) < size(b) + 0.6)
      if (!got.length) continue
      this.items = this.items.filter((i) => !got.includes(i))
      for (const item of got) {
        this.emit(item.kind, b.x, b.y, b.id)
        this.pick(b, item.kind)
      }
    }
    this.edge(alive)
    this.rules(dt)
    if (this.over) this.emit('end', 0, 0, 0)
  }

  protected speed(_b: Body) {
    return 1
  }

  // The default edge is a bumper. Games where you can fall off override this.
  protected edge(alive: Body[]) {
    for (const b of alive) {
      const far = Math.hypot(b.x, b.y)
      const max = this.radius - 1
      if (far <= max) continue
      const [nx, ny] = [b.x / far, b.y / far]
      b.x = nx * max
      b.y = ny * max
      const out = b.vx * nx + b.vy * ny
      if (out <= 0) continue
      b.vx -= nx * out * 1.6
      b.vy -= ny * out * 1.6
    }
  }

  protected rules(_dt: number) {}
  protected touch(_a: Body, _b: Body) {}
  protected struck(_by: Body, _victim: Body) {}

  protected pick(b: Body, kind: ItemKind) {
    b.power = kind
    b.powerLeft = POWER_TIME
  }

  protected spawnPowers(dt: number) {
    this.spawnIn -= dt
    if (this.spawnIn > 0 || this.items.length >= 3) return
    this.spawnIn = 4
    this.drop(POWERS[Math.floor(Math.random() * POWERS.length)])
  }

  protected drop(kind: ItemKind) {
    const a = Math.random() * Math.PI * 2
    const far = Math.sqrt(Math.random()) * Math.max(0, this.radius - 2)
    this.items.push({ kind, x: Math.cos(a) * far, y: Math.sin(a) * far })
  }

  protected emit(kind: FxKind, x: number, y: number, id: number) {
    this.fx.push([kind, x, y, id])
  }

  protected knockOut(out: Body[], fx: FxKind) {
    if (!out.length) return
    for (const b of out) {
      b.alive = false
      this.emit(fx, b.x, b.y, b.id)
    }
    this.fallen.push(out.map((b) => b.id))
  }

  private collide(a: Body, b: Body) {
    const reach = size(a) + size(b)
    const real = Math.hypot(b.x - a.x, b.y - a.y)
    if (real >= reach) return
    const [nx, ny] = real ? [(b.x - a.x) / real, (b.y - a.y) / real] : [1, 0]
    // The heavier blob gives way less.
    const shareB = (2 * mass(a)) / (mass(a) + mass(b))
    const shareA = 2 - shareB
    const overlap = (reach - real) / 2
    a.x -= nx * overlap * shareA
    a.y -= ny * overlap * shareA
    b.x += nx * overlap * shareB
    b.y += ny * overlap * shareB
    this.touch(a, b)

    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    if (closing <= 0) return
    // The one who is not dashing takes the extra knock.
    const knock = (by: Body) => (by.dash > 0 ? DASH_KNOCK * (by.power === 'hammer' ? 2 : 1) : 0)
    const knockB = (closing + knock(a)) * shareB
    const knockA = (closing + knock(b)) * shareA
    a.vx -= nx * knockA
    a.vy -= ny * knockA
    b.vx += nx * knockB
    b.vy += ny * knockB
    if (a.dash > 0 || b.dash > 0) this.emit('hit', (a.x + b.x) / 2, (a.y + b.y) / 2, 0)
    for (const [by, victim] of [[a, b], [b, a]]) {
      if (by.dash <= 0) continue
      by.hits++
      this.struck(by, victim)
    }
    a.dash = b.dash = 0
  }

  // The best gets 1000, everyone else their share of that.
  points(): Map<number, number> {
    const best = Math.max(...this.bodies.map((b) => b.score))
    return new Map(this.bodies.map((b) => [b.id, best > 0 ? Math.round((1000 * b.score) / best) : 0]))
  }

  protected paintFrame() {
    return ''
  }

  // Hands over the effects since the last call, so call it once per broadcast.
  frame(): Frame {
    const fx = this.fx
    this.fx = []
    return {
      t: 'f', time: this.time, r: this.radius, fx, holder: this.holder, fuse: this.fuse, paint: this.paintFrame(),
      items: this.items.map((i) => [i.kind, i.x, i.y]),
      bodies: this.bodies.map((b) => [
        b.id, b.x, b.y, b.vx, b.vy, b.dash > 0 ? 1 : 0, b.alive ? 1 : 0, size(b), Math.floor(b.score),
      ]),
    }
  }
}

// 1000 for the last one standing, 0 for the first one out, evenly spread in between.
abstract class LastStanding extends Arena {
  get over() {
    return this.alive.length <= 1
  }

  points() {
    const steps = Math.max(1, this.bodies.length - 1)
    const result = new Map<number, number>()
    let below = 0
    for (const group of [...this.fallen, this.alive.map((b) => b.id)]) {
      for (const id of group) result.set(id, Math.round((1000 * (below + group.length - 1)) / steps))
      below += group.length
    }
    return result
  }
}

const SHRINK_TIME = 50

export class Shove extends LastStanding {
  protected rules(dt: number) {
    // Reaches 0, so every match ends even if nobody pushes.
    this.radius = START_RADIUS * Math.max(0, 1 - this.time / SHRINK_TIME)
    this.items = this.items.filter((i) => Math.hypot(i.x, i.y) < this.radius)
    if (this.radius > 3) this.spawnPowers(dt)
  }

  protected edge(alive: Body[]) {
    this.knockOut(alive.filter((b) => Math.hypot(b.x, b.y) > this.radius), 'splash')
  }
}

// Whoever just passed the bomb on cannot get it straight back.
const NO_RETURN = 0.8

export class Bomb extends LastStanding {
  private from = 0
  private safe = 0

  constructor(ids: number[]) {
    super(ids)
    this.arm()
  }

  private arm() {
    const alive = this.alive
    if (alive.length < 2) return void (this.holder = 0)
    this.holder = alive[Math.floor(Math.random() * alive.length)].id
    this.from = 0
    this.fuse = 6 + Math.random() * 6
  }

  protected speed(b: Body) {
    return b.id === this.holder ? 1.2 : 1
  }

  protected touch(a: Body, b: Body) {
    const next = a.id === this.holder ? b : b.id === this.holder ? a : null
    if (!next || (next.id === this.from && this.safe > 0)) return
    this.from = this.holder
    this.holder = next.id
    this.safe = NO_RETURN
    this.emit('pass', next.x, next.y, next.id)
  }

  protected rules(dt: number) {
    this.safe -= dt
    this.fuse -= dt
    if (this.fuse > 0) return
    const victim = this.bodies.find((b) => b.id === this.holder)!
    this.knockOut([victim], 'boom')
    for (const b of this.alive) {
      const far = Math.hypot(b.x - victim.x, b.y - victim.y) || 1
      const push = Math.max(0, 22 - far * 2.5)
      b.vx += ((b.x - victim.x) / far) * push
      b.vy += ((b.y - victim.y) / far) * push
    }
    this.arm()
  }
}

export class Coins extends Arena {
  limit = 40
  private nextCoin = 0

  protected pick(b: Body, kind: ItemKind) {
    b.score += kind === 'gem' ? 5 : 1
  }

  protected struck(_by: Body, victim: Body) {
    const lost = Math.min(victim.score, Math.max(2, Math.ceil(victim.score * 0.3)))
    victim.score -= lost
    // Thrown out of reach, so the victim does not pick them straight up again.
    for (let i = 0; i < lost; i++) {
      const a = Math.random() * Math.PI * 2
      const [x, y] = [victim.x + Math.cos(a) * 3, victim.y + Math.sin(a) * 3]
      const shrink = Math.min(1, (this.radius - 1.5) / Math.hypot(x, y))
      this.items.push({ kind: 'coin', x: x * shrink, y: y * shrink })
    }
  }

  protected rules(dt: number) {
    this.nextCoin -= dt
    if (this.nextCoin > 0 || this.items.length >= 16) return
    this.nextCoin = 0.35
    this.drop(Math.random() < 0.12 ? 'gem' : 'coin')
  }
}

export class Crown extends Arena {
  limit = 45

  constructor(ids: number[]) {
    super(ids)
    this.items.push({ kind: 'crown', x: 0, y: 0 })
  }

  protected speed(b: Body) {
    return b.id === this.holder ? 0.85 : 1
  }

  protected pick(b: Body) {
    this.holder = b.id
  }

  protected struck(by: Body, victim: Body) {
    if (victim.id !== this.holder) return
    this.holder = by.id
    this.emit('steal', by.x, by.y, by.id)
  }

  protected rules(dt: number) {
    const b = this.bodies.find((b) => b.id === this.holder)
    if (b) b.score += dt
  }
}

const CELL = (START_RADIUS * 2) / PAINT_GRID
const CELLS = Array.from({ length: PAINT_GRID ** 2 }, (_, i) => ({
  x: ((i % PAINT_GRID) + 0.5) * CELL - START_RADIUS,
  y: (Math.floor(i / PAINT_GRID) + 0.5) * CELL - START_RADIUS,
}))

export class Paint extends Arena {
  limit = 40
  private grid = CELLS.map(() => 0)

  protected rules(dt: number) {
    this.spawnPowers(dt)
    this.bodies.forEach((b, nr) => {
      const brush = size(b) * (b.dash > 0 ? 1.7 : 1.1)
      CELLS.forEach((c, i) => {
        if (Math.hypot(c.x, c.y) < START_RADIUS - 1 && Math.hypot(c.x - b.x, c.y - b.y) < brush) this.grid[i] = nr + 1
      })
    })
    for (const b of this.bodies) b.score = 0
    for (const nr of this.grid) if (nr) this.bodies[nr - 1].score++
  }

  protected paintFrame() {
    return this.grid.join('')
  }
}

// Free play while people are still joining. Falling off only costs a moment.
export class Playground extends Arena {
  private back = new Map<number, number>()

  constructor(ids: number[]) {
    super(ids)
    this.time = 0
  }

  protected edge(alive: Body[]) {
    for (const b of alive) {
      if (Math.hypot(b.x, b.y) <= this.radius) continue
      b.alive = false
      this.back.set(b.id, this.time + 1)
      this.emit('splash', b.x, b.y, b.id)
    }
  }

  protected rules() {
    for (const b of this.bodies) {
      if (b.alive || this.time < this.back.get(b.id)!) continue
      b.alive = true
      b.x = b.y = b.vx = b.vy = 0
    }
  }
}

export const ARENAS: Record<ActionName, new (ids: number[]) => Arena> = {
  shove: Shove, coins: Coins, bomb: Bomb, paint: Paint, crown: Crown,
}
