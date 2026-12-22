export const COLORS = ['#F2545B', '#3D7DFF', '#FFC933', '#3FBF6B', '#A35CFF', '#FF8A2B', '#FF7FC4', '#F4F6F8']
export const INK = '#12303B'

const EYES = [2, 1, 3, 2, 1, 2, 2, 3]
const MOUTHS = ['smile', 'open', 'smile', 'tooth', 'flat', 'open', 'flat', 'tooth'] as const
const TOPS = ['tuft', 'antenna', 'none', 'horns', 'tuft', 'antenna', 'bow', 'horns'] as const

// Face and hat differ per colour, so nobody has to tell players apart by colour alone.
export function drawBlob(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, look: number,
  { vx = 0, vy = 0, dash = false, time = 0 } = {},
) {
  const speed = Math.hypot(vx, vy)
  const stretch = Math.min(0.28, speed * 0.018)
  const wobble = Math.sin(time * 5 + look) * 0.025
  const angle = Math.atan2(vy, vx)
  const line = Math.max(1.5, radius * 0.09)

  ctx.save()
  ctx.translate(x, y)
  ctx.lineWidth = line
  ctx.strokeStyle = INK
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.fillStyle = COLORS[look]
  drawTop(ctx, TOPS[look], radius)

  ctx.save()
  ctx.rotate(angle)
  ctx.scale(1 + stretch + wobble, 1 - stretch - wobble)
  ctx.beginPath()
  ctx.arc(0, 0, Math.max(0, radius - line / 2), 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  ctx.fillStyle = 'rgba(255,255,255,.55)'
  ctx.beginPath()
  ctx.ellipse(-radius * 0.42, -radius * 0.5, radius * 0.2, radius * 0.11, -0.6, 0, Math.PI * 2)
  ctx.fill()

  // The face leans towards where the blob is heading.
  const lean = Math.min(1, speed / 8) * radius * 0.16
  ctx.translate(Math.cos(angle) * lean, Math.sin(angle) * lean)
  const blink = (time + look * 1.7) % 4 < 0.12
  const eyes = EYES[look]
  const eye = radius * (eyes === 1 ? 0.3 : eyes === 2 ? 0.22 : 0.17)
  for (let i = 0; i < eyes; i++) {
    const ex = (i - (eyes - 1) / 2) * eye * 2.3
    const ey = -radius * (eyes === 3 && i === 1 ? 0.28 : 0.14)
    ctx.beginPath()
    if (blink) {
      ctx.moveTo(ex - eye * 0.8, ey)
      ctx.lineTo(ex + eye * 0.8, ey)
      ctx.stroke()
      continue
    }
    ctx.arc(ex, ey, eye, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.lineWidth = line * 0.7
    ctx.stroke()
    ctx.lineWidth = line
    ctx.beginPath()
    ctx.arc(ex + (Math.cos(angle) * lean) / 3, ey + (Math.sin(angle) * lean) / 3, eye * 0.5, 0, Math.PI * 2)
    ctx.fillStyle = INK
    ctx.fill()
  }
  drawMouth(ctx, dash ? 'open' : MOUTHS[look], radius)
  ctx.restore()
}

function drawMouth(ctx: CanvasRenderingContext2D, kind: (typeof MOUTHS)[number], r: number) {
  const y = r * 0.32
  ctx.beginPath()
  if (kind === 'open') {
    ctx.ellipse(0, y + r * 0.06, r * 0.17, r * 0.2, 0, 0, Math.PI * 2)
    ctx.fillStyle = INK
    ctx.fill()
  } else if (kind === 'flat') {
    ctx.moveTo(-r * 0.2, y + r * 0.04)
    ctx.lineTo(r * 0.2, y)
    ctx.stroke()
  } else {
    ctx.arc(0, y - r * 0.12, r * 0.28, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
    if (kind === 'tooth') {
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.rect(-r * 0.02, y + r * 0.13, r * 0.14, r * 0.16)
      ctx.fill()
      ctx.stroke()
    }
  }
}

function drawTop(ctx: CanvasRenderingContext2D, kind: (typeof TOPS)[number], r: number) {
  if (kind === 'horns' || kind === 'tuft') {
    const spikes = kind === 'horns' ? [-0.5, 0.5] : [-0.22, 0, 0.22]
    for (const s of spikes) {
      ctx.beginPath()
      ctx.moveTo(r * (s - 0.17), -r * 0.8)
      ctx.lineTo(r * s * 1.35, -r * 1.28)
      ctx.lineTo(r * (s + 0.17), -r * 0.8)
      ctx.fill()
      ctx.stroke()
    }
  } else if (kind === 'antenna') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.9)
    ctx.quadraticCurveTo(r * 0.05, -r * 1.2, r * 0.18, -r * 1.28)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(r * 0.22, -r * 1.32, r * 0.13, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  } else if (kind === 'bow') {
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(r * 0.3, -r * 0.98)
      ctx.lineTo(r * (0.3 + s * 0.34), -r * 1.24)
      ctx.lineTo(r * (0.3 + s * 0.34), -r * 0.78)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
}
