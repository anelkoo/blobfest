<script lang="ts">
  import { DASH_COOLDOWN } from '../shared/types.ts'
  import type { Net } from './net.svelte.ts'

  let { net }: { net: Net } = $props()

  const REACH = 60
  const SEND_MS = 33

  let stick = $state<{ id: number; x0: number; y0: number; x: number; y: number } | null>(null)
  let cooling = $state(false)

  // Fixed send rate: fast phones fire far more pointer events than the game needs.
  $effect(() => {
    let sent = ''
    const timer = setInterval(() => {
      const x = stick ? +(stick.x / REACH).toFixed(2) : 0
      const y = stick ? +(stick.y / REACH).toFixed(2) : 0
      if (`${x},${y}` === sent) return
      sent = `${x},${y}`
      net.send({ t: 'move', x, y })
    }, SEND_MS)
    return () => clearInterval(timer)
  })

  function down(e: PointerEvent) {
    if (stick) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const box = el.getBoundingClientRect()
    stick = { id: e.pointerId, x0: e.clientX - box.left, y0: e.clientY - box.top, x: 0, y: 0 }
  }

  function move(e: PointerEvent) {
    if (stick?.id !== e.pointerId) return
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = e.clientX - box.left - stick.x0
    const y = e.clientY - box.top - stick.y0
    const scale = Math.min(1, REACH / (Math.hypot(x, y) || 1))
    stick = { ...stick, x: x * scale, y: y * scale }
  }

  function up(e: PointerEvent) {
    if (stick?.id === e.pointerId) stick = null
  }

  function dash() {
    if (cooling) return
    net.send({ t: 'dash' })
    navigator.vibrate?.(25)
    cooling = true
    setTimeout(() => (cooling = false), DASH_COOLDOWN * 1000)
  }
</script>

<div class="pad">
  <div class="zone" role="application" aria-label="Joystick: Daumen auflegen und ziehen"
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onlostpointercapture={up}>
    <div class={['base', { idle: !stick }]} style={stick ? `left:${stick.x0}px;top:${stick.y0}px` : ''}>
      <div class="knob" style:transform="translate({stick?.x ?? 0}px, {stick?.y ?? 0}px)"></div>
    </div>
    {#if !stick}<span class="hint">Hier ziehen</span>{/if}
  </div>
  <div class="zone">
    <button class={['dash', { cooling }]} style:--cool="{DASH_COOLDOWN}s" onpointerdown={dash}>Stoß!</button>
  </div>
</div>

<style>
  .pad { flex: 1; display: grid; grid-template-columns: 1fr 1fr; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .zone { position: relative; display: grid; place-items: center; touch-action: none; }
  .base { position: absolute; left: 50%; top: 50%; width: 130px; height: 130px; margin: -65px 0 0 -65px; border-radius: 50%; border: 4px solid var(--ink); background: rgb(255 255 255 / 0.45); display: grid; place-items: center; pointer-events: none; }
  .idle { border-style: dashed; }
  .knob { width: 62px; height: 62px; border-radius: 50%; background: var(--ink); }
  .hint { position: absolute; top: calc(50% + 74px); font-weight: 600; pointer-events: none; }
  .dash { width: 140px; height: 140px; padding: 0; border-width: 4px; border-radius: 50%; font-size: 1.7rem; touch-action: none; position: relative; overflow: hidden; isolation: isolate; }
  .dash.cooling { background: var(--paper); }
  .dash.cooling::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--coral); transform-origin: bottom; animation: fill var(--cool) linear; }
  @keyframes fill { from { transform: scaleY(0); } }
</style>
