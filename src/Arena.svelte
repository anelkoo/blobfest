<script lang="ts">
  import { PAINT_GRID, type Frame, type Fx, type FxKind, type GameName, type ItemKind, type PlayerView } from '../shared/types.ts'
  import { COLORS, drawBlob, INK } from './blob.ts'
  import type { Net } from './net.svelte.ts'
  import { play } from './sound.ts'

  let { net, players, game = null }: { net: Net; players: PlayerView[]; game?: GameName | null } = $props()
  let canvas: HTMLCanvasElement

  type Ctx = CanvasRenderingContext2D
  const FX_MS = 900
  const START_RADIUS = 10
  const WORDS: Partial<Record<FxKind, string>> = {
    boom: 'BUMM!', steal: 'Geklaut!', giant: 'Riese!', turbo: 'Turbo!', hammer: 'Hammerstoß!', gem: '+5', crown: 'Krone!',
  }
  const SHAKE: Partial<Record<FxKind, number>> = { hit: 0.18, boom: 0.9 }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  $effect(() => {
    const ctx = canvas.getContext('2d')!
    let running: { fx: Fx; at: number; color: number }[] = []
    let shake = 0
    let count = 0
    let handle = 0
    net.fx = []

    const draw = (now: number) => {
      handle = requestAnimationFrame(draw)
      const frame = net.frame
      const dpr = devicePixelRatio
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!frame) return
      const unit = Math.min(w, h) / (START_RADIUS * 2 + 4)
      const time = now / 1000

      for (const fx of net.fx.splice(0)) {
        play(fx[0])
        if (!calm) shake = Math.max(shake, SHAKE[fx[0]] ?? 0)
        running.push({ fx, at: now, color: players.find((p) => p.id === fx[3])?.color ?? 7 })
      }
      running = running.filter((r) => now - r.at < FX_MS)
      shake *= 0.9
      ctx.translate(w / 2 + (Math.random() - 0.5) * shake * unit, h / 2 + (Math.random() - 0.5) * shake * unit)

      drawFloat(ctx, frame.r * unit, unit)
      if (frame.paint) drawPaint(ctx, frame, unit)
      for (const [kind, x, y] of frame.items) drawItem(ctx, kind, x * unit, y * unit + Math.sin(time * 4 + x) * unit * 0.1, unit)

      // Bridges the gap until the next network frame so movement stays smooth.
      const ahead = frame.time < 0 ? 0 : Math.min(0.05, (now - net.frameAt) / 1000)
      for (const [id, x, y, vx, vy, dash, alive, size, score] of frame.bodies) {
        const p = players.find((p) => p.id === id)
        if (!p || !alive) continue
        const px = (x + vx * ahead) * unit
        const py = (y + vy * ahead) * unit
        const r = unit * size
        ctx.globalAlpha = p.online ? 1 : 0.35
        ctx.fillStyle = 'rgba(18,48,59,.18)'
        ctx.beginPath()
        ctx.ellipse(px, py + r * 0.75, r * 0.95, r * 0.45, 0, 0, Math.PI * 2)
        ctx.fill()
        drawBlob(ctx, px, py, r, p.color, { vx, vy, dash: dash === 1, time })
        if (id === frame.holder) {
          if (game === 'bomb') drawBomb(ctx, px, py - r * 1.35, unit, frame.fuse, time)
          else drawItem(ctx, 'crown', px, py - r * 1.3, unit * 1.2)
        }
        label(ctx, p.name + (score ? ` ${score}` : ''), px, py + r + unit * 0.55, unit * 0.72)
        ctx.globalAlpha = 1
      }
      for (const r of running) drawFx(ctx, r.fx, unit, r.color, (now - r.at) / FX_MS)

      const left = Math.ceil(-frame.time)
      if (left > 0) {
        if (left !== count) play('count')
        label(ctx, String(left), 0, 0, unit * 5)
      }
      count = left
    }

    // The canvas would otherwise draw the first names in a fallback font.
    document.fonts.load('700 20px "Baloo 2 Variable"').then(() => (handle = requestAnimationFrame(draw)))
    return () => cancelAnimationFrame(handle)
  })

  function label(ctx: Ctx, text: string, x: number, y: number, size: number) {
    ctx.font = `700 ${size}px "Baloo 2 Variable"`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = size * 0.28
    ctx.strokeStyle = '#fff'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = INK
    ctx.fillText(text, x, y)
  }

  function circle(ctx: Ctx, x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
  }

  // An inflatable pool float. In Schubsen it loses air during the match.
  function drawFloat(ctx: Ctx, r: number, unit: number) {
    if (r < 1) return
    const tube = Math.min(unit * 1.1, r * 0.6)
    ctx.fillStyle = 'rgba(18,48,59,.2)'
    circle(ctx, unit * 0.3, unit * 0.5, r)
    ctx.fill()
    ctx.fillStyle = '#FFF3DC'
    circle(ctx, 0, 0, r - tube / 2)
    ctx.fill()
    ctx.lineWidth = tube
    ctx.lineCap = 'butt'
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = i % 2 ? '#FFFDF7' : '#FF7A66'
      ctx.beginPath()
      ctx.arc(0, 0, r - tube / 2, (i * Math.PI) / 8, ((i + 1) * Math.PI) / 8 + 0.004)
      ctx.stroke()
    }
    ctx.lineWidth = tube * 0.16
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(255,255,255,.7)'
    ctx.beginPath()
    ctx.arc(0, 0, r - tube * 0.3, Math.PI * 1.08, Math.PI * 1.42)
    ctx.stroke()
    ctx.lineWidth = Math.max(2, unit * 0.09)
    ctx.strokeStyle = INK
    for (const edge of [r, r - tube]) {
      circle(ctx, 0, 0, edge)
      ctx.stroke()
    }
  }

  function drawPaint(ctx: Ctx, frame: Frame, unit: number) {
    // White paint would vanish on the pale floor, so that player gets grey.
    const colors = frame.bodies.map(([id]) => [...COLORS.slice(0, 7), '#9FB2C1'][players.find((p) => p.id === id)?.color ?? 7])
    const cell = (START_RADIUS * 2 * unit) / PAINT_GRID
    ctx.save()
    circle(ctx, 0, 0, (START_RADIUS - 1.15) * unit)
    ctx.clip()
    for (let i = 0; i < frame.paint.length; i++) {
      const nr = Number(frame.paint[i])
      if (!nr) continue
      ctx.fillStyle = colors[nr - 1]
      ctx.fillRect((i % PAINT_GRID) * cell - START_RADIUS * unit, Math.floor(i / PAINT_GRID) * cell - START_RADIUS * unit, cell + 0.7, cell + 0.7)
    }
    // Lightens everything at once. Transparent cells would show seams where they overlap.
    ctx.fillStyle = 'rgba(255,243,220,.3)'
    ctx.fillRect(-START_RADIUS * unit, -START_RADIUS * unit, START_RADIUS * 2 * unit, START_RADIUS * 2 * unit)
    ctx.restore()
  }

  function polygon(ctx: Ctx, points: number[][], x: number, y: number, r: number) {
    ctx.beginPath()
    for (const [px, py] of points) ctx.lineTo(x + px * r, y + py * r)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  const CROWN = [[-0.8, 0.5], [-0.9, -0.5], [-0.4, 0], [0, -0.75], [0.4, 0], [0.9, -0.5], [0.8, 0.5]]
  const GEM = [[0, -0.8], [0.65, -0.1], [0, 0.8], [-0.65, -0.1]]
  // Drawn on the power-up discs: arrows outwards, a lightning bolt and a hammer.
  const SIGNS: Partial<Record<ItemKind, number[][]>> = {
    giant: [[0, -0.6], [0.5, 0], [0.18, 0], [0.18, 0.55], [-0.18, 0.55], [-0.18, 0], [-0.5, 0]],
    turbo: [[0.15, -0.65], [-0.4, 0.1], [-0.05, 0.1], [-0.15, 0.65], [0.4, -0.15], [0.05, -0.15]],
    hammer: [[-0.5, -0.55], [0.5, -0.55], [0.5, -0.1], [0.14, -0.1], [0.14, 0.6], [-0.14, 0.6], [-0.14, -0.1], [-0.5, -0.1]],
  }

  function drawItem(ctx: Ctx, kind: ItemKind, x: number, y: number, unit: number) {
    ctx.lineWidth = Math.max(1.5, unit * 0.09)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = INK
    ctx.fillStyle = '#FFC933'
    if (kind === 'crown') return polygon(ctx, CROWN, x, y, unit * 0.8)
    if (kind === 'gem') {
      ctx.fillStyle = '#54D6FF'
      return polygon(ctx, GEM, x, y, unit * 0.8)
    }
    const power = SIGNS[kind]
    if (power) ctx.fillStyle = '#fff'
    circle(ctx, x, y, unit * (power ? 0.75 : 0.42))
    ctx.fill()
    ctx.stroke()
    if (!power) return
    ctx.fillStyle = '#FF7A66'
    ctx.lineWidth *= 0.7
    polygon(ctx, power, x, y, unit * 0.72)
  }

  // Beats faster the closer it is to going off.
  function drawBomb(ctx: Ctx, x: number, y: number, unit: number, fuse: number, time: number) {
    const beat = calm ? 0 : Math.max(0, Math.sin(time * (fuse < 3 ? 26 : 10))) * 0.18
    const r = unit * (0.62 + beat)
    ctx.lineWidth = unit * 0.12
    ctx.strokeStyle = INK
    ctx.beginPath()
    ctx.moveTo(x + r * 0.5, y - r * 0.75)
    ctx.quadraticCurveTo(x + r * 0.8, y - r * 1.5, x + r * 1.3, y - r * 1.3)
    ctx.stroke()
    ctx.fillStyle = fuse < 3 ? '#B3261E' : INK
    circle(ctx, x, y, r)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#FFC933'
    circle(ctx, x + r * 1.3, y - r * 1.3, unit * (0.2 + beat))
    ctx.fill()
  }

  function drawFx(ctx: Ctx, [kind, x0, y0]: Fx, unit: number, color: number, t: number) {
    const [x, y] = [x0 * unit, y0 * unit]
    ctx.save()
    if (kind === 'go' || kind === 'end') {
      ctx.globalAlpha = Math.min(1, 3 - t * 3)
      label(ctx, kind === 'go' ? 'Los!' : 'Schluss!', 0, 0, unit * 4)
      return ctx.restore()
    }
    ctx.globalAlpha = 1 - t
    if (kind === 'splash' && t < 0.35) drawBlob(ctx, x, y, unit * (1 - t / 0.35) + 0.01, color, { dash: true })
    if (kind === 'splash' || kind === 'boom') {
      const wide = kind === 'boom' ? 6 : 2.6
      ctx.strokeStyle = kind === 'boom' ? '#FF7A66' : '#fff'
      ctx.lineWidth = unit * (kind === 'boom' ? 0.6 : 0.2)
      for (const delay of [0, 0.2]) {
        if (t < delay) continue
        circle(ctx, x, y, unit * (0.6 + (t - delay) * wide))
        ctx.stroke()
      }
    }
    if (kind !== 'coin' && kind !== 'pass') {
      const many = kind === 'boom' ? 18 : kind === 'hit' ? 6 : 8
      const far = kind === 'boom' ? 7 : 3.2
      ctx.fillStyle = kind === 'hit' ? '#fff' : COLORS[color]
      for (let i = 0; i < many; i++) {
        const a = (i / many) * Math.PI * 2 + 0.3
        circle(ctx, x + Math.cos(a) * unit * t * far, y + Math.sin(a) * unit * t * far, unit * 0.22 * (1 - t))
        ctx.fill()
      }
    }
    const word = WORDS[kind]
    if (word) label(ctx, word, x, y - unit * (1.8 + t * 2), unit * (kind === 'boom' ? 2.2 : 1))
    ctx.restore()
  }
</script>

<canvas bind:this={canvas}></canvas>

<style>
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
